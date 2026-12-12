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
import { NoteTracker, latencyFromPlayAlong, type NoteEvent } from "../lib/scale-hero/noteEvents.ts";
import { nearestOpenString, noteLabel, freqToMidi } from "../lib/scale-hero/notes.ts";
import { noiseFloorFrom, normalizeSettings } from "../lib/scale-hero/settings.ts";
import { ALL_PROGRESSIONS } from "../lib/music/progressions.ts";
import { parseRoman, resolveProgression } from "../lib/music/roman.ts";
import { addNoise, midiFreq, renderPlucks, rng } from "./lib/scale-hero-synth.ts";

let failures = 0;
let passes = 0;
function ok(cond: boolean, msg: string): void {
  if (cond) passes++;
  else {
    failures++;
    console.error(`  ✗ ${msg}`);
  }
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
  // Silence, hiss and a clicking metronome are never a note.
  const sr = 48000;
  const buf = new Float32Array(sr * 3);
  addNoise(buf, 0.01, 4);
  for (let k = 0; k < 6; k++) {
    const s0 = Math.round((0.3 + k * 0.5) * sr);
    for (let n = 0; n < 0.02 * sr; n++) buf[s0 + n] += 0.4 * Math.sin((2 * Math.PI * 2900 * n) / sr) * Math.exp(-n / (0.004 * sr));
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

console.log(`\nscale-hero: ${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
