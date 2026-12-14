// Scoring a run: chart notes on the clock against the notes the tracker
// heard. Pure; the game, the demo and the build check all drive this.
//
// Every chart note has an absolute time (AudioContext seconds). A heard note
// (its onset with the calibrated latency already taken off) hits the nearest
// un-judged chart note of the right pitch within the OK window; how close it
// landed gives the grade. A chart note whose window passes un-hit is a miss.
// A heard note that hits nothing is an EXTRA: counted and shown, small score
// cost, no combo break (fumbles happen; the miss that follows breaks it).
//
// Forgiving on purpose (Keith, playing through a driven amp, found extras
// "pretty unforgiving"). What the mic hears besides the notes played:
// - an overtone read as the note: an octave up (+12) or an octave and a fifth
//   (+19, the 3rd harmonic). In exact-octave levels these still HIT the note;
//   an octave DOWN can't come from an overtone, so it stays wrong.
// - the last notes still ringing, re-read as their string decays or bends
//   (same pitch or an overtone of a note hit in the last RING_SEC): ignored.
// - a second onset right on top of a hit (pick noise, a double trigger):
//   ignored within DOUBLE_SEC.
// - a vague pitch (clarity under MIN_EXTRA_CONFIDENCE) that matches nothing:
//   noise, ignored.
// What is left is a note the player really played that the chart didn't ask
// for: counted as an extra.

import { pitchClass } from "./notes.ts";
import type { ChartNote } from "./patterns.ts";

export type Grade = "perfect" | "good" | "ok" | "miss";
export type Windows = { perfect: number; good: number; ok: number };

/** Windows (seconds) for an OK window of `okMs`: Perfect ~30%, Good 60%. */
export function windowsFor(okMs: number): Windows {
  const ok = okMs / 1000;
  return { perfect: Math.max(0.025, ok * 0.3), good: Math.max(0.04, ok * 0.6), ok };
}

export const GRADE_WEIGHT: Record<Grade, number> = { perfect: 1, good: 0.75, ok: 0.5, miss: 0 };
const GRADE_POINTS: Record<Grade, number> = { perfect: 100, good: 70, ok: 40, miss: 0 };
export const EXTRA_COST = 5;
/** A note's own pitch or overtones within this long after it was hit are ringing, not extras. */
export const RING_SEC = 0.7;
/** Any onset this close after a hit is the same pluck. */
export const DOUBLE_SEC = 0.09;
/** An unmatched note with less clarity than this is noise, not an extra. */
export const MIN_EXTRA_CONFIDENCE = 0.8;
/** Semitones above a note that an overtone can be read as. */
const OVERTONES = [12, 19, 24];
/** Combo needed for each multiplier step; the multiplier tops out at 4×. */
export const COMBO_STEP = 8;
export const MAX_MULT = 4;

export type TimedNote = ChartNote & { time: number };
export type NoteResult = { grade: Grade; dt: number | null; heardMidi: number | null };

export type JudgeEvent =
  | { kind: "hit"; index: number; grade: Exclude<Grade, "miss">; dt: number }
  | { kind: "miss"; index: number }
  | { kind: "extra"; midi: number; t: number };

export type RunResults = {
  notes: number;
  counts: Record<Grade, number>;
  extras: number;
  /** 0..100, grade-weighted. */
  accuracy: number;
  stars: 0 | 1 | 2 | 3;
  score: number;
  maxCombo: number;
  /** Mean signed offset of hits, ms (negative = early); null with < 3 hits. */
  meanOffsetMs: number | null;
  tendency: "early" | "late" | "on time" | null;
  /** Worst spots on the neck: misses and OKs per position, worst first. */
  trouble: { string: number; fret: number; midi: number; misses: number; oks: number }[];
};

/** Accuracy needed for each star. */
export const STAR_THRESHOLDS = [70, 85, 95] as const;

export function starsFor(accuracy: number): 0 | 1 | 2 | 3 {
  return accuracy >= STAR_THRESHOLDS[2] ? 3 : accuracy >= STAR_THRESHOLDS[1] ? 2 : accuracy >= STAR_THRESHOLDS[0] ? 1 : 0;
}

export class Judge {
  readonly notes: TimedNote[];
  readonly results: (NoteResult | null)[];
  readonly windows: Windows;
  /** Pitch class only (early levels) or the exact octave. */
  readonly exactOctave: boolean;
  combo = 0;
  maxCombo = 0;
  score = 0;
  extras = 0;
  private cursor = 0; // every note before this is judged

  constructor(notes: TimedNote[], opts: { windows: Windows; exactOctave: boolean }) {
    this.notes = notes;
    this.results = notes.map(() => null);
    this.windows = opts.windows;
    this.exactOctave = opts.exactOctave;
  }

  get multiplier(): number {
    return Math.min(MAX_MULT, 1 + Math.floor(this.combo / COMBO_STEP));
  }

  get done(): boolean {
    return this.cursor >= this.notes.length;
  }

  private matches(note: TimedNote, midi: number): boolean {
    return this.exactOctave ? note.midi === midi : pitchClass(note.midi) === pitchClass(midi);
  }

  /** The note itself or one of its overtones. */
  private sounds(noteMidi: number, midi: number): boolean {
    const up = midi - noteMidi;
    return up === 0 || OVERTONES.includes(up) || (!this.exactOctave && pitchClass(noteMidi) === pitchClass(midi));
  }

  /** Hits so far, newest last: chart index and the time it was heard. */
  private hits: { index: number; t: number }[] = [];

  private find(midi: number, t: number, test: (n: TimedNote) => boolean): { index: number; d: number } {
    const w = this.windows;
    let best = -1;
    let bestD = Infinity;
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.time - t > w.ok) break; // sorted by time: everything after is further
      if (this.results[i] || !test(n)) continue;
      const d = Math.abs(t - n.time);
      if (d <= w.ok && d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return { index: best, d: bestD };
  }

  /** Is this the sound of something already played, not a new note? */
  private isEcho(midi: number, t: number, confidence: number): boolean {
    if (confidence < MIN_EXTRA_CONFIDENCE) return true;
    for (let k = this.hits.length - 1; k >= 0; k--) {
      const h = this.hits[k];
      const dt = t - h.t;
      if (dt > RING_SEC) break;
      if (dt < -DOUBLE_SEC) continue;
      if (Math.abs(dt) <= DOUBLE_SEC) return true;
      if (this.sounds(this.notes[h.index].midi, midi)) return true;
    }
    return false;
  }

  /**
   * A heard note at time `t` (latency-corrected), with the tracker's clarity
   * (0..1; omit for a sure note). Null when it is ignored as ringing or noise.
   */
  hear(midi: number, t: number, confidence = 1): JudgeEvent | null {
    const w = this.windows;
    let { index: best, d: bestD } = this.find(midi, t, (n) => this.matches(n, midi));
    // An overtone read in place of the note still plays it.
    if (best < 0) ({ index: best, d: bestD } = this.find(midi, t, (n) => midi > n.midi && this.sounds(n.midi, midi)));
    if (best < 0) {
      if (this.isEcho(midi, t, confidence)) return null;
      this.extras++;
      this.score = Math.max(0, this.score - EXTRA_COST);
      return { kind: "extra", midi, t };
    }
    const dt = t - this.notes[best].time;
    const grade: Exclude<Grade, "miss"> = bestD <= w.perfect ? "perfect" : bestD <= w.good ? "good" : "ok";
    this.results[best] = { grade, dt, heardMidi: midi };
    this.hits.push({ index: best, t });
    if (this.hits.length > 16) this.hits.shift();
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.score += GRADE_POINTS[grade] * this.multiplier;
    this.advanceCursor();
    return { kind: "hit", index: best, grade, dt };
  }

  /** Close the windows that have passed by `now`; returns the misses. */
  tick(now: number): JudgeEvent[] {
    const out: JudgeEvent[] = [];
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.time + this.windows.ok >= now) break;
      if (!this.results[i]) {
        this.results[i] = { grade: "miss", dt: null, heardMidi: null };
        this.combo = 0;
        out.push({ kind: "miss", index: i });
      }
    }
    this.advanceCursor();
    return out;
  }

  private advanceCursor(): void {
    while (this.cursor < this.notes.length && this.results[this.cursor]) this.cursor++;
  }

  summary(): RunResults {
    const counts: Record<Grade, number> = { perfect: 0, good: 0, ok: 0, miss: 0 };
    const offs: number[] = [];
    const spots = new Map<string, RunResults["trouble"][number]>();
    this.notes.forEach((n, i) => {
      const r = this.results[i] ?? { grade: "miss" as Grade, dt: null, heardMidi: null };
      counts[r.grade]++;
      if (r.dt !== null) offs.push(r.dt * 1000);
      if (r.grade === "miss" || r.grade === "ok") {
        const k = `${n.string}:${n.fret}`;
        const s = spots.get(k) ?? { string: n.string, fret: n.fret, midi: n.midi, misses: 0, oks: 0 };
        if (r.grade === "miss") s.misses++;
        else s.oks++;
        spots.set(k, s);
      }
    });
    const total = this.notes.length || 1;
    const accuracy =
      Math.round(
        (1000 * this.notes.reduce((a, _, i) => a + GRADE_WEIGHT[this.results[i]?.grade ?? "miss"], 0)) / total,
      ) / 10;
    const mean = offs.length >= 3 ? offs.reduce((a, b) => a + b, 0) / offs.length : null;
    return {
      notes: this.notes.length,
      counts,
      extras: this.extras,
      accuracy,
      stars: starsFor(accuracy),
      score: this.score,
      maxCombo: this.maxCombo,
      meanOffsetMs: mean === null ? null : Math.round(mean),
      tendency: mean === null ? null : mean < -12 ? "early" : mean > 12 ? "late" : "on time",
      trouble: [...spots.values()]
        .sort((a, b) => b.misses * 2 + b.oks - (a.misses * 2 + a.oks))
        .slice(0, 3),
    };
  }
}
