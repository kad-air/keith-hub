// Scale Hero build gate (npm run check:scale-hero; in prebuild).
//
// Drives the REAL modules in lib/scale-hero/ and lib/music/ with plain node.
// The audio evidence is synthetic plucked strings (scripts/lib/
// scale-hero-synth.ts): Karplus-Strong with an allpass fractional delay, so
// every note's true frequency is known exactly and independently of the
// detector. Sections are added phase by phase; each says what it convicts.

import { fft, PitchDetector } from "../lib/scale-hero/pitch.ts";
import { FrameAnalyser, DEFAULT_GATE, type AnalysisFrame } from "../lib/scale-hero/frames.ts";
import { TunerSmoother } from "../lib/scale-hero/tuner.ts";
import { shape, buildChart, chartBeats, SCALES } from "../lib/scale-hero/patterns.ts";
import { Judge, windowsFor, starsFor, EXTRA_COST } from "../lib/scale-hero/judge.ts";
import { makeTimeline, timeChart } from "../lib/scale-hero/timeline.ts";
import Database from "better-sqlite3";
import { SCALE_HERO_SCHEMA } from "../lib/scale-hero/schema.ts";
import { getLadder, recordRun, seedLevels, validateRun, recentRuns } from "../lib/scale-hero/store.ts";
import { LEVELS, CHAPTERS, levelById, levelChart, levelNumber, unlockedLevels, levelPatternKey } from "../lib/scale-hero/levels.ts";
import { afterPass, startLadder, isClean } from "../lib/scale-hero/speed.ts";
import { streakFrom } from "../lib/scale-hero/streak.ts";
import { fromQuery, toQuery, chartFor, keyOf, DEFAULT_PATTERN } from "../lib/scale-hero/patternParams.ts";
import { positionsFor } from "../lib/scale-hero/patterns.ts";
import { boxNotes, boxPlacements, boxesFor, boxOf, boxWindow, pickRound, roundChart, normEndless, afterRound, startEndless, endlessSummary, DEFAULT_ENDLESS, type Round } from "../lib/scale-hero/boxes.ts";
import { recordSpeedSession, validateSpeedSession, getSpeedBests, activityTimes } from "../lib/scale-hero/store.ts";
import { NoteTracker, latencyFromPlayAlong, type NoteEvent } from "../lib/scale-hero/noteEvents.ts";
import { nearestOpenString, noteLabel, freqToMidi } from "../lib/scale-hero/notes.ts";
import { noiseFloorFrom, normalizeSettings } from "../lib/scale-hero/settings.ts";
import { ALL_PROGRESSIONS } from "../lib/music/progressions.ts";
import { parseRoman, resolveProgression, keyPc, KEY_NAMES } from "../lib/music/roman.ts";
import { addNoise, midiFreq, renderPlucks, rng } from "./lib/scale-hero-synth.ts";
import { renderClick, clickPeak, CLICK_LEN } from "../lib/scale-hero/click.ts";
import { makeBacking, spanAt, isBleed, attacks, voiceChord, bassRoot } from "../lib/scale-hero/backing.ts";
import { NoteLog, chordsOf, demoSolo, gridOf, keySet, scoreImprov, type ImprovSpec, type PlayedNote } from "../lib/scale-hero/improv.ts";
import { levelImprovSpec } from "../lib/scale-hero/levels.ts";
import { recordImprovRun, validateImprovRun } from "../lib/scale-hero/store.ts";
import { scoreSolo, phrasesOf, SOLO_WEIGHTS, SOLO_MIN_NOTES } from "../lib/scale-hero/improv.ts";
import { coachPrompt, takeCoachAllowance, COACH_MAX_NOTES, COACH_SYSTEM } from "../lib/scale-hero/coach.ts";
import { jamFromQuery, jamToQuery, jamSpec, jamBox, DEFAULT_JAM } from "../lib/scale-hero/jamParams.ts";

let failures = 0;
let passes = 0;
function ok(cond: boolean, msg: string): void {
  if (cond) passes++;
  else {
    failures++;
    console.error(`  ✗ ${msg}`);
  }
}
function midiOf(s: 1 | 2 | 3 | 4 | 5 | 6, f: number): number {
  return [0, 64, 59, 55, 50, 45, 40][s] + f;
}
function BOX_ALL(key: string, scale: "minorPentatonic" | "majorPentatonic"): string[] {
  return [1, 2, 3, 4, 5].flatMap((b) => boxPlacements(key, scale, b).flatMap((w) => shape(key, scale, w.lo, w.hi).map((n) => `${n.string}:${n.fret}`)));
}
function section(name: string): void {
  console.log(`· ${name}`);
}

/** Feed a buffer through the real FrameAnalyser in worklet-sized blocks. */
export function analyse(buf: Float32Array, sr: number, gate = DEFAULT_GATE, block = 512): AnalysisFrame[] {
  const a = new FrameAnalyser(sr, gate);
  const out: AnalysisFrame[] = [];
  for (let i = 0; i < buf.length; i += block) {
    out.push(...a.push(i, buf.subarray(i, Math.min(buf.length, i + block))));
  }
  return out;
}

/** Second-order highpass (RBJ biquad), to imitate a phone mic's low roll-off. */
function highpass(buf: Float32Array, sr: number, fc: number): Float32Array {
  const w = (2 * Math.PI * fc) / sr;
  const q = Math.SQRT1_2;
  const al = Math.sin(w) / (2 * q);
  const cw = Math.cos(w);
  const b0 = (1 + cw) / 2, b1 = -(1 + cw), b2 = (1 + cw) / 2;
  const a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
  const out = new Float32Array(buf.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = y;
  }
  return out;
}

// ---------------------------------------------------------------------------
section("1. FFT agrees with a direct DFT");
{
  const n = 64;
  const r = rng(3);
  const re = new Float64Array(n), im = new Float64Array(n);
  const x = Array.from({ length: n }, () => r() * 2 - 1);
  x.forEach((v, i) => (re[i] = v));
  fft(re, im);
  let worst = 0;
  for (let k = 0; k < n; k++) {
    let sr = 0, si = 0;
    for (let j = 0; j < n; j++) {
      sr += x[j] * Math.cos((-2 * Math.PI * k * j) / n);
      si += x[j] * Math.sin((-2 * Math.PI * k * j) / n);
    }
    worst = Math.max(worst, Math.abs(sr - re[k]), Math.abs(si - im[k]));
  }
  ok(worst < 1e-9, `FFT differs from the DFT by ${worst}`);
  fft(re, im, true);
  let back = 0;
  x.forEach((v, i) => (back = Math.max(back, Math.abs(v - re[i]))));
  ok(back < 1e-9, `inverse FFT doesn't round-trip (${back})`);
}

// ---------------------------------------------------------------------------
section("2. Every note E2..E6, three detunings, two sample rates, soft and bright picks: right note, within 5 cents");
const RANGE: number[] = [];
for (let m = 40; m <= 88; m++) RANGE.push(m);
for (const [sr, scrape, pluckPos] of [[48000, 0.15, 0.2], [44100, 0.15, 0.12], [44100, 1.5, 0.3]]) {
  let worstCents = 0;
  let worstNote = "";
  let lowVoiced = 0;
  // The first configuration covers every note at three detunings; the others
  // every other note at one, to keep the build quick.
  const full = sr === 48000;
  for (const m of full ? RANGE : RANGE.filter((x) => x % 2 === 0)) {
    for (const det of full ? [-30, 0, 17] : [9]) {
      const f = midiFreq(m, det);
      const buf = renderPlucks([{ freq: f, start: 0.05, dur: 0.6, scrape, pluckPos, amp: 0.3 }], sr, 0.7, m * 31 + det + sr);
      addNoise(buf, 0.002, m);
      const frames = analyse(buf, sr);
      // The first 250 ms after the window fills past the onset: where the
      // game judges a note.
      const span = frames.filter((fr) => fr.t >= 0.05 + 2048 / sr && fr.t <= 0.3);
      const voiced = span.filter((fr) => fr.voiced);
      if (voiced.length < span.length * 0.8) lowVoiced++;
      for (const fr of voiced) {
        const c = 1200 * Math.log2(fr.freq / f);
        if (Math.abs(c) > Math.abs(worstCents)) {
          worstCents = c;
          worstNote = `${noteLabel(m)}${det ? ` ${det > 0 ? "+" : ""}${det}c` : ""} @${sr} scrape ${scrape}`;
        }
      }
    }
  }
  ok(Math.abs(worstCents) <= 5, `worst error ${worstCents.toFixed(1)} cents on ${worstNote}`);
  ok(lowVoiced === 0, `${lowVoiced} notes at ${sr} Hz (scrape ${scrape}) were voiced in under 80% of their first 250 ms`);
  console.log(`    ${sr} Hz, scrape ${scrape}: worst ${worstCents.toFixed(2)} cents (${worstNote})`);
}

// ---------------------------------------------------------------------------
section("3. No octave errors when the mic loses the fundamental (low strings through a 150 Hz highpass)");
{
  const sr = 48000;
  let octaveErrors = 0;
  let checked = 0;
  for (let m = 40; m <= 55; m++) {
    const f = midiFreq(m);
    const buf = highpass(renderPlucks([{ freq: f, start: 0, dur: 1 }], sr, 1, m), sr, 150);
    for (const fr of analyse(buf, sr)) {
      if (!fr.voiced || fr.t > 0.8) continue;
      checked++;
      if (Math.abs(1200 * Math.log2(fr.freq / f)) > 50) octaveErrors++;
    }
  }
  ok(checked > 500, `only ${checked} voiced frames to judge`);
  ok(octaveErrors === 0, `${octaveErrors} of ${checked} voiced frames named the wrong note`);
}

// ---------------------------------------------------------------------------
section("4. Silence and hiss are never a note");
{
  const sr = 48000;
  const silent = new Float32Array(sr);
  ok(analyse(silent, sr).every((f) => !f.voiced), "digital silence produced a voiced frame");
  // Hiss well above the default gate: only clarity can reject it.
  const hiss = addNoise(new Float32Array(sr * 2), 0.02, 11);
  const hv = analyse(hiss, sr).filter((f) => f.voiced).length;
  ok(hv === 0, `white noise at -34 dB produced ${hv} voiced frames`);
  // A quiet string under a high calibrated floor is gated out by level.
  const quiet = renderPlucks([{ freq: 110, start: 0, dur: 1, amp: 0.002 }], sr, 1);
  const gated = analyse(quiet, sr, { ...DEFAULT_GATE, noiseFloorDb: -50 }).filter((f) => f.voiced).length;
  ok(gated === 0, `a -60 dB note passed a -50 dB floor (${gated} frames)`);
  // The game's click (a 2.6–3.2 kHz blip) sits above the guitar. Its
  // multiples at 2 or 3 periods land inside the search range; the detector
  // must not report them as a note.
  for (const hz of [2600, 2900, 3200]) {
    const click = new Float32Array(sr);
    for (let i = 0; i < sr; i++) click[i] = 0.3 * Math.sin((2 * Math.PI * hz * i) / sr);
    const cv = analyse(click, sr).filter((f) => f.voiced).length;
    ok(cv === 0, `a ${hz} Hz tone (the click) produced ${cv} voiced frames`);
  }
  // The real click, four a second at full level: never voiced, peak exactly
  // 1, and almost none of its energy below 1.5 kHz (a one-pole low-pass).
  for (const accent of [true, false]) {
    const c = renderClick(sr, accent);
    let pk = 0;
    for (const v of c) pk = Math.max(pk, Math.abs(v));
    ok(Math.abs(pk - 1) < 1e-9 && c.length === Math.round(CLICK_LEN * sr), `click peak ${pk.toFixed(3)}, ${c.length} samples`);
    // Plain DFT over the click: energy in the bins under 1.5 kHz vs all bins.
    let lo = 0;
    let all = 0;
    const N = c.length;
    for (let k = 0; k <= N / 2; k++) {
      let re = 0;
      let im = 0;
      for (let n = 0; n < N; n++) {
        const ph = (2 * Math.PI * k * n) / N;
        re += c[n] * Math.cos(ph);
        im -= c[n] * Math.sin(ph);
      }
      const e = re * re + im * im;
      all += e;
      if ((k * sr) / N < 1500) lo += e;
    }
    ok(lo / all < 0.03, `click energy under 1.5 kHz is ${((100 * lo) / all).toFixed(1)}% (accent ${accent})`);
    const train = new Float32Array(sr * 2);
    for (let k = 0; k < 8; k++) train.set(c, Math.round(k * 0.25 * sr));
    const cv = analyse(train, sr).filter((f) => f.voiced).length;
    ok(cv === 0, `the click at full level produced ${cv} voiced frames (accent ${accent})`);
  }
  ok(clickPeak(0.6, true) > 0.8 && clickPeak(1, true) === 1 && clickPeak(1, false) < 1 && clickPeak(0, true) === 0, "click volume: 0.6 plays loud, the top clips at full, off-beats softer, 0 is silent");
}

// ---------------------------------------------------------------------------
section("5. Frame timestamps are on the audio clock");
{
  const sr = 48000;
  const frames = analyse(new Float32Array(sr), sr);
  // First frame completes when the 2048-sample window fills and lands on a
  // 256-sample hop; each later one is one hop on.
  ok(Math.abs(frames[0].t - 2048 / sr) < 1e-9, `first frame at ${frames[0].t}`);
  const hops = frames.slice(1).map((f, i) => f.t - frames[i].t);
  ok(hops.every((h) => Math.abs(h - 256 / sr) < 1e-9), "frames are not one hop apart");
  // A dropped block restarts the window instead of splicing two moments.
  const a = new FrameAnalyser(sr);
  a.push(0, new Float32Array(4096));
  const after = a.push(10000, new Float32Array(1024));
  ok(after.length === 0, "a gap in the sample stream spliced the window");
}

// ---------------------------------------------------------------------------
section("6. Tuner smoothing and the tuning check");
{
  const sm = new TunerSmoother();
  const f = midiFreq(45, 12); // A2, 12 cents sharp
  const frames: AnalysisFrame[] = [];
  for (let i = 0; i < 12; i++) {
    // Every fourth frame jumps an octave: the median must ignore it.
    const fr = i % 4 === 3 ? f * 2 : f;
    frames.push({ t: i * 0.005, freq: fr, clarity: 0.95, db: -30, shortDb: -30, fluxDb: -40, voiced: true });
  }
  sm.push(frames);
  const r = sm.reading();
  ok(r !== null && r.midi === 45 && Math.abs(r.cents - 12) < 0.5, `smoothed reading ${JSON.stringify(r)}`);
  const o = nearestOpenString(midiFreq(45, -8));
  ok(o.string === 5 && Math.abs(o.cents + 8) < 0.01, `open A read as ${JSON.stringify(o)}`);
  ok(nearestOpenString(midiFreq(64, 3)).string === 1, "open high e not recognised");
  ok(Math.round(freqToMidi(82.4069)) === 40, "E2 is not MIDI 40");
}

// ---------------------------------------------------------------------------
section("7. Settings: noise floor percentile, sanitising");
{
  const dbs = Array.from({ length: 100 }, (_, i) => -70 + i * 0.1); // -70..-60.1
  dbs[50] = -10; // a cough
  const floor = noiseFloorFrom(dbs);
  ok(floor !== null && floor > -62 && floor <= -59.5, `floor ${floor} isn't the 90th percentile + 1 dB`);
  ok(noiseFloorFrom([-50, -50]) === null, "two frames are not a measurement");
  const s = normalizeSettings({ noiseFloorDb: 5, orientation: "sideways", latencyMs: "12" });
  ok(s.noiseFloorDb === -10 && s.orientation === "tab" && s.latencyMs === 0, `bad settings survived: ${JSON.stringify(s)}`);
}

// ---------------------------------------------------------------------------
section("8. The shared progression library and Roman-numeral parser (from the Triad trainer)");
{
  const bad = ALL_PROGRESSIONS.filter((p) => !parseRoman(p.p));
  ok(bad.length === 0, `unparseable progressions: ${bad.map((p) => p.n).join(", ")}`);
  ok(ALL_PROGRESSIONS.length === 66, `expected the trainer's 66 progressions, got ${ALL_PROGRESSIONS.length}`);
  ok(new Set(ALL_PROGRESSIONS.map((p) => p.id)).size === ALL_PROGRESSIONS.length, "duplicate ids");
  const names = (p: string, k: string) => resolveProgression(p, k)?.map((c) => c.name).join(" ");
  ok(names("I V vi IV", "C") === "C G Am F", "I V vi IV in C");
  ok(names("i bVII bVI V", "A") === "Am G F E", "Andalusian in A");
  ok(names("ii° V i", "A") === "B° E Am", "minor ii V i in A");
  ok(names("I IV V", "Bb") === "Bb Eb F", "flat key spelling");
  ok(names("i iv v", "D") === "Dm Gm Am", "minor key in D");
  ok(parseRoman("I, IV – V")?.length === 3, "comma/dash separators");
  ok(parseRoman("I X") === null, "an invalid token must reject the whole string");
  const ac = resolveProgression("I", "C")![0];
  ok(ac.pcs.join() === "0,4,7", "C major chord tones");
}

// ---------------------------------------------------------------------------
section("9. Note events: scale runs with strings left ringing, every note once, onset within 10 ms");
// Box 1 of A minor pentatonic, two notes a string, played the way a guitarist
// plays it: each string rings until it is plucked again (or 1.2 s), so every
// new note sounds over the one before. The tracker has to find each pluck,
// name it, and stamp it with the pluck's own time.
const BOX = [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72];
const BOX_STR = [6, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1];
function trackRun(idx: number[], gap: number, sr: number, opts: { noise?: number; seed?: number } = {}) {
  const notes = idx.map((i) => BOX[i]);
  const strs = idx.map((i) => BOX_STR[i]);
  const plucks = notes.map((m, i) => {
    let j = i + 1;
    while (j < notes.length && strs[j] !== strs[i]) j++;
    const end = j < notes.length ? j * gap : i * gap + 1.2;
    return { freq: midiFreq(m), start: 0.3 + i * gap, dur: Math.min(end - i * gap, 1.2), amp: 0.3, body: true };
  });
  const buf = renderPlucks(plucks, sr, 0.3 + notes.length * gap + 1.5, opts.seed ?? 5);
  addNoise(buf, opts.noise ?? 0.002);
  const a = new FrameAnalyser(sr);
  const tr = new NoteTracker({ sampleRate: sr, windowSize: 2048, hop: 256 });
  const got: NoteEvent[] = [];
  let ends = 0;
  for (let i = 0; i < buf.length; i += 512) {
    for (const e of tr.push(a.push(i, buf.subarray(i, i + 512)))) {
      if (e.type === "note") got.push(e.note);
      else ends++;
    }
  }
  return { notes, starts: plucks.map((p) => p.start), got, ends };
}
{
  const up = [...BOX.keys()];
  const ud = [...up, ...[...up].reverse().slice(1)];
  // Exact: every note, in order, right pitch, onset within 10 ms.
  const exact: [string, number[], number, number][] = [
    ["quarters 60 up", up, 1, 48000],
    ["quarters 160 up", up, 60 / 160, 48000],
    ["eighths 90 up-down", ud, 30 / 90, 44100],
    ["eighths 120 up-down", ud, 30 / 120, 48000],
    ["eighths 160 up-down", ud, 30 / 160, 48000],
  ];
  for (const [name, idx, gap, sr] of exact) {
    const r = trackRun(idx, gap, sr);
    const same = r.got.length === r.notes.length && r.got.every((n, i) => n.midi === r.notes[i]);
    ok(same, `${name}: expected ${r.notes.join(" ")}, got ${r.got.map((n) => n.midi).join(" ")}`);
    if (same) {
      const worst = Math.max(...r.got.map((n, i) => Math.abs(n.onsetTime - r.starts[i]) * 1000));
      ok(worst <= 10, `${name}: worst onset error ${worst.toFixed(1)} ms`);
      const lag = Math.max(...r.got.map((n) => (n.detectedAt - n.onsetTime) * 1000));
      ok(lag <= 120, `${name}: a note took ${lag.toFixed(0)} ms to be reported`);
      ok(r.got.every((n) => Math.abs(n.cents) <= 10), `${name}: cents off a perfectly tuned synth`);
    }
  }
  // Sixteenths at 120 (8 notes a second over ringing strings): the stated
  // limit. At least 90% right and nothing extra; 16ths at 150 and faster are
  // out of reach for a 43 ms window with every string ringing (docs).
  const r = trackRun(ud, 15 / 120, 48000);
  const right = r.got.filter((n, i) => n.midi === r.notes[i]).length;
  ok(r.got.length === r.notes.length && right >= 0.9 * r.notes.length, `sixteenths 120: ${right}/${r.notes.length} right, ${r.got.length} events`);
}
{
  // Repeated notes on one string: each pluck is its own event.
  const sr = 48000;
  const plucks = [0, 1, 2, 3].map((i) => ({ freq: midiFreq(57), start: 0.3 + i * 0.25, dur: 0.25, amp: 0.3, body: true }));
  const buf = renderPlucks(plucks, sr, 1.8, 9);
  addNoise(buf, 0.002);
  const a = new FrameAnalyser(sr);
  const tr = new NoteTracker({ sampleRate: sr, windowSize: 2048, hop: 256 });
  const got: NoteEvent[] = [];
  for (let i = 0; i < buf.length; i += 512)
    for (const e of tr.push(a.push(i, buf.subarray(i, i + 512)))) if (e.type === "note") got.push(e.note);
  ok(got.length === 4 && got.every((n) => n.midi === 57), `four plucks of A3 at 240 bpm → ${got.map((n) => n.midi).join(" ")}`);
  ok(got.every((n) => n.source === "energy"), "a repeated pluck must come from the energy path");
}
{
  // Silence, hiss and a clicking metronome are never a note. The click is
  // the game's own waveform (lib/scale-hero/click.ts), leaking in loud: the
  // mic right next to the speaker at full volume.
  const sr = 48000;
  const buf = new Float32Array(sr * 3);
  addNoise(buf, 0.01, 4);
  for (let k = 0; k < 6; k++) {
    const s0 = Math.round((0.3 + k * 0.5) * sr);
    const c = renderClick(sr, k % 4 === 0);
    for (let n = 0; n < c.length; n++) buf[s0 + n] += 0.6 * c[n];
  }
  const a = new FrameAnalyser(sr);
  const tr = new NoteTracker({ sampleRate: sr, windowSize: 2048, hop: 256 });
  let notes = 0;
  for (let i = 0; i < buf.length; i += 512) notes += tr.push(a.push(i, buf.subarray(i, i + 512))).filter((e) => e.type === "note").length;
  ok(notes === 0, `hiss + clicks produced ${notes} notes`);
}

// ---------------------------------------------------------------------------
section("10. Latency from a play-along: the median, robust to a missed and a doubled pluck");
{
  const clicks = Array.from({ length: 8 }, (_, i) => 1 + i * 0.6);
  const rand = rng(3);
  const onsets = clicks.map((c) => c + 0.085 + (rand() - 0.5) * 0.02);
  onsets.splice(3, 1); // one click missed
  onsets.push(clicks[5] + 0.3); // a stray second pluck
  const r = latencyFromPlayAlong(clicks, onsets.sort((a, b) => a - b));
  ok(r !== null && Math.abs(r.latencyMs - 85) <= 6, `latency ${r?.latencyMs} ms, expected ~85`);
  ok(r !== null && r.matched === 7, `matched ${r?.matched}, expected 7`);
  ok(latencyFromPlayAlong(clicks, [1.1, 1.7]) === null, "two plucks are not a calibration");
}

// ---------------------------------------------------------------------------
section("11. Scale shapes and charts");
{
  const box1 = shape("A", "minorPentatonic", 5, 8);
  ok(box1.map((p) => p.midi).join() === BOX.join(), `A minor pentatonic box 1: ${box1.map((p) => p.midi).join(" ")}`);
  ok(box1.map((p) => p.string).join() === BOX_STR.join(), "box 1 strings, two per string");
  ok(box1.map((p) => p.fret).join() === "5,8,5,7,5,7,5,7,5,8,5,8", `box 1 frets ${box1.map((p) => p.fret).join()}`);
  // Every shape: ascending, in the scale, inside its window.
  for (const [key, sc, lo, hi] of [["G", "major", 2, 5], ["E", "naturalMinor", 7, 10], ["D", "dorian", 9, 13], ["C", "blues", 7, 11]] as const) {
    const sh = shape(key, sc, lo, hi);
    const root = ["C", "", "D", "", "E", "", "", "G"].indexOf(key);
    const pcs = new Set(SCALES[sc].intervals.map((i) => (root + i) % 12));
    ok(sh.length >= SCALES[sc].intervals.length * 2, `${key} ${sc} ${lo}-${hi}: only ${sh.length} notes`);
    ok(sh.every((p, i) => i === 0 || p.midi > sh[i - 1].midi), `${key} ${sc}: not strictly ascending`);
    ok(sh.every((p) => pcs.has(p.midi % 12) && p.fret >= lo && p.fret <= hi), `${key} ${sc}: a note outside the scale or window`);
  }
  const c = (o: Parameters<typeof buildChart>[0]) => buildChart(o).map((n) => n.midi - 45).join(",");
  ok(c({ positions: box1, count: 5, order: "up", perBeat: 1 }) === "0,3,5,7,10", "level 1: first five notes up");
  ok(c({ positions: box1, count: 5, order: "down", perBeat: 1 }) === "10,7,5,3,0", "first five down");
  ok(c({ positions: box1, count: 4, order: "updown", perBeat: 1 }) === "0,3,5,7,5,3,0", "up-down doesn't repeat the top");
  ok(c({ positions: box1, count: 5, order: "up", sequence: "threes", perBeat: 1 }) === "0,3,5,3,5,7,5,7,10", "threes");
  ok(c({ positions: box1, count: 4, order: "up", sequence: "thirds", perBeat: 1 }) === "0,5,3,7", "thirds");
  ok(c({ positions: box1, count: 4, order: "down", sequence: "threes", perBeat: 1 }) === "7,5,3,5,3,0", "threes descending");
  const eighths = buildChart({ positions: box1, order: "up", perBeat: 2 });
  ok(eighths[3].beat === 1.5 && chartBeats(eighths) === 8, "eighths: beat positions and whole bars");
}

// ---------------------------------------------------------------------------
section("12. Judging: windows, grades, octaves, extras, misses, results");
{
  const box1 = shape("A", "minorPentatonic", 5, 8);
  const chart = buildChart({ positions: box1, count: 5, order: "up", perBeat: 1 });
  const tl = makeTimeline({ bpm: 60, start: 10, chartBeats: chartBeats(chart) });
  ok(tl.clicks.length === 12 && tl.clicks[0].countIn && !tl.clicks[4].countIn && tl.at(0) === 14, "one-bar count-in, then the chart");
  const notes = timeChart(chart, tl);
  const w = windowsFor(200);
  const mk = (exactOctave = false) => new Judge(notes, { windows: w, exactOctave });
  let j = mk();
  notes.forEach((n) => j.hear(n.midi, n.time + 0.01));
  let r = j.summary();
  ok(r.counts.perfect === 5 && r.accuracy === 100 && r.stars === 3 && r.maxCombo === 5, `all perfect: ${JSON.stringify(r.counts)}`);
  j = mk();
  const ev = [0.05, -0.1, 0.19].map((d, i) => j.hear(notes[i].midi, notes[i].time + d));
  const kinds = (e: ReturnType<Judge["hear"]>) => (e === null ? "ignored" : e.kind === "hit" ? e.grade : e.kind);
  ok(ev.map(kinds).join() === "perfect,good,ok", `grades by distance: ${ev.map(kinds).join()}`);
  ok(kinds(j.hear(notes[3].midi + 1, notes[3].time + 0.21)) === "extra", "a wrong note outside every window is an extra");
  ok(j.tick(notes[4].time + 1).length === 2 && j.combo === 0, "unplayed notes miss when their window closes, combo resets");
  r = j.summary();
  ok(r.counts.miss === 2 && r.extras === 1 && r.accuracy === 45 && r.stars === 0, `results: ${JSON.stringify({ c: r.counts, a: r.accuracy })}`);
  ok(r.trouble[0].misses === 1 && r.trouble.length === 3, "trouble spots: misses first");
  // Octaves and overtones.
  j = mk(false);
  ok(kinds(j.hear(notes[0].midi + 12, notes[0].time)) === "perfect", "pitch-class mode accepts the octave");
  j = mk(true);
  ok(kinds(j.hear(notes[0].midi - 12, notes[0].time)) === "extra", "exact mode refuses the octave below (no overtone sounds lower)");
  ok(kinds(j.hear(notes[0].midi + 1, notes[0].time)) === "extra", "a wrong note is an extra");
  ok(j.combo === 0 && j.extras === 2 && kinds(j.hear(notes[0].midi, notes[0].time)) === "perfect", "extras don't consume the note");
  j = mk(true);
  ok(kinds(j.hear(notes[0].midi + 12, notes[0].time + 0.01)) === "perfect", "exact mode: the octave-up overtone still plays the note");
  ok(kinds(j.hear(notes[1].midi + 19, notes[1].time + 0.01)) === "perfect", "exact mode: the 3rd harmonic (+19) still plays the note");
  // Echoes of what was played are not extras.
  j = mk(true);
  j.hear(notes[0].midi, notes[0].time);
  ok(j.hear(notes[0].midi, notes[0].time + 0.35) === null, "the same pitch ringing on is ignored");
  ok(j.hear(notes[0].midi + 12, notes[0].time + 0.5) === null, "its overtone ringing on is ignored");
  ok(j.hear(notes[0].midi + 3, notes[0].time + 0.05) === null, "a second onset right on a hit is the same pluck");
  ok(j.hear(notes[0].midi + 1, notes[0].time + 0.4, 0.6) === null, "a vague pitch that matches nothing is noise");
  ok(j.extras === 0, "none of those counted");
  ok(kinds(j.hear(notes[0].midi + 1, notes[0].time + 0.4, 0.95)) === "extra", "a clear wrong note is still an extra");
  ok(kinds(j.hear(notes[0].midi, notes[0].time + 0.75)) === "extra", "replaying a note after it stopped ringing is an extra");
  ok(j.score === 100 - 2 * EXTRA_COST, `extras cost ${EXTRA_COST} each: score ${j.score}`);
  // A repeated pitch goes to the nearest of its two notes.
  const rep = timeChart(buildChart({ positions: [box1[0], box1[0], box1[0]], order: "up", perBeat: 4 }), tl);
  j = new Judge(rep, { windows: w, exactOctave: true });
  const e2 = j.hear(45, rep[1].time + 0.02);
  ok(e2?.kind === "hit" && e2.index === 1, "a repeat hits the nearest note, not the first open one");
  // Tendency and multiplier.
  j = mk();
  notes.forEach((n) => j.hear(n.midi, n.time + 0.04));
  ok(j.summary().tendency === "late" && j.summary().meanOffsetMs === 40, "40 ms late reads late");
  ok(starsFor(94.9) === 2 && starsFor(95) === 3 && starsFor(69.9) === 0, "star thresholds");
  const long = timeChart(buildChart({ positions: box1, order: "updown", perBeat: 2 }), tl);
  j = new Judge(long, { windows: w, exactOctave: true });
  long.forEach((n) => j.hear(n.midi, n.time));
  ok(j.multiplier === 3 && j.maxCombo === 23, `multiplier after 23 in a row: ${j.multiplier}`);
  // The hit that completes 8 in a row is the first at 2×: 7 at 1×, 8 at 2×, 8 at 3×.
  ok(j.score === 100 * (7 + 16 + 24), `score ${j.score}`);
}

// ---------------------------------------------------------------------------
section("13. End to end: a player 80 ms late with a few ms of jitter scores three stars");
{
  // Synthesise the player: each chart note plucked at its time + latency +
  // jitter, strings ringing as in section 9, through the analyser and the
  // tracker; the judge takes the latency off as the game does.
  const sr = 48000;
  const box1 = shape("A", "minorPentatonic", 5, 8);
  const latency = 0.08;
  for (const [bpm, perBeat] of [[70, 1], [90, 2]] as const) {
    const chart = buildChart({ positions: box1, order: "updown", perBeat });
    const tl = makeTimeline({ bpm, start: 0.2, chartBeats: chartBeats(chart) });
    const notes = timeChart(chart, tl);
    const rand = rng(bpm);
    const plucks = notes.map((n, i) => {
      let k = i + 1;
      while (k < notes.length && notes[k].string !== n.string) k++;
      const start = n.time + latency + (rand() - 0.5) * 0.02;
      const until = k < notes.length ? notes[k].time + latency : start + 1.2;
      return { freq: midiFreq(n.midi), start, dur: Math.min(until - start, 1.2), amp: 0.3, body: true };
    });
    const buf = renderPlucks(plucks, sr, tl.end + 1, bpm);
    addNoise(buf, 0.002);
    const a = new FrameAnalyser(sr);
    const tr = new NoteTracker({ sampleRate: sr, windowSize: 2048, hop: 256 });
    const j = new Judge(notes, { windows: windowsFor(120), exactOctave: true });
    for (let i = 0; i < buf.length; i += 512) {
      for (const e of tr.push(a.push(i, buf.subarray(i, i + 512)))) {
        if (e.type === "note") j.hear(e.note.midi, e.note.onsetTime - latency);
      }
      j.tick(i / sr - latency - 0.2);
    }
    j.tick(Infinity);
    const r = j.summary();
    ok(r.stars === 3 && r.counts.miss === 0 && r.extras === 0, `${bpm} bpm ×${perBeat}: ${r.accuracy}% ${JSON.stringify(r.counts)} extras ${r.extras}`);
    ok(r.meanOffsetMs !== null && Math.abs(r.meanOffsetMs) <= 8, `${bpm} bpm: mean offset ${r.meanOffsetMs} ms after the latency correction`);
  }
}

// ---------------------------------------------------------------------------
section("14. Levels, saved runs and progress (throwaway database, the real store)");
{
  ok(new Set(LEVELS.map((l) => l.id)).size === LEVELS.length && LEVELS[0].id === 1, "level ids are unique and level 1 comes first");
  ok(levelChart(LEVELS[0]).map((n) => n.midi).join() === "45,48,50,52,55", "level 1 is the first five notes of box 1, up");
  ok(levelChart(LEVELS[1]).map((n) => n.midi).join() === "55,52,50,48,45", "level 2 is the same five, down");
  ok(levelChart(levelById(3)!).length === 23, "level 3 is the whole box up and down");
  const first = LEVELS.filter((l) => l.chapter === CHAPTERS[0].title && !l.improv);
  ok(first.every((l, i) => i === 0 || l.okMs <= first[i - 1].okMs), "windows only tighten through the first chapter");
  ok(LEVELS.every((l) => l.okMs >= 100 && l.okMs <= 250), "every window between ±100 and ±250 ms");
  const u = (s: Record<number, number>) => [...unlockedLevels(s)].join();
  ok(u({}) === "1" && u({ 1: 1 }) === "1,2" && u({ 1: 1, 2: 1 }) === "1,2,14", `unlock rule follows ladder order: ${u({ 1: 1, 2: 1 })}`);
  ok(u({ 1: 0, 2: 3 }) === "1,2,14", "a level that already has a star stays open, and opens the next (levels inserted later don't lock earned ones)");

  const db = new Database(":memory:");
  db.exec(SCALE_HERO_SCHEMA);
  seedLevels(db);
  seedLevels(db);
  ok((db.prepare("SELECT COUNT(*) n FROM scale_levels").get() as { n: number }).n === LEVELS.length, "seeding twice leaves one row a level");
  const base = {
    clientId: "run-00000001",
    kind: "level",
    levelId: 1,
    pattern: { level: 1 },
    bpm: 50,
    okMs: 250,
    exactOctave: false,
    counts: { perfect: 3, good: 1, ok: 0, miss: 1 },
    extras: 2,
    score: 370,
    maxCombo: 4,
    meanOffsetMs: 14,
    trouble: [{ string: 4, fret: 5, midi: 55, misses: 1, oks: 0 }],
    latencyMs: 90,
    playedAt: "2026-12-12T20:00:00.000Z",
  };
  const v = validateRun({ ...base, accuracy: 100, stars: 3 });
  ok(v.ok, `a good run validates: ${v.ok ? "" : v.error}`);
  const r1 = recordRun(db, (v as { run: Parameters<typeof recordRun>[1] }).run);
  // 3 + 0.75 of 5 = 75%: the server's figure, not the client's 100.
  ok(r1.accuracy === 75 && r1.stars === 1 && r1.unlocked === 2 && r1.newBest, `first run: ${JSON.stringify(r1)}`);
  const again = recordRun(db, (validateRun(base) as { run: Parameters<typeof recordRun>[1] }).run);
  ok(again.duplicate && again.id === r1.id, "a resent run (same clientId) is stored once");
  const worse = validateRun({ ...base, clientId: "run-00000002", counts: { perfect: 0, good: 0, ok: 1, miss: 4 }, playedAt: "2026-12-12T20:05:00.000Z" });
  const r2 = recordRun(db, (worse as { run: Parameters<typeof recordRun>[1] }).run);
  ok(r2.stars === 0 && !r2.newBest && r2.unlocked === null, "a worse run is saved but changes no best");
  const ladder = getLadder(db);
  const l1 = ladder[0];
  ok(l1.progress?.bestStars === 1 && l1.progress.bestAccuracy === 75 && l1.progress.plays === 2, `level 1 progress: ${JSON.stringify(l1.progress)}`);
  ok(ladder[1].unlocked && !ladder[2].unlocked, "level 2 open, the one after it not");
  ok(recentRuns(db).length === 2 && recentRuns(db)[0].accuracy === 10, "recent runs, newest first");
  // Refusals.
  const bad: [string, Record<string, unknown>][] = [
    ["counts that don't match the level's chart", { counts: { perfect: 5, good: 0, ok: 0, miss: 1 } }],
    ["an unknown level", { levelId: 99 }],
    ["a negative count", { counts: { perfect: -1, good: 3, ok: 2, miss: 1 } }],
    ["a combo longer than the run", { maxCombo: 9 }],
    ["a bad clientId", { clientId: "x" }],
    ["a bad date", { playedAt: "yesterday" }],
    ["an off-neck trouble spot", { trouble: [{ string: 7, fret: 5, midi: 55, misses: 1, oks: 0 }] }],
  ];
  for (const [why, patch] of bad) ok(!validateRun({ ...base, ...patch }).ok, `refuses ${why}`);
  ok(validateRun({ ...base, kind: "free", levelId: null, counts: { perfect: 9, good: 0, ok: 0, miss: 0 }, maxCombo: 9 }).ok, "a free run has any length");
}

// ---------------------------------------------------------------------------
section("15. Levels 4-10, the speed ladder, free-play patterns, the streak");
{
  ok(LEVELS.filter((l) => !l.improv).length === 32, `32 charted levels, got ${LEVELS.filter((l) => !l.improv).length}`);
  for (const l of LEVELS) {
    const c = levelChart(l);
    ok(c.length >= 5 && c.every((n) => n.fret >= 0 && n.fret <= 15), `level ${l.id}: ${c.length} playable notes`);
    ok(c.every((n, i) => i === 0 || n.beat > c[i - 1].beat), `level ${l.id}: beats strictly increase`);
  }
  ok(LEVELS.slice(LEVELS.findIndex((l) => l.id === 4)).filter((l) => !l.improv).every((l) => l.exactOctave), "exact octave from level 4 on");
  const g = levelChart(levelById(6)!);
  ok(g[0].midi === 43 && Math.max(...g.map((n) => n.midi)) === 67, "level 6 is G2 to G4 and back");
  ok(levelChart(levelById(9)!)[0].fret === 0, "level 9 is in open position");
  ok(levelChart(levelById(10)!).some((n) => n.midi % 12 === 3), "level 10 has the blue note (E flat)");

  // Speed ladder rules.
  ok(isClean(90, 1) && !isClean(89.9, 0) && !isClean(95, 2), "clean = 90% and at most one miss");
  let st = startLadder(60);
  st = afterPass(st, 95, 0);
  st = afterPass(st, 92, 1);
  ok(st.bpm === 68 && st.best === 64 && !st.over, `two clean passes: ${st.bpm} bpm, best ${st.best}`);
  st = afterPass(st, 80, 3);
  ok(st.bpm === 68 && st.fails === 1 && !st.over, "a failed pass keeps the tempo");
  st = afterPass(st, 96, 0);
  st = afterPass(st, 70, 5);
  ok(st.over && st.best === 68 && st.passes.length === 5, `ends at the second fail, best ${st.best}`);
  ok(afterPass(st, 100, 0) === st, "nothing after the end");

  // Free-play parameters.
  const p = { ...DEFAULT_PATTERN, key: "Bb", scale: "dorian" as const, lo: 6, hi: 10, sequence: "fours" as const, perBeat: 4, bpm: 88, okMs: 90, fromRoot: true, octaves: 2 };
  const back = fromQuery(Object.fromEntries(new URLSearchParams(toQuery(p))));
  const canon = (o: object) => JSON.stringify(Object.entries(o).sort());
  ok(canon(back) === canon(p), `query round trip: ${toQuery(p)}`);
  const junk = fromQuery({ key: "H", scale: "lydian", lo: "-3", per: "9", bpm: "2000", order: "sideways" });
  ok(junk.key === "A" && junk.scale === "minorPentatonic" && junk.perBeat === 1 && junk.bpm === 70 && junk.order === "updown", "junk falls back to defaults");
  ok(chartFor(p).length > 10, "a free pattern builds");
  ok(positionsFor("A", "minorPentatonic").map((x) => x.lo).join() === "0,3,5,8,10,12", "A minor pentatonic: five boxes from the low E notes, 0-12");
  ok(keyOf({ ...DEFAULT_PATTERN, perBeat: 2, bpm: 99, okMs: 99 }) === levelPatternKey(levelById(5)!), "level 5 and the same free pattern share a speed best (tempo and window aren't part of the key)");

  // Speed sessions in the store.
  const db = new Database(":memory:");
  db.exec(SCALE_HERO_SCHEMA);
  const sess = (id: string, passes: [number, number, number][], day: string) =>
    validateSpeedSession({
      sessionId: id,
      patternKey: "key-1",
      label: "A minor pentatonic",
      pattern: { key: "A" },
      passes: passes.map(([bpm, accuracy, misses], i) => ({ bpm, accuracy, misses, playedAt: `${day}T0${i}:00:00.000Z` })),
    });
  const s1 = sess("session-0001", [[60, 95, 0], [64, 91, 1], [68, 70, 4], [68, 80, 2]], "2026-12-01");
  ok(s1.ok, "a session validates");
  let res = recordSpeedSession(db, (s1 as { s: Parameters<typeof recordSpeedSession>[1] }).s);
  ok(res.best === 64 && res.newBest && res.previousBest === null, `first session: ${JSON.stringify(res)}`);
  res = recordSpeedSession(db, (s1 as { s: Parameters<typeof recordSpeedSession>[1] }).s);
  ok((db.prepare("SELECT COUNT(*) n FROM speed_passes").get() as { n: number }).n === 4 && !res.newBest, "a resent session adds nothing");
  const s2 = sess("session-0002", [[64, 93, 0], [68, 97, 0], [72, 60, 6], [72, 50, 9]], "2026-12-03");
  res = recordSpeedSession(db, (s2 as { s: Parameters<typeof recordSpeedSession>[1] }).s);
  ok(res.best === 68 && res.previousBest === 64 && res.newBest, "a faster clean pass is the new best");
  const bests = getSpeedBests(db);
  ok(bests.length === 1 && bests[0].history.map((h) => h.bpm).join() === "64,68", `history per session: ${JSON.stringify(bests[0]?.history)}`);
  ok(!validateSpeedSession({ ...s1, sessionId: "x" }).ok && !validateSpeedSession({ sessionId: "session-0003", patternKey: "key-1", label: "l", pattern: {}, passes: [] }).ok, "refuses a bad id and an empty session");
  ok(activityTimes(db, "2026-01-01").length === 8, "speed passes count as activity");

  // Streak, in a zone.
  const tz = "America/Denver";
  const now = new Date("2026-12-12T18:00:00Z"); // 11 AM Dec 12 in Denver
  const t = (s: string) => new Date(s).toISOString();
  let k = streakFrom([t("2026-12-12T16:00:00Z"), t("2026-12-11T16:00:00Z"), t("2026-12-10T16:00:00Z"), t("2026-12-05T16:00:00Z")], tz, now);
  ok(k.current === 3 && k.longest === 3 && k.playedToday, `three days running: ${JSON.stringify(k)}`);
  k = streakFrom([t("2026-12-11T16:00:00Z"), t("2026-12-10T16:00:00Z")], tz, now);
  ok(k.current === 2 && !k.playedToday, "not played yet today: the streak still stands");
  // 9 PM in Denver on Dec 11 is already Dec 12 in UTC.
  k = streakFrom([t("2026-12-12T04:00:00Z")], tz, now);
  ok(k.days[0] === "2026-12-11" && k.current === 1, `a Denver evening counts on its own day: ${k.days}`);
  k = streakFrom([t("2026-12-09T16:00:00Z")], tz, now);
  ok(k.current === 0 && k.longest === 1, "a gap breaks it");
}

// ---------------------------------------------------------------------------
section("16. Backing tracks, the bleed filter, improvisation tiers 11-12, jams");
{
  // The schedule.
  const chords = resolveProgression("i bVII bVI bVII", "A")!;
  const b = makeBacking({ chords, bpm: 80, at: 1, loops: 2 });
  const bar = 3; // 4 beats at 80
  ok(b.spans.length === 8 && Math.abs(b.start - (1 + bar)) < 1e-9 && Math.abs(b.end - (1 + 9 * bar)) < 1e-9, `8 bars after a one-bar count-in: ${b.start}..${b.end}`);
  ok(b.clicks.length === 36 && b.clicks.filter((c) => c.countIn).length === 4 && b.clicks.filter((c) => c.accent).length === 9, "a click every beat, count-in first, accent on 1");
  ok(b.bass.length === 16 && b.chordHits.length === 8, "bass on 1 and 3, a pad chord a bar");
  ok(spanAt(b, b.start + 1.5 * bar)?.chord.name === "G" && spanAt(b, b.start - 0.1) === null && spanAt(b, b.end) === null, "the chord under a moment");
  ok(makeBacking({ chords, bpm: 80, at: 0, style: "strum" }).chordHits.length === 16, "strum: every beat");
  ok(makeBacking({ chords, bpm: 80, at: 0, barsPerChord: 2 }).spans[1].t0 - makeBacking({ chords, bpm: 80, at: 0, barsPerChord: 2 }).spans[0].t0 === 2 * bar, "two bars a chord");
  const voiced = chords.map((c) => voiceChord(c.pcs));
  ok(voiced.every((v) => v.every((m) => m >= 52 && m < 64)) && voiced[0].join() === "52,57,60", `pad voicing E3..E4: ${voiced[0]}`);
  ok(chords.every((c) => bassRoot(c.root) >= 36 && bassRoot(c.root) < 48 && bassRoot(c.root) % 12 === c.root), "bass roots C2..B2");

  // Bleed: an attack of the same note (or octave), just after, is the speaker.
  const atk = attacks(b);
  const a0 = b.start; // Am: bass A2 (45), pad E3 A3 C4
  ok(isBleed(b, 45, a0 + 0.05, atk) && isBleed(b, 57, a0 + 0.1, atk) && isBleed(b, 69, a0 + 0.02, atk), "same note or an octave, just after the attack: bleed");
  ok(!isBleed(b, 50, a0 + 0.05, atk) && !isBleed(b, 57, a0 + 0.4, atk) && !isBleed(b, 57, a0 - 0.2, atk), "another note, or long after/before: not bleed");

  // Scoring: tier 11.
  const lvl11 = levelImprovSpec(levelById(11)!)!;
  const lvl12 = levelImprovSpec(levelById(12)!)!;
  ok(lvl11.tier === "key" && lvl12.tier === "changes" && chordsOf(lvl12).map((c) => c.name).join() === "Am,F,C,G", "levels 11 and 12");
  ok([...keySet(lvl12)].sort((x, y) => x - y).join() === "0,2,4,5,7,9,11", "vi IV I V is C major, not A minor's key");
  ok(keySet(lvl11).has(7) && !keySet(lvl11).has(6), "A minor: G in, F# out");
  const demo11 = demoSolo(lvl11);
  ok(scoreImprov(lvl11, demo11).score === 100, `demo solo stays in key: ${scoreImprov(lvl11, demo11).score}`);
  const beat = 60 / lvl11.bpm;
  // 20 in-key quarter notes and one wrong note held 2 beats: duration-weighted.
  const mixed: PlayedNote[] = Array.from({ length: 20 }, (_, k) => ({ t: k * beat, d: beat, midi: 57 + [0, 3, 5, 7, 10][k % 5] }));
  mixed.push({ t: 20 * beat, d: 2 * beat, midi: 58 });
  const r11 = scoreImprov(lvl11, mixed);
  ok(Math.abs(r11.score - (100 * 20) / 22) < 0.11, `a long wrong note costs its length: ${r11.score} (expected ${(100 * 20 / 22).toFixed(1)})`);
  const shortWrong = [...mixed.slice(0, 20), { t: 20 * beat, d: 0.1 * beat, midi: 58 }];
  ok(scoreImprov(lvl11, shortWrong).score > r11.score, "a passing wrong note costs less than a held one");
  ok(scoreImprov(lvl11, mixed.slice(0, 6)).score === 50, "six notes: scaled to half (MIN_NOTES 12)");
  ok(scoreImprov(lvl11, [...mixed, { t: 999, d: 1, midi: 58 }]).score === r11.score, "notes after the end don't count");

  // Tier 12.
  const demo12 = demoSolo(lvl12);
  const r12 = scoreImprov(lvl12, demo12);
  ok(r12.score === 100 && r12.breakdown.tier === "changes" && r12.breakdown.changesHit === r12.breakdown.changes, `demo lands chord tones on every change: ${r12.score}`);
  const g12 = gridOf(lvl12);
  ok(r12.breakdown.tier === "changes" && r12.breakdown.landings === g12.bars * 2 && r12.breakdown.changes === 12, "two strong beats a bar; 12 changes in 24 bars");
  const late = demo12.map((n) => ({ ...n, t: n.t + 0.12 }));
  ok(scoreImprov(lvl12, late).score === 100, "120 ms late still lands");
  // Holding the previous chord's root over every change: a scale tone at best.
  const stale: PlayedNote[] = [];
  for (const sp of g12.spans) for (let k = 0; k < 4; k++) stale.push({ t: sp.t0 + k * g12.beat * 2 - (k === 0 ? 0.3 : 0), d: g12.beat * 2, midi: 57 });
  const rs = scoreImprov(lvl12, stale);
  ok(rs.score < 80 && rs.breakdown.tier === "changes" && rs.breakdown.changesHit < rs.breakdown.changes, `an A over every chord: ${rs.score}`);
  const outside = demo12.map((n) => ({ ...n, midi: 61 })); // C#: outside C major
  ok(scoreImprov(lvl12, outside).score === 0, "outside notes on every strong beat: 0");
  const firstQuarter = demo12.filter((n) => n.t < g12.length / 4);
  const rq = scoreImprov(lvl12, firstQuarter);
  ok(rq.breakdown.tier === "changes" && Math.abs(rq.breakdown.coveragePct - 25) < 3 && Math.abs(rq.score - 50) < 6, `a quarter of the strong beats: coverage ${rq.breakdown.tier === "changes" ? rq.breakdown.coveragePct : "?"}%, score ${rq.score}`);

  // NoteLog: notes end at their end event or the next onset, latency removed.
  const log = new NoteLog(10, 0.08);
  log.start(1, 60, 10.58);
  log.start(2, 62, 11.08);
  log.end(2, 11.58);
  log.start(3, 64, 12.08);
  const ns = log.closeAll(12.58);
  ok(ns.map((n) => `${n.t.toFixed(2)}/${n.d.toFixed(2)}`).join() === "0.50/0.50,1.00/0.50,2.00/0.50", `note log: ${ns.map((n) => `${n.t.toFixed(2)}/${n.d.toFixed(2)}`)}`);

  // End to end: the demo solo plucked (80 ms late, strings ringing) through the tracker into the log.
  {
    const sr = 48000;
    const latency = 0.08;
    const origin = 0.5;
    const solo = demoSolo(lvl12).slice(0, 48);
    const plucks = solo.map((n) => ({ freq: midiFreq(n.midi), start: origin + n.t + latency, dur: n.d, amp: 0.3, body: true }));
    const total = origin + solo[solo.length - 1].t + 2;
    const buf = renderPlucks(plucks, sr, total, 12);
    addNoise(buf, 0.002);
    const a = new FrameAnalyser(sr);
    const tr = new NoteTracker({ sampleRate: sr, windowSize: 2048, hop: 256 });
    const l2 = new NoteLog(origin, latency);
    for (let i = 0; i < buf.length; i += 512)
      for (const e of tr.push(a.push(i, buf.subarray(i, i + 512)))) {
        if (e.type === "note") l2.start(e.note.id, e.note.midi, e.note.onsetTime);
        else l2.end(e.id, e.t);
      }
    const heard = l2.closeAll(total);
    const spec12: ImprovSpec = { ...lvl12, loops: 1 };
    const sc = scoreImprov(spec12, heard);
    const sd = scoreImprov(spec12, solo);
    ok(heard.length >= solo.length - 1 && heard.length <= solo.length + 1, `tracker heard ${heard.length} of ${solo.length} solo notes`);
    ok(sc.score >= sd.score - 5, `the heard solo scores like the played one: ${sc.score} vs ${sd.score}`);
  }

  // The store: the server scores the note log; a level's spec comes from the level.
  const db = new Database(":memory:");
  db.exec(SCALE_HERO_SCHEMA);
  seedLevels(db);
  for (let id = 1; id <= 10; id++)
    db.prepare("INSERT INTO scale_progress (level_id, best_stars, best_accuracy, best_score, plays, last_played_at) VALUES (?, 1, 80, 1, 1, '2026-12-01')").run(id);
  const run = { clientId: "improv-0001", levelId: 11, spec: { tier: "changes", progression: "I", key: "C", bpm: 60, loops: 1, barsPerChord: 1 }, notes: demo11, latencyMs: 60, playedAt: "2026-12-12T18:00:00Z" };
  const v = validateImprovRun(run);
  ok(v.ok && v.run.spec.progression === lvl11.progression && v.run.spec.tier === "key", "a level run takes the level's spec, not the client's");
  const rec = recordImprovRun(db, (v as { run: Parameters<typeof recordImprovRun>[1] }).run);
  ok(rec.score === 100 && rec.stars === 3 && rec.unlocked === 36 && !rec.duplicate, `level 11 scored on the server: ${JSON.stringify({ s: rec.score, st: rec.stars, u: rec.unlocked })}`);
  ok(recordImprovRun(db, (v as { run: Parameters<typeof recordImprovRun>[1] }).run).duplicate, "a resend is a no-op");
  ok(!validateImprovRun({ ...run, levelId: 5 }).ok, "a charted level isn't an improv level");
  const jam = { ...run, clientId: "improv-0002", levelId: null, spec: jamSpec(DEFAULT_JAM), notes: demoSolo(jamSpec(DEFAULT_JAM)) };
  const vj = validateImprovRun(jam);
  ok(vj.ok && recordImprovRun(db, (vj as { run: Parameters<typeof recordImprovRun>[1] }).run).score === 100, "a jam validates and scores");
  ok(!validateImprovRun({ ...jam, spec: { ...jam.spec, progression: "I IV zz" } }).ok && !validateImprovRun({ ...jam, spec: { ...jam.spec, key: "H" } }).ok, "refuses junk numerals and keys");
  ok(!validateImprovRun({ ...jam, spec: { ...jam.spec, loops: 16, barsPerChord: 4 } }).ok, "refuses a jam over 256 bars");
  ok(!validateImprovRun({ ...jam, notes: [{ t: 1, d: -1, midi: 60 }] }).ok, "refuses a bad note");
  const recent = recentRuns(db, 5);
  ok(recent.length === 2 && recent.every((r) => r.kind === "improv") && recent.some((r) => r.levelId === 11), "improv runs are in the recent list");
  ok(activityTimes(db, "2026-12-01").length === 2, "and count for the streak");

  // Jam URLs.
  const jp = jamFromQuery({ prog: "Rock|4", bpm: "96", tier: "changes", box: "full", pos: "1", loops: "3", bpc: "2" });
  ok(jp.numerals === "i bVII bVI bVII" && jp.key === "A" && jp.tier === "changes", "a library pick brings its numerals and key");
  const back = jamFromQuery(Object.fromEntries(new URLSearchParams(jamToQuery(jp))));
  ok(JSON.stringify(back) === JSON.stringify(jp), "jam URL round trip");
  const own = jamFromQuery({ p: "I vi ii V", key: "Bb" });
  ok(own.prog === "" && own.numerals === "I vi ii V" && own.key === "Bb", "typed numerals");
  ok(JSON.stringify(jamFromQuery({ p: "Q R", key: "H", bpm: "5000", tier: "x" })) === JSON.stringify(DEFAULT_JAM), "junk falls back to the default jam");
  const bx = jamBox(DEFAULT_JAM);
  ok(bx.scale === "blues" && bx.lo === 5, `default jam box: A blues at fret ${bx.lo}`);
  ok(keySet(jamSpec(DEFAULT_JAM)).has(0) && keySet(jamSpec(DEFAULT_JAM)).has(3), "over a major blues the blues box's C and Eb count as in key");
}

// ---------------------------------------------------------------------------
section("17. Tier 13: rating a solo, and the coach's prompt and allowance");
{
  const spec = levelImprovSpec(levelById(13)!)!;
  ok(spec.tier === "solo" && chordsOf(spec).map((c) => c.name).join(" ") === "A A A A D D A A E D A E", "level 13 is a 12-bar blues in A");
  const g = gridOf(spec);
  const demo = demoSolo(spec);
  const r = scoreSolo(spec, demo);
  const b = r.breakdown as Extract<typeof r.breakdown, { tier: "solo" }>;
  ok(r.score >= 90, `the phrased demo rates highly: ${r.score} (${b.parts.map((p) => `${p.id} ${p.score}`).join(", ")})`);
  ok(b.parts.map((p) => p.id).join() === "key,fits,phrasing,range,rhythm,ending", "six parts, in order");
  const wsum = Object.values(SOLO_WEIGHTS).reduce((a, x) => a + x, 0);
  ok(Math.abs(wsum - 1) < 1e-9 && Math.abs(r.score - Math.round(10 * b.parts.reduce((a, p) => a + p.weight * p.score, 0)) / 10) <= 0.11, "the total is the weighted mean of the parts");
  ok(b.parts.every((p) => /\d/.test(p.why)), "every part says the numbers behind it");

  const part = (res: ReturnType<typeof scoreSolo>, id: string) => (res.breakdown as typeof b).parts.find((p) => p.id === id)!.score;
  // A wall of sixteenths, no rests: phrasing collapses.
  const wall: PlayedNote[] = [];
  for (let t = 0, k = 0; t < g.length; t += g.beat / 4, k++) wall.push({ t, d: g.beat / 4, midi: 57 + [0, 3, 5, 7, 10, 12][k % 6] });
  ok(part(scoreSolo(spec, wall), "phrasing") < 40, `a wall of notes: phrasing ${part(scoreSolo(spec, wall), "phrasing")}`);
  ok(phrasesOf(wall, g.beat).length === 1, "and it is one phrase");
  // One note, repeated: no range, no motion.
  const drone = demo.map((n) => ({ ...n, midi: 57 }));
  ok(part(scoreSolo(spec, drone), "range") < 10, `one note over and over: range ${part(scoreSolo(spec, drone), "range")}`);
  // Off the grid: every onset an eighth of a beat late, every other one more.
  const sloppy = demo.map((n, k) => ({ ...n, t: n.t + g.beat / 8 + (k % 2 ? 0.12 * g.beat : 0) }));
  ok(part(scoreSolo(spec, sloppy), "rhythm") < part(scoreSolo(spec, demo), "rhythm") - 20, `off the grid: rhythm ${part(scoreSolo(spec, sloppy), "rhythm")} vs ${part(scoreSolo(spec, demo), "rhythm")}`);
  // Ending: the same solo ending on an outside note scores the ending zero.
  const badEnd = [...demo.slice(0, -1), { ...demo[demo.length - 1], midi: 64 - 1 }];
  ok(part(scoreSolo(spec, badEnd), "ending") <= 40 && part(scoreSolo(spec, demo), "ending") === 100, `ending on Eb: ${part(scoreSolo(spec, badEnd), "ending")}`);
  const outside = demo.map((n) => ({ ...n, midi: 58 })); // B flat: outside A major + blues
  ok(part(scoreSolo(spec, outside), "key") === 0 && scoreSolo(spec, outside).score < 45, `all B flat: ${scoreSolo(spec, outside).score}`);
  ok(scoreSolo(spec, demo.slice(0, SOLO_MIN_NOTES / 2)).score <= 50, "half the minimum notes: at most half marks");
  ok(scoreSolo(spec, []).score === 0, "silence scores nothing");

  // The coach's prompt: notes and scores as text, capped; nothing about audio is sent.
  const prompt = coachPrompt(spec, demo, r);
  ok(prompt.includes("Chords by bar: 1 A, 2 A") && prompt.includes("Ending:") && /bar 1 beat 1: [A-G]/.test(prompt), "the prompt carries chords by bar, the parts and the notes");
  const many = Array.from({ length: 900 }, (_, k) => ({ t: (k * g.length) / 900, d: 0.05, midi: 60 }));
  const pm = coachPrompt(spec, many, scoreSolo(spec, many));
  ok(pm.split("\n").filter((l) => l.startsWith("bar ")).length === COACH_MAX_NOTES && pm.includes(`first ${COACH_MAX_NOTES} shown`), "at most 400 notes go");
  ok(/never|don't invent/i.test(COACH_SYSTEM) && COACH_SYSTEM.length < 2000, "a short system prompt");
  const db = new Database(":memory:");
  db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const day = new Date("2026-12-12T12:00:00Z");
  ok(takeCoachAllowance(db, 2, day) && takeCoachAllowance(db, 2, day) && !takeCoachAllowance(db, 2, day), "two a day means two");
  ok(takeCoachAllowance(db, 2, new Date("2026-12-13T00:30:00Z")), "a new day, a new allowance");
  ok((db.prepare("SELECT COUNT(*) n FROM kv").get() as { n: number }).n === 1, "old days are swept");
  const v = validateImprovRun({ clientId: "solo-run-01", levelId: 13, notes: demo, latencyMs: 0, playedAt: "2026-12-12T19:00:00Z" });
  ok(v.ok && v.run.spec.tier === "solo", "a level-13 run validates with the level's spec");
}

// ---------------------------------------------------------------------------
section("18. The pentatonic track: five boxes in every key, the longer ladder, Endless mode");
{
  // Boxes against the textbook: A minor pentatonic box 1 is frets 5/8, 5/7, 5/7, 5/7, 5/8, 5/8.
  const a1 = boxNotes("A", "minorPentatonic", 1).map((n) => `${n.string}:${n.fret}`).join(" ");
  ok(a1 === "6:5 6:8 5:5 5:7 4:5 4:7 3:5 3:7 2:5 2:8 1:5 1:8", `A box 1 is the textbook shape: ${a1}`);
  const a2 = boxNotes("A", "minorPentatonic", 2).map((n) => `${n.string}:${n.fret}`).join(" ");
  ok(a2 === "6:8 6:10 5:7 5:10 4:7 4:10 3:7 3:9 2:8 2:10 1:8 1:10", `A box 2 matches level 8's description: ${a2}`);
  let windows = 0;
  let mismatched = 0;
  let tiled = 0;
  for (const key of KEY_NAMES) {
    for (const scale of ["minorPentatonic", "majorPentatonic"] as const) {
      const pcs = new Set(SCALES[scale].intervals.map((i) => (keyPc(key) + i) % 12));
      for (let b = 1; b <= 5; b++) {
        const places = boxPlacements(key, scale, b);
        if (!places.length) mismatched++;
        for (const w of places) {
          windows++;
          // The window, through the ordinary shape() every level uses, IS the box.
          const up = [0, 1].find((k) => Math.min(...boxNotes(key, scale, b, k).map((n) => n.fret)) === w.lo) ?? -1;
          const want = boxNotes(key, scale, b, up).map((n) => `${n.string}:${n.fret}`).join(" ");
          const got = shape(key, scale, w.lo, w.hi).map((n) => `${n.string}:${n.fret}`).join(" ");
          if (got !== want) mismatched++;
          const notes = shape(key, scale, w.lo, w.hi);
          if (notes.length !== 12 || !notes.every((n) => pcs.has(n.midi % 12)) || w.hi - w.lo > 4) mismatched++;
        }
        // Box b's top note on each string is box b+1's bottom note on it: the boxes interlock.
        const nb = (b % 5) + 1;
        const x = boxNotes(key, scale, b);
        const k = [-1, 0, 1].find((o) => boxNotes(key, scale, nb, o)[0].midi === x[1].midi);
        if (k === undefined) mismatched++;
        const y = boxNotes(key, scale, nb, k ?? 0);
        for (const s of [6, 5, 4, 3, 2, 1]) {
          const top = x.filter((n) => n.string === s)[1].midi;
          const bottom = y.filter((n) => n.string === s)[0].midi;
          if (top !== bottom) mismatched++;
        }
      }
      // Together the five boxes reach every scale note on frets 0..12 of every string.
      const covered = new Set(BOX_ALL(key, scale));
      let missing = 0;
      for (const s of [6, 5, 4, 3, 2, 1] as const) for (let f = 1; f <= 12; f++) if (pcs.has((midiOf(s, f)) % 12) && !covered.has(`${s}:${f}`)) missing++;
      if (!missing) tiled++;
    }
  }
  ok(mismatched === 0 && windows >= 120, `every box in every key, both scales (${windows} placements): its window is exactly the two-a-string box, twelve notes, interlocking with the next`);
  ok(tiled === 24, `the five boxes tile frets 1-12 in all 24 key/scale pairs (${tiled}); an open string can belong to a box that would need fret -1`);
  ok(boxWindow("A", "minorPentatonic", 4, 13).lo === 12 && boxWindow("A", "minorPentatonic", 4).lo === 0, "a box's placement near the hand, or its lowest");
  ok(boxOf("A", "minorPentatonic", 9, 13) === 3 && boxOf("A", "minorPentatonic", 5, 9) === null && boxOf("A", "major", 5, 8) === null, "boxOf names a window that is a box, and only that");
  ok(boxesFor("C", "blues").length === boxesFor("C", "minorPentatonic").length, "blues offers the minor boxes");
  ok(shape("A", "blues", 5, 8).filter((n) => n.midi % 12 === 3).length === 2, "the A blues box 1 window adds the two flat fives in it");

  // The longer ladder.
  ok(LEVELS.length === 36 && CHAPTERS.length === 5, `36 levels in 5 sections, got ${LEVELS.length}`);
  ok(LEVELS.filter((l) => l.scale === "minorPentatonic" && !l.improv).length >= 22, "most of it is minor pentatonic");
  const fiveBoxes = LEVELS.filter((l) => l.chapter === "All five boxes");
  ok(fiveBoxes.every((l) => boxOf(l.key, l.scale, l.lo, l.hi) !== null), "every level in All five boxes is a true box");
  ok(new Set(fiveBoxes.filter((l) => l.key === "A").map((l) => boxOf(l.key, l.scale, l.lo, l.hi))).size === 4, "boxes 2 to 5 in A (box 1 is the first chapter)");
  const keyCh = LEVELS.filter((l) => l.chapter === "Box 1 in every key");
  ok(keyCh.every((l) => boxOf(l.key, l.scale, l.lo, l.hi) === 1) && new Set(keyCh.map((l) => l.key)).size === 6, "Box 1 in every key: six keys, all box 1");
  ok(LEVELS.filter((l) => l.chapter === CHAPTERS[0].title).every((l) => l.key === "A" && boxOf("A", "minorPentatonic", l.lo, l.hi) === 1), "the first chapter stays in A box 1");
  ok(levelNumber(1) === 1 && levelNumber(14) === 3 && levelNumber(13) === 36, "the ladder number is the position, not the id");
  ok(levelChart(levelById(14)!).map((n) => n.midi).join() === "45,48,50,52,55,57,55,52,50,48,45", "root to root is A2..A3 and back");
  for (const l of LEVELS.filter((l) => !l.improv && l.fromRoot)) {
    const c = levelChart(l);
    ok(c[0].midi % 12 === keyPc(l.key) && Math.max(...c.map((n) => n.midi)) === c[0].midi + 12 * (l.octaves ?? 1), `level ${l.id} runs root to root, ${l.octaves} octave(s)`);
  }

  // Endless mode.
  ok(JSON.stringify(normEndless("junk")) === JSON.stringify(DEFAULT_ENDLESS) && normEndless({ boxes: [9, 2, 2], keys: ["H"], perBeat: 2 }).boxes.join() === "2", "options are sanitised");
  ok(DEFAULT_ENDLESS.scales.join() === "minorPentatonic" && DEFAULT_ENDLESS.keys.length === 12, "default: minor pentatonic, all twelve keys");
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const opts = normEndless({ boxes: [1, 2, 3, 4, 5] });
  let prev: Round | null = null;
  let repeats = 0;
  let sameKey = 0;
  let farJumps = 0;
  const seenKeys = new Set<string>();
  const seenBoxes = new Set<number>();
  for (let i = 0; i < 600; i++) {
    const r = pickRound(opts, prev, rand);
    if (prev && r.key === prev.key && r.box === prev.box) repeats++;
    if (prev && r.key === prev.key) sameKey++;
    if (prev && boxPlacements(r.key, r.scale, r.box).length > 1 && Math.abs(r.lo - prev.lo) > 7) farJumps++;
    if (shape(r.key, r.scale, r.lo, r.hi).length !== 12) repeats += 1000;
    seenKeys.add(r.key);
    seenBoxes.add(r.box);
    prev = r;
  }
  ok(repeats === 0 && sameKey === 0, `600 rounds: never the same round twice running, never the same key (${repeats}, ${sameKey})`);
  ok(seenKeys.size === 12 && seenBoxes.size === 5, "every key and every box comes up");
  ok(farJumps === 0, "a box with two places on the neck takes the one nearer the hand");
  const one = normEndless({ keys: ["E"], boxes: [1] });
  const r1 = pickRound(one, null, rand);
  ok(pickRound(one, r1, rand).key === "E" && r1.lo === 0, "one choice is allowed to repeat");
  ok(roundChart(r1, { order: "updown", perBeat: 1 }).length === 23, "a round is the whole box up and down");
  let es = startEndless(opts);
  es = afterRound(es, r1, 95, 0, true, 2);
  es = afterRound(es, r1, 96, 1, true, 2);
  es = afterRound(es, r1, 60, 6, false, 2);
  ok(es.bpm === 64 && es.streak === 0 && es.bestStreak === 2 && es.rounds.length === 3, `clean rounds speed it up, a miss resets the streak: ${JSON.stringify({ bpm: es.bpm, s: es.streak, b: es.bestStreak })}`);
  const sum = endlessSummary(es);
  ok(sum.rounds === 3 && sum.clean === 2 && sum.avg === 84 && sum.weakest.length === 1 && sum.weakest[0].accuracy === 84, `summary ${JSON.stringify(sum)}`);
}

console.log(`\nscale-hero: ${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
