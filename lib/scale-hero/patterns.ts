// Scale shapes and the charts built from them. Pure; shared by the game, the
// level ladder and the build check.
//
// A SHAPE is every note of a scale inside a fret window, low string to high,
// each pitch once (if a pitch falls in the window on two strings, the lower
// string keeps it, the way box shapes are drawn). A CHART is a shape played
// in some order at some subdivision: `beat` counts from the first note.

import { KEY_NAMES, keyPc } from "../music/roman.ts";
import { STANDARD_TUNING, pitchClass } from "./notes.ts";

export type StringNum = 1 | 2 | 3 | 4 | 5 | 6;
export type Position = { string: StringNum; fret: number; midi: number };

export const SCALES = {
  minorPentatonic: { name: "minor pentatonic", intervals: [0, 3, 5, 7, 10] },
  majorPentatonic: { name: "major pentatonic", intervals: [0, 2, 4, 7, 9] },
  major: { name: "major", intervals: [0, 2, 4, 5, 7, 9, 11] },
  naturalMinor: { name: "natural minor", intervals: [0, 2, 3, 5, 7, 8, 10] },
  blues: { name: "blues", intervals: [0, 3, 5, 6, 7, 10] },
  mixolydian: { name: "mixolydian", intervals: [0, 2, 4, 5, 7, 9, 10] },
  dorian: { name: "dorian", intervals: [0, 2, 3, 5, 7, 9, 10] },
} as const;
export type ScaleId = keyof typeof SCALES;

export function midiAt(string: StringNum, fret: number): number {
  return STANDARD_TUNING[string] + fret;
}

/**
 * Every note of `scale` in `key` between frets `lo` and `hi` (inclusive),
 * strings 6 → 1, ascending pitch, each pitch once.
 */
export function shape(key: string, scale: ScaleId, lo: number, hi: number): Position[] {
  const root = keyPc(key);
  if (root < 0) throw new Error(`unknown key ${key}`);
  const pcs = new Set(SCALES[scale].intervals.map((i) => (root + i) % 12));
  const out: Position[] = [];
  const taken = new Set<number>();
  for (const s of [6, 5, 4, 3, 2, 1] as StringNum[]) {
    for (let f = lo; f <= hi; f++) {
      const midi = midiAt(s, f);
      if (!pcs.has(pitchClass(midi)) || taken.has(midi)) continue;
      // Ascending order across strings: a note lower than the last one kept
      // belongs to the previous string's territory.
      if (out.length && midi < out[out.length - 1].midi) continue;
      taken.add(midi);
      out.push({ string: s, fret: f, midi });
    }
  }
  return out;
}

export type Order = "up" | "down" | "updown" | "downup";
export type Sequence = "straight" | "threes" | "fours" | "thirds";

export type ChartNote = Position & { i: number; beat: number };

export type ChartSpec = {
  positions: Position[];
  /** Use only the first N positions (lowest N notes). */
  count?: number;
  order: Order;
  sequence?: Sequence;
  /** Notes per beat: 1 quarters, 2 eighths, 3 triplets, 4 sixteenths. */
  perBeat: number;
};

/** Index list for a sequence over n ascending notes. */
function sequenceIdx(n: number, seq: Sequence): number[] {
  if (seq === "straight") return [...Array(n).keys()];
  const out: number[] = [];
  if (seq === "thirds") {
    for (let i = 0; i + 2 < n; i++) out.push(i, i + 2);
    return out;
  }
  const g = seq === "threes" ? 3 : 4;
  for (let i = 0; i + g <= n; i++) for (let k = 0; k < g; k++) out.push(i + k);
  return out;
}

export function buildChart(spec: ChartSpec): ChartNote[] {
  const pos = spec.positions.slice(0, spec.count ?? spec.positions.length);
  const n = pos.length;
  const seq = spec.sequence ?? "straight";
  const up = sequenceIdx(n, seq);
  // Descending: the same sequence run from the top note down.
  const down = sequenceIdx(n, seq).map((i) => n - 1 - i);
  let idx: number[];
  switch (spec.order) {
    case "up":
      idx = up;
      break;
    case "down":
      idx = down;
      break;
    case "updown":
      // Don't play the top note twice.
      idx = [...up, ...(down[0] === up[up.length - 1] ? down.slice(1) : down)];
      break;
    case "downup":
      idx = [...down, ...(up[0] === down[down.length - 1] ? up.slice(1) : up)];
      break;
  }
  return idx.map((k, i) => ({ ...pos[k], i, beat: i / spec.perBeat }));
}

/** Beats the chart lasts, rounded up to whole bars. */
export function chartBeats(chart: ChartNote[], beatsPerBar = 4): number {
  const last = chart.length ? chart[chart.length - 1].beat : 0;
  return Math.ceil((last + 1) / beatsPerBar) * beatsPerBar;
}

export { KEY_NAMES };
