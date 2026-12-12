// Ska chord trainer gate (lib/music/ska.ts).
//
// The page tells you which barre or open chord every skank shape is the top
// of. That claim is checked here against the notes themselves, not against
// a table: for every root × major/minor × D-G-B and G-B-e × every voicing the
// Triad engine offers (frets 0–15),
//   - a home chord is found (else the page would show a shape with no link
//     back to anything you know),
//   - the home chord's frets on the skank strings ARE the skank's frets,
//   - every note of the full home chord is a chord tone, all three chord
//     tones are in it, and its lowest played note is the root (a real
//     root-position open or barre chord),
//   - an E/A-shape home at fret 0 is literally the open E, Em, A or Am.
// Also: the open shapes at fret 0 spell the open chords they are named
// after, the patterns are well-formed, and every ska progression parses in
// its suggested key.

import { resolveProgression, QUALITY_INTERVALS } from "../lib/music/roman.ts";
import { TUNING, voicings } from "../lib/music/triads.ts";
import {
  SHAPES,
  SKA_PROGRESSIONS,
  SKA_SETS,
  SKANK_PATTERNS,
  barreHomeFor,
  buildSka,
  barreHomeText,
  cellLabels,
} from "../lib/music/ska.ts";

let failures = 0;
let checked = 0;
let homed = 0;
let unhomed = 0;
const fail = (m: string) => {
  failures++;
  if (failures <= 20) console.error("  ✗ " + m);
};

const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

// Open shapes spell their open chords.
const OPEN: Record<string, number> = { E: 4, A: 9, D: 2, C: 0, G: 7 };
for (const def of SHAPES) {
  for (const q of ["maj", "min"] as const) {
    const root = OPEN[def.shape];
    const pcs = QUALITY_INTERVALS[q].map((i) => (root + i) % 12);
    const notes = def[q].map((f, s) => (f === null ? null : (TUNING[s] + f) % 12)).filter((x) => x !== null);
    if (!notes.every((n) => pcs.includes(n!))) fail(`open ${def.shape}${q === "min" ? "m" : ""} shape has a wrong note`);
    if (new Set(notes).size !== 3) fail(`open ${def.shape}${q === "min" ? "m" : ""} shape is missing a chord tone`);
    if ((TUNING[def.rootString] + def.rootOff) % 12 !== root) fail(`${def.shape} shape root string is wrong`);
  }
}

for (let root = 0; root < 12; root++) {
  for (const q of ["maj", "min"] as const) {
    const pcs = QUALITY_INTERVALS[q].map((i) => (root + i) % 12);
    for (const set of SKA_SETS) {
      const vs = voicings(root, q, set);
      if (!vs.some((v) => barreHomeFor(root, q, v))) fail(`${NAMES[root]}${q} on ${set}: no voicing with a home chord`);
      for (const v of vs) {
        checked++;
        const tag = `${NAMES[root]}${q === "min" ? "m" : ""} on ${set} frets ${v.fr.join("-")}`;
        const h = barreHomeFor(root, q, v);
        if (!h) {
          // Only a shape that mixes an open string into fretted notes may
          // lack a home; the page leaves those out.
          if (!(v.fr.includes(0) && v.fr.some((f) => f > 0))) fail(`${tag}: no home chord`);
          unhomed++;
          continue;
        }
        homed++;
        v.str.forEach((s, j) => {
          if (h.full[s] !== v.fr[j]) fail(`${tag}: home ${h.shape}@${h.fret} disagrees on string ${s}`);
        });
        if (h.fret < 0 || h.full.some((f) => f !== null && f < 0)) fail(`${tag}: home ${h.shape}@${h.fret} is behind the nut`);
        const played = h.full.map((f, s) => (f === null ? null : TUNING[s] + f));
        const ns = played.filter((m): m is number => m !== null);
        if (!ns.every((m) => pcs.includes(m % 12))) fail(`${tag}: home ${h.shape}@${h.fret} has a non-chord tone`);
        if (new Set(ns.map((m) => m % 12)).size !== 3) fail(`${tag}: home ${h.shape}@${h.fret} is missing a chord tone`);
        if (Math.min(...ns) % 12 !== root) fail(`${tag}: home ${h.shape}@${h.fret} is not in root position`);
        const fretted = h.full.filter((f): f is number => f !== null && f > 0);
        if (fretted.length && Math.max(...fretted) - h.fret > 3) fail(`${tag}: home spans more than four frets`);
        if (h.fret === 0 && (h.shape === "E" || h.shape === "A")) {
          const want = h.shape === "E" ? 4 : 9;
          if (root !== want) fail(`${tag}: open ${h.shape} shape at fret 0 named as ${NAMES[root]}`);
        }
        if (!barreHomeText(NAMES[root], h)) fail(`${tag}: no text`);
      }
    }
  }
}
// Not major or minor: no home claimed.
for (const q of ["dim", "aug"] as const) {
  const v = voicings(0, q, "GBE")[0];
  if (v && barreHomeFor(0, q, v)) fail(`C${q}: a home chord was claimed for a ${q} triad`);
}

for (const p of SKANK_PATTERNS) {
  if (p.cells.length !== 8 && p.cells.length !== 16) fail(`pattern ${p.id}: ${p.cells.length} cells`);
  if (!p.cells.some((c) => c !== "-")) fail(`pattern ${p.id}: no chops`);
  if (cellLabels(p.cells.length).filter((l) => /^\d$/.test(l)).length !== 4) fail(`pattern ${p.id}: labels`);
}
if (SKANK_PATTERNS[0].cells.join("") !== "-u-u-u-u") fail("the ska pattern must chop on every and");

for (const p of SKA_PROGRESSIONS) {
  if (!resolveProgression(p.p, p.k)) fail(`progression ${p.n} (${p.p}) does not parse`);
  for (const set of SKA_SETS)
    for (const pos of [0, 3, 5, 8, 11])
      for (const mode of ["lead", "stay"] as const) {
        const b = buildSka({ numerals: p.p, key: p.k, set, pos, mode, over: {} });
        b.chords.forEach((c, i) => {
          if (!barreHomeFor(c.root, c.q, b.picks[i])) fail(`${p.n} ${set} pos ${pos} ${mode}: ${c.name} picked a shape with no home`);
        });
      }
}
if (new Set(SKA_PROGRESSIONS.map((p) => p.id)).size !== SKA_PROGRESSIONS.length) fail("duplicate progression ids");

if (failures) {
  console.error(`check:ska — ${failures} failure(s)`);
  process.exit(1);
}
console.log(`check:ska — ${homed} of ${checked} skank voicings traced to the open or barre chord they are the top of; the other ${unhomed} mix an open string in and are never offered`);
