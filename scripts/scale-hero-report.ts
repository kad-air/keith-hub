// What does Scale Hero hear in a real recording? Runs the REAL frame analyser
// and note tracker over WAV files and prints every note event; with a sidecar
// JSON of what was played, also which notes were heard, missed or misheard.
//
//   npm run scale-hero:report                       # every .wav in scale-hero-fixture/recordings/
//   npm run scale-hero:report -- path/to/take.wav   # one file
//
// Nothing here plays audio. See scale-hero-fixture/recordings/README.md.
import fs from "node:fs";
import path from "node:path";
import { FrameAnalyser, HOP, WINDOW, gateFor, type AnalysisFrame } from "../lib/scale-hero/frames.ts";
import { NoteTracker, type NoteEvent } from "../lib/scale-hero/noteEvents.ts";
import { noteLabel } from "../lib/scale-hero/notes.ts";
import { noiseFloorFrom } from "../lib/scale-hero/settings.ts";
import { decodeWav } from "./lib/scale-hero-synth.ts";

const DIR = "scale-hero-fixture/recordings";
const PCS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function parseNote(s: string): number | null {
  const m = /^([A-Ga-g])([#b♯♭]?)(-?\d)$/.exec(s.trim());
  if (!m) return null;
  const acc = m[2] === "#" || m[2] === "♯" ? 1 : m[2] === "b" || m[2] === "♭" ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + PCS[m[1].toUpperCase()] + acc;
}

type Expected = { midi: number; t: number | null };

function readSidecar(wav: string): Expected[] | null {
  const p = wav.replace(/\.wav$/i, ".json");
  if (!fs.existsSync(p)) return null;
  const j = JSON.parse(fs.readFileSync(p, "utf8")) as { notes: (string | { note: string; t: number })[] };
  return j.notes.map((n) => {
    const name = typeof n === "string" ? n : n.note;
    const midi = parseNote(name);
    if (midi === null) throw new Error(`${p}: can't read note "${name}"`);
    return { midi, t: typeof n === "string" ? null : n.t };
  });
}

function analyse(file: string) {
  const { samples, sampleRate } = decodeWav(new Uint8Array(fs.readFileSync(file)));
  // First pass: the floor, from the quietest stretch, as the tuner measures it.
  const probe = new FrameAnalyser(sampleRate);
  const dbs: number[] = [];
  for (let i = 0; i < samples.length; i += 512) for (const f of probe.push(i, samples.subarray(i, i + 512))) dbs.push(f.db);
  const quiet = [...dbs].sort((a, b) => a - b).slice(0, Math.max(10, Math.floor(dbs.length * 0.1)));
  const floor = noiseFloorFrom(quiet) ?? -60;
  const gate = gateFor(floor, "acoustic");
  const a = new FrameAnalyser(sampleRate, gate);
  const tr = new NoteTracker({ sampleRate, windowSize: WINDOW, hop: HOP });
  tr.levelFloorDb = gate.noiseFloorDb + gate.marginDb;
  const notes: NoteEvent[] = [];
  let voiced = 0;
  let frames = 0;
  for (let i = 0; i < samples.length; i += 512) {
    const fr: AnalysisFrame[] = a.push(i, samples.subarray(i, i + 512));
    frames += fr.length;
    voiced += fr.filter((f) => f.voiced).length;
    for (const e of tr.push(fr)) if (e.type === "note") notes.push(e.note);
  }
  return { sampleRate, seconds: samples.length / sampleRate, floor, notes, voiced, frames };
}

/** In-order alignment (edit distance) of heard notes to expected ones. */
function align(exp: Expected[], got: NoteEvent[]) {
  const n = exp.length, m = got.length;
  const D = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (exp[i - 1].midi === got[j - 1].midi ? 0 : 1));
  const rows: string[] = [];
  let i = n, j = m, heard = 0, missed = 0, wrong = 0, extra = 0;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + (exp[i - 1].midi === got[j - 1].midi ? 0 : 1)) {
      const e = exp[i - 1], g = got[j - 1];
      const dt = e.t !== null ? ` (${((g.onsetTime - e.t) * 1000).toFixed(0)} ms)` : "";
      if (e.midi === g.midi) { heard++; rows.push(`  ✓ ${noteLabel(e.midi)}${dt}`); }
      else { wrong++; rows.push(`  ✗ ${noteLabel(e.midi)} heard as ${noteLabel(g.midi)} at ${g.onsetTime.toFixed(2)}s`); }
      i--; j--;
    } else if (i > 0 && D[i][j] === D[i - 1][j] + 1) {
      missed++; rows.push(`  · ${noteLabel(exp[i - 1].midi)} missed`); i--;
    } else {
      extra++; rows.push(`  + extra ${noteLabel(got[j - 1].midi)} at ${got[j - 1].onsetTime.toFixed(2)}s`); j--;
    }
  }
  return { rows: rows.reverse(), heard, missed, wrong, extra };
}

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const files = args.length
  ? args
  : fs.existsSync(DIR)
    ? fs.readdirSync(DIR).filter((f) => /\.wav$/i.test(f)).map((f) => path.join(DIR, f))
    : [];
if (!files.length) {
  console.log(`No recordings. Put .wav files in ${DIR}/ (see its README) or pass a path.`);
  process.exit(0);
}
for (const file of files) {
  const r = analyse(file);
  console.log(`\n${file}: ${r.seconds.toFixed(1)} s at ${r.sampleRate} Hz, noise floor ${r.floor.toFixed(1)} dB, ${((100 * r.voiced) / Math.max(1, r.frames)).toFixed(0)}% of frames voiced`);
  for (const n of r.notes) {
    console.log(
      `  ${n.onsetTime.toFixed(3).padStart(8)}s  ${noteLabel(n.midi).padEnd(4)} ${(n.cents >= 0 ? "+" : "") + n.cents.toFixed(0)}¢`.padEnd(30) +
        `conf ${n.confidence.toFixed(2)}  ${n.source}  +${((n.detectedAt - n.onsetTime) * 1000).toFixed(0)} ms`,
    );
  }
  const exp = readSidecar(file);
  if (exp) {
    const a = align(exp, r.notes);
    console.log(`  vs ${path.basename(file).replace(/\.wav$/i, ".json")}: heard ${a.heard}/${exp.length}, misheard ${a.wrong}, missed ${a.missed}, extra ${a.extra}`);
    for (const row of a.rows) console.log(row);
  }
}
