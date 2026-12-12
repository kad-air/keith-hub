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
export type ImprovTier = "key" | "changes";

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

export type ImprovResult = {
  score: number;
  breakdown: KeyBreakdown | ChangesBreakdown;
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
  return spec.tier === "key" ? scoreKey(spec, notes) : scoreChanges(spec, notes);
}

/**
 * A demo solo that does what the tier asks: on every beat, a note of the
 * chord (strong beats) or the key (weak beats), in the guitar's middle
 * register. Used by "Watch demo" and by the build check.
 */
export function demoSolo(spec: ImprovSpec): PlayedNote[] {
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
  return t === "key" ? "Stay in key" : "Target the changes";
}
