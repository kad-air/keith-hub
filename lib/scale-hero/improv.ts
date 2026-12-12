// Improvisation scoring, tiers 11 and 12. Pure, and run on BOTH sides: the
// phone scores as you play, and the server re-scores the saved note log so a
// stored score never comes from the client's own arithmetic.
//
// A played note is { t, d, midi }: onset in seconds from the progression's
// first downbeat (latency already removed), how long it sounded, and the note.
//
// Tier 11 — stay in key: the share of SOUNDING TIME spent on notes of the key,
// so a long wrong note costs more than a passing one.
// Tier 12 — target the changes: what is sounding on beats 1 and 3, and the
// first beat of every new chord counts double. A chord tone there is full
// credit, another note of the key a little, an outside note none.

import { keyPc, resolveProgression, type ResolvedChord } from "../music/roman.ts";
import { SCALES, type ScaleId } from "./patterns.ts";

export type PlayedNote = { t: number; d: number; midi: number };
export type ImprovTier = "key" | "changes" | "solo";

export type ImprovSpec = {
  tier: ImprovTier;
  /** Roman numerals, one per chord. */
  progression: string;
  key: string;
  bpm: number;
  loops: number;
  barsPerChord: number;
  beatsPerBar?: number;
  /** A scale whose notes also count as "in key" (e.g. blues adds the flat five). */
  scale?: ScaleId;
};

export type NoteClass = "chord" | "scale" | "outside";

/** Fewer notes than this and the score is scaled down: playing three right notes isn't a solo. */
export const MIN_NOTES = 12;
/** Tier 12: play on at least this share of the strong beats for full marks. */
export const MIN_COVERAGE = 0.5;
export const SCALE_TONE_CREDIT = 0.35;
/** A note longer than this is counted as this long (a forgotten ringing string). */
export const MAX_NOTE_SEC = 2;

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

export function chordsOf(spec: ImprovSpec): ResolvedChord[] {
  return resolveProgression(spec.progression, spec.key) ?? [];
}

/** The key's notes: its major or natural minor scale, plus the level's scale. */
export function keySet(spec: ImprovSpec): Set<number> {
  const tonic = keyPc(spec.key);
  const chords = chordsOf(spec);
  // Minor when the progression starts on i; "vi IV I V" is still a major key.
  const minor = chords[0]?.q === "min" && chords[0]?.off === 0;
  const out = new Set((minor ? MINOR : MAJOR).map((i) => (tonic + i) % 12));
  if (spec.scale) for (const i of SCALES[spec.scale].intervals) out.add((tonic + i) % 12);
  return out;
}

export type Grid = {
  beat: number;
  beatsPerBar: number;
  barDur: number;
  bars: number;
  /** Duration of the progression, s. */
  length: number;
  spans: { chord: ResolvedChord; t0: number; t1: number }[];
};

/** The progression's timing with t = 0 at the first downbeat. */
export function gridOf(spec: ImprovSpec): Grid {
  const beatsPerBar = spec.beatsPerBar ?? 4;
  const beat = 60 / spec.bpm;
  const barDur = beat * beatsPerBar;
  const chords = chordsOf(spec);
  const spans: Grid["spans"] = [];
  let bar = 0;
  for (let l = 0; l < spec.loops; l++)
    for (const chord of chords) {
      spans.push({ chord, t0: bar * barDur, t1: (bar + spec.barsPerChord) * barDur });
      bar += spec.barsPerChord;
    }
  return { beat, beatsPerBar, barDur, bars: bar, length: bar * barDur, spans };
}

export function chordAt(g: Grid, t: number): ResolvedChord | null {
  for (const s of g.spans) if (t >= s.t0 && t < s.t1) return s.chord;
  return null;
}

export function classify(midi: number, chord: ResolvedChord | null, inKey: Set<number>): NoteClass {
  const pc = ((midi % 12) + 12) % 12;
  if (chord?.pcs.includes(pc)) return "chord";
  return inKey.has(pc) ? "scale" : "outside";
}

/** Only notes inside the progression count, clipped to it. */
export function clip(notes: PlayedNote[], g: Grid): PlayedNote[] {
  return notes
    .filter((n) => n.t >= -0.2 && n.t < g.length)
    .map((n) => {
      const t = Math.max(0, n.t);
      return { t, midi: n.midi, d: Math.max(0, Math.min(n.d, MAX_NOTE_SEC, g.length - t)) };
    });
}

export type KeyBreakdown = {
  tier: "key";
  notes: number;
  soundingSec: number;
  inKeySec: number;
  /** Duration-weighted share in key, 0–100. */
  inKeyPct: number;
  /** The notes outside the key, worst (longest) first. */
  outside: { midi: number; sec: number }[];
};

export type Landing = {
  t: number;
  bar: number;
  beat: number;
  change: boolean;
  chord: string;
  midi: number | null;
  cls: NoteClass | "rest";
};

export type ChangesBreakdown = {
  tier: "changes";
  notes: number;
  landings: number;
  played: number;
  /** Share of strong beats with a note sounding, 0–100. */
  coveragePct: number;
  chordTones: number;
  scaleTones: number;
  outside: number;
  /** Chord tones on the first beat of a new chord / changes played. */
  changesHit: number;
  changesPlayed: number;
  changes: number;
  timeline: Landing[];
};

export type SoloPartId = "key" | "fits" | "phrasing" | "range" | "rhythm" | "ending";

export type SoloPart = { id: SoloPartId; label: string; score: number; weight: number; why: string };

export type SoloBreakdown = {
  tier: "solo";
  notes: number;
  parts: SoloPart[];
  phrases: number;
  restPct: number;
  rangeSemis: number;
  lowest: number | null;
  highest: number | null;
};

export type ImprovResult = {
  score: number;
  breakdown: KeyBreakdown | ChangesBreakdown | SoloBreakdown;
};

const r1 = (x: number) => Math.round(x * 10) / 10;

export function scoreKey(spec: ImprovSpec, raw: PlayedNote[]): ImprovResult {
  const g = gridOf(spec);
  const inKey = keySet(spec);
  const notes = clip(raw, g);
  let total = 0;
  let good = 0;
  const out = new Map<number, number>();
  for (const n of notes) {
    total += n.d;
    if (inKey.has(((n.midi % 12) + 12) % 12)) good += n.d;
    else out.set(n.midi, (out.get(n.midi) ?? 0) + n.d);
  }
  const pct = total > 0 ? (100 * good) / total : 0;
  const factor = Math.min(1, notes.length / MIN_NOTES);
  return {
    score: r1(pct * factor),
    breakdown: {
      tier: "key",
      notes: notes.length,
      soundingSec: r1(total),
      inKeySec: r1(good),
      inKeyPct: r1(pct),
      outside: [...out.entries()].map(([midi, sec]) => ({ midi, sec: r1(sec) })).sort((a, b) => b.sec - a.sec).slice(0, 6),
    },
  };
}

/** The note sounding at a strong beat `t`: struck within a beat before (still ringing) or just after. */
export function noteAt(notes: PlayedNote[], t: number, beat: number): PlayedNote | null {
  const grace = Math.min(0.15, beat / 3);
  let best: PlayedNote | null = null;
  for (const n of notes) {
    if (n.t > t + grace) continue;
    if (n.t < t - beat) continue;
    if (n.t <= t && n.t + n.d < t - 0.02) continue; // already stopped
    if (!best || n.t > best.t) best = n;
  }
  return best;
}

export function scoreChanges(spec: ImprovSpec, raw: PlayedNote[]): ImprovResult {
  const g = gridOf(spec);
  const inKey = keySet(spec);
  const notes = clip(raw, g);
  const strong = g.beatsPerBar >= 4 ? [0, Math.floor(g.beatsPerBar / 2)] : [0];
  const timeline: Landing[] = [];
  let wAll = 0;
  let wPlayed = 0;
  let credit = 0;
  let chordTones = 0;
  let scaleTones = 0;
  let outside = 0;
  let changes = 0;
  let changesPlayed = 0;
  let changesHit = 0;
  for (let bar = 0; bar < g.bars; bar++)
    for (const b of strong) {
      const t = bar * g.barDur + b * g.beat;
      const span = g.spans.find((s) => t >= s.t0 && t < s.t1)!;
      const prev = g.spans[g.spans.indexOf(span) - 1];
      const change = b === 0 && Math.abs(span.t0 - t) < 1e-6 && (!prev || prev.chord.name !== span.chord.name);
      const w = change ? 2 : 1;
      wAll += w;
      if (change) changes++;
      const n = noteAt(notes, t, g.beat);
      const cls = n ? classify(n.midi, span.chord, inKey) : "rest";
      if (n) {
        wPlayed += w;
        credit += w * (cls === "chord" ? 1 : cls === "scale" ? SCALE_TONE_CREDIT : 0);
        if (cls === "chord") chordTones++;
        else if (cls === "scale") scaleTones++;
        else outside++;
        if (change) {
          changesPlayed++;
          if (cls === "chord") changesHit++;
        }
      }
      timeline.push({ t: r1(t * 100) / 100, bar, beat: b + 1, change, chord: span.chord.name, midi: n?.midi ?? null, cls });
    }
  const coverage = wAll > 0 ? wPlayed / wAll : 0;
  const quality = wPlayed > 0 ? credit / wPlayed : 0;
  const factor = Math.min(1, coverage / MIN_COVERAGE);
  return {
    score: r1(100 * quality * factor),
    breakdown: {
      tier: "changes",
      notes: notes.length,
      landings: timeline.length,
      played: timeline.filter((l) => l.cls !== "rest").length,
      coveragePct: r1(100 * coverage),
      chordTones,
      scaleTones,
      outside,
      changesHit,
      changesPlayed,
      changes,
      timeline,
    },
  };
}

export function scoreImprov(spec: ImprovSpec, notes: PlayedNote[]): ImprovResult {
  return spec.tier === "key" ? scoreKey(spec, notes) : spec.tier === "changes" ? scoreChanges(spec, notes) : scoreSolo(spec, notes);
}

// ---------------------------------------------------------------------------
// Tier 13: rate a solo. Six parts, each 0-100 with the numbers behind it; the
// total is their weighted mean. Every threshold is here, named.

export const SOLO_WEIGHTS: Record<SoloPartId, number> = {
  key: 0.2,
  fits: 0.25,
  phrasing: 0.15,
  range: 0.15,
  rhythm: 0.15,
  ending: 0.1,
};
/** Fewer notes than this and the total is scaled down. */
export const SOLO_MIN_NOTES = 16;
/** A silence this long (or a beat, if longer) ends a phrase. */
export const PHRASE_GAP_SEC = 0.5;
/** Rests: full marks for this share of the time silent. */
export const REST_BAND: [number, number] = [0.2, 0.6];
/** Notes per phrase: full marks inside this band. */
export const PHRASE_NOTES_BAND: [number, number] = [3, 12];
/** Range: a full octave earns full marks; under a fourth, nothing. */
export const RANGE_SEMIS: [number, number] = [4, 12];

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** 1 inside [lo, hi], falling linearly to 0 at `zeroLo` and `zeroHi`. */
function band(x: number, zeroLo: number, lo: number, hi: number, zeroHi: number): number {
  if (x < lo) return clamp01((x - zeroLo) / (lo - zeroLo));
  if (x > hi) return clamp01((zeroHi - x) / (zeroHi - hi));
  return 1;
}

const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const nn = (m: number) => `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;

export function phrasesOf(notes: PlayedNote[], beat: number): PlayedNote[][] {
  const gap = Math.max(PHRASE_GAP_SEC, beat);
  const out: PlayedNote[][] = [];
  let cur: PlayedNote[] = [];
  let lastEnd = -Infinity;
  for (const n of [...notes].sort((a, b) => a.t - b.t)) {
    if (cur.length && n.t - lastEnd >= gap) {
      out.push(cur);
      cur = [];
    }
    cur.push(n);
    lastEnd = Math.max(n.t + n.d, cur.length === 1 ? n.t + n.d : lastEnd);
  }
  if (cur.length) out.push(cur);
  return out;
}

export function scoreSolo(spec: ImprovSpec, raw: PlayedNote[]): ImprovResult {
  const g = gridOf(spec);
  const inKey = keySet(spec);
  const notes = clip(raw, g).sort((a, b) => a.t - b.t);
  const n = notes.length;
  const parts: SoloPart[] = [];
  const add = (id: SoloPartId, label: string, score: number, why: string) =>
    parts.push({ id, label, score: r1(100 * clamp01(score)), weight: SOLO_WEIGHTS[id], why });

  // 1. In key, by sounding time.
  let total = 0;
  let good = 0;
  for (const x of notes) {
    total += x.d;
    if (inKey.has(((x.midi % 12) + 12) % 12)) good += x.d;
  }
  add("key", "In key", total ? good / total : 0, `${r1(total ? (100 * good) / total : 0)}% of the sounding time on notes of the key.`);

  // 2. Fits the chords: each note against the chord under it, by duration; on
  // beats 1 and 3 it counts double and a non-chord note earns less.
  const strongTol = Math.min(0.15, g.beat / 3);
  let w = 0;
  let c = 0;
  let onChord = 0;
  for (const x of notes) {
    const inBar = x.t - Math.floor(x.t / g.barDur) * g.barDur;
    const beatIdx = Math.round(inBar / g.beat);
    const strong = Math.abs(inBar - beatIdx * g.beat) <= strongTol && (beatIdx % g.beatsPerBar === 0 || beatIdx === Math.floor(g.beatsPerBar / 2));
    const cls = classify(x.midi, chordAt(g, x.t), inKey);
    const wt = Math.max(0.05, x.d) * (strong ? 2 : 1);
    const credit = cls === "chord" ? 1 : cls === "scale" ? (strong ? 0.4 : 0.85) : strong ? 0 : 0.2;
    w += wt;
    c += wt * credit;
    if (cls === "chord") onChord++;
  }
  add("fits", "Fits the chords", w ? c / w : 0, `${onChord} of ${n} notes are a note of the chord under them; on beats 1 and 3 that matters most.`);

  // 3. Phrasing: rests and phrase lengths.
  const phrases = phrasesOf(notes, g.beat);
  let soundingUnion = 0;
  let end = -Infinity;
  for (const x of notes) {
    const s0 = Math.max(x.t, end);
    const s1 = x.t + x.d;
    if (s1 > s0) soundingUnion += s1 - s0;
    end = Math.max(end, s1);
  }
  const rest = g.length > 0 ? 1 - soundingUnion / g.length : 1;
  const avgLen = phrases.length ? n / phrases.length : 0;
  const restScore = band(rest, 0, REST_BAND[0], REST_BAND[1], 0.95);
  const lenScore = band(avgLen, 1, PHRASE_NOTES_BAND[0], PHRASE_NOTES_BAND[1], 40);
  add(
    "phrasing",
    "Phrasing",
    n ? (restScore + lenScore) / 2 : 0,
    `${phrases.length} phrase${phrases.length === 1 ? "" : "s"} of ${r1(avgLen)} notes on average, silent ${Math.round(100 * rest)}% of the time (best ${REST_BAND[0] * 100}–${REST_BAND[1] * 100}%).`,
  );

  // 4. Range and motion: an octave of room, mostly steps with some leaps.
  const lo = n ? Math.min(...notes.map((x) => x.midi)) : null;
  const hi = n ? Math.max(...notes.map((x) => x.midi)) : null;
  const semis = lo === null || hi === null ? 0 : hi - lo;
  let steps = 0;
  let leaps = 0;
  let repeats = 0;
  let moves = 0;
  for (const ph of phrases)
    for (let i = 1; i < ph.length; i++) {
      const d = Math.abs(ph[i].midi - ph[i - 1].midi);
      moves++;
      if (d === 0) repeats++;
      else if (d <= 2) steps++;
      else if (d >= 5) leaps++;
    }
  const moving = moves - repeats;
  const stepShare = moving ? steps / moving : 0;
  const leapShare = moving ? leaps / moving : 0;
  const repShare = moves ? repeats / moves : 0;
  const rangeScore = clamp01((semis - RANGE_SEMIS[0]) / (RANGE_SEMIS[1] - RANGE_SEMIS[0]));
  let motion = 1;
  if (stepShare < 0.45) motion -= (0.45 - stepShare) * 1.5;
  if (leapShare < 0.05) motion -= (0.05 - leapShare) * 3;
  if (leapShare > 0.35) motion -= (leapShare - 0.35) * 1.5;
  if (repShare > 0.4) motion -= (repShare - 0.4) * 1.5;
  add(
    "range",
    "Range and motion",
    moves ? (rangeScore + clamp01(motion)) / 2 : rangeScore / 2,
    `${semis} semitones${lo !== null ? ` (${nn(lo)} to ${nn(hi!)})` : ""}; ${Math.round(100 * stepShare)}% steps, ${Math.round(100 * leapShare)}% leaps, ${Math.round(100 * repShare)}% repeated notes.`,
  );

  // 5. Rhythm: onsets on an eighth or triplet grid, and more than one note length.
  const tol = Math.max(0.05, g.beat * 0.08);
  const grid = [0, 1 / 3, 0.5, 2 / 3, 1];
  let onGrid = 0;
  for (const x of notes) {
    const ph = (x.t % g.beat) / g.beat;
    const dev = Math.min(...grid.map((q) => Math.abs(ph - q))) * g.beat;
    if (dev <= tol) onGrid++;
  }
  const bins = new Map<string, number>();
  for (const ph of phrases)
    for (let i = 1; i < ph.length; i++) {
      const r = (ph[i].t - ph[i - 1].t) / g.beat;
      const k = r <= 0.3 ? "16th" : r <= 0.42 ? "triplet" : r <= 0.6 ? "8th" : r <= 1.2 ? "quarter" : "longer";
      bins.set(k, (bins.get(k) ?? 0) + 1);
    }
  const iois = [...bins.values()].reduce((a, b) => a + b, 0);
  const used = [...bins.entries()].filter(([, v]) => iois && v / iois >= 0.1).map(([k]) => k);
  const gridShare = n ? onGrid / n : 0;
  const variety = Math.min(1, used.length / 3);
  add(
    "rhythm",
    "Rhythm",
    0.6 * clamp01(gridShare / 0.8) + 0.4 * variety,
    `${Math.round(100 * gridShare)}% of notes on an eighth or triplet; note lengths used: ${used.length ? used.join(", ") : "none"}.`,
  );

  // 6. Ending: the last note against the last chord, and whether it was let ring.
  const last = notes[n - 1];
  if (last) {
    const chord = chordAt(g, last.t) ?? g.spans[g.spans.length - 1]?.chord ?? null;
    const pc = ((last.midi % 12) + 12) % 12;
    const cls = classify(last.midi, chord, inKey);
    const home = pc === keyPc(spec.key);
    const tone = home || (chord && pc === chord.root) ? 1 : cls === "chord" ? 0.8 : cls === "scale" ? 0.4 : 0;
    const held = last.d >= g.beat;
    add(
      "ending",
      "Ending",
      tone * (held ? 1 : 0.8),
      `Ended on ${nn(last.midi)}${chord ? ` over ${chord.name}: ${pc === chord.root ? "its root" : home ? "the key's home note" : cls === "chord" ? "a chord tone" : cls === "scale" ? "a note of the key, not the chord" : "outside the key"}` : ""}, ${held ? "let ring" : "cut short"} (${r1(last.d)} s).`,
    );
  } else add("ending", "Ending", 0, "No notes.");

  const wsum = parts.reduce((a, p) => a + p.weight, 0);
  const mean = parts.reduce((a, p) => a + p.weight * p.score, 0) / wsum;
  return {
    score: r1(mean * Math.min(1, n / SOLO_MIN_NOTES)),
    breakdown: {
      tier: "solo",
      notes: n,
      parts,
      phrases: phrases.length,
      restPct: Math.round(100 * rest),
      rangeSemis: semis,
      lowest: lo,
      highest: hi,
    },
  };
}

/**
 * A demo solo that does what the tier asks: on every beat, a note of the
 * chord (strong beats) or the key (weak beats), in the guitar's middle
 * register. Used by "Watch demo" and by the build check.
 */
export function demoSolo(spec: ImprovSpec): PlayedNote[] {
  if (spec.tier === "solo") return demoPhrased(spec);
  const g = gridOf(spec);
  const inKey = [...keySet(spec)].sort((a, b) => a - b);
  const out: PlayedNote[] = [];
  let last = 64;
  let dir = 1;
  for (let bar = 0; bar < g.bars; bar++)
    for (let b = 0; b < g.beatsPerBar; b++) {
      const t = bar * g.barDur + b * g.beat;
      const chord = chordAt(g, t)!;
      const pool = b % 2 === 0 ? chord.pcs : inKey;
      // The nearest pool note in the direction of travel; turn round at the
      // ends of the range, so the line climbs and falls like a scale run.
      const pickIn = (d: number) => {
        let best = -1;
        for (let m = 57; m <= 76; m++)
          if (pool.includes(m % 12) && (m - last) * d > 0 && (best < 0 || Math.abs(m - last) < Math.abs(best - last))) best = m;
        return best;
      };
      let m = pickIn(dir);
      if (m < 0) {
        dir = -dir;
        m = pickIn(dir);
      }
      last = m;
      out.push({ t, d: g.beat * 0.9, midi: m });
    }
  return out;
}

/**
 * The tier-13 demo: two-bar phrases (a bar of eighths, then quarters into a
 * held note and a rest), chord tones on the beat, notes of the key between,
 * and a last note on the final chord's root, held.
 */
function demoPhrased(spec: ImprovSpec): PlayedNote[] {
  const g = gridOf(spec);
  const inKey = [...keySet(spec)];
  const out: PlayedNote[] = [];
  let last = 64;
  let dir = 1;
  const step = (pool: number[]) => {
    const pick = (d: number) => {
      let best = -1;
      for (let m = 57; m <= 79; m++)
        if (pool.includes(m % 12) && (m - last) * d > 0 && (best < 0 || Math.abs(m - last) < Math.abs(best - last))) best = m;
      return best;
    };
    let m = pick(dir);
    if (m < 0) {
      dir = -dir;
      m = pick(dir);
    }
    last = m;
    return m;
  };
  for (let bar = 0; bar < g.bars; bar++) {
    const t0 = bar * g.barDur;
    const chord = chordAt(g, t0)!;
    const lastBar = bar === g.bars - 1;
    if (lastBar) {
      // Home: the root of the last chord, nearest, held.
      let m = 57;
      for (let k = 57; k <= 79; k++) if (k % 12 === chord.root && Math.abs(k - last) < Math.abs(m - last)) m = k;
      out.push({ t: t0, d: g.barDur * 0.9, midi: m });
    } else if (bar % 2 === 0) {
      if (bar % 4 === 2) dir = -dir;
      for (let k = 0; k < g.beatsPerBar * 2; k++)
        out.push({ t: t0 + (k * g.beat) / 2, d: g.beat * 0.45, midi: step(k % 2 === 0 ? chord.pcs : inKey) });
    } else {
      out.push({ t: t0, d: g.beat * 0.9, midi: step(chord.pcs) });
      out.push({ t: t0 + g.beat, d: g.beat * 0.9, midi: step(inKey) });
      // A leap to finish the phrase, held.
      dir = -dir;
      step(inKey);
      out.push({ t: t0 + 2 * g.beat, d: g.beat * 0.95, midi: step(chord.pcs) });
    }
  }
  return out;
}

/**
 * Turns the tracker's events into played notes, incrementally. A note lasts
 * until the tracker says it ended or the next note starts. Times are moved to
 * the progression's clock: onset − latency − first downbeat.
 */
export class NoteLog {
  notes: PlayedNote[] = [];
  private open = new Map<number, PlayedNote>();
  private origin: number;
  private latency: number;

  constructor(origin: number, latencySec: number) {
    this.origin = origin;
    this.latency = latencySec;
  }

  /** A note began (AudioContext onset time). Returns the played note, or null if dropped. */
  start(id: number, midi: number, onsetTime: number): PlayedNote {
    const t = onsetTime - this.latency - this.origin;
    for (const [oid, n] of this.open) {
      n.d = Math.max(0, t - n.t);
      this.open.delete(oid);
    }
    const n: PlayedNote = { t, d: 0, midi };
    this.notes.push(n);
    this.open.set(id, n);
    return n;
  }

  end(id: number, time: number): void {
    const n = this.open.get(id);
    if (!n) return;
    n.d = Math.max(0, time - this.latency - this.origin - n.t);
    this.open.delete(id);
  }

  /** Close anything still sounding at `time` (AudioContext seconds). */
  closeAll(time: number): PlayedNote[] {
    for (const id of [...this.open.keys()]) this.end(id, time);
    return this.notes;
  }

  /** Durations as of `time`, for live display (open notes run to now). */
  snapshot(time: number): PlayedNote[] {
    const now = time - this.latency - this.origin;
    return this.notes.map((n) => ([...this.open.values()].includes(n) ? { ...n, d: Math.max(0, now - n.t) } : n));
  }
}

/** The spec a level or a jam plays. */
export function describeTier(t: ImprovTier): string {
  return t === "key" ? "Stay in key" : t === "changes" ? "Target the changes" : "Rate my solo";
}
