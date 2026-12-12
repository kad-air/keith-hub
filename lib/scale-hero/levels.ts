// The level ladder. Pure: definitions, the unlock rule, and the chart each
// level plays. Seeded into `scale_levels` (lib/scale-hero/store.ts) so runs
// and progress can reference a level by id; the definitions here are the
// source of truth and re-seeding is idempotent.

import { keyPc } from "../music/roman.ts";
import { buildChart, shape, type ChartNote, type Order, type ScaleId, type Sequence } from "./patterns.ts";

export type LevelDef = {
  id: number;
  title: string;
  /** One line for the ladder. */
  blurb: string;
  /** What to do, for the level page. */
  how: string;
  key: string;
  scale: ScaleId;
  /** Fret window of the shape. */
  lo: number;
  hi: number;
  count?: number;
  order: Order;
  sequence?: Sequence;
  perBeat: number;
  bpm: number;
  /** OK window, ms (Perfect and Good scale from it). */
  okMs: number;
  exactOctave: boolean;
};

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    title: "First five notes",
    blurb: "A minor pentatonic, box 1: five notes up, slowly.",
    how: "Low E string 5th and 8th frets, A string 5th and 7th, D string 5th. One note per click.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    count: 5,
    order: "up",
    perBeat: 1,
    bpm: 50,
    okMs: 250,
    exactOctave: false,
  },
  {
    id: 2,
    title: "And back down",
    blurb: "The same five notes, top to bottom.",
    how: "Start on the D string 5th fret and walk down to the low E 5th fret.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    count: 5,
    order: "down",
    perBeat: 1,
    bpm: 50,
    okMs: 230,
    exactOctave: false,
  },
  {
    id: 3,
    title: "The whole box",
    blurb: "All twelve notes of box 1, up and back down.",
    how: "Two notes on every string, 5th fret to 8th. Index finger on the 5th fret, ring on the 7th, pinky on the 8th.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "updown",
    perBeat: 1,
    bpm: 50,
    okMs: 210,
    exactOctave: false,
  },
];

export function levelById(id: number): LevelDef | undefined {
  return LEVELS.find((l) => l.id === id);
}

export function levelChart(l: LevelDef): ChartNote[] {
  return buildChart({
    positions: shape(l.key, l.scale, l.lo, l.hi),
    count: l.count,
    order: l.order,
    sequence: l.sequence,
    perBeat: l.perBeat,
  });
}

export function levelRootPc(l: LevelDef): number {
  return keyPc(l.key);
}

/** Level 1 is always open; each later level opens once the one before has a star. */
export function unlockedLevels(bestStars: Record<number, number>): Set<number> {
  const open = new Set<number>();
  for (const l of LEVELS) {
    const prev = LEVELS[LEVELS.indexOf(l) - 1];
    if (!prev || (bestStars[prev.id] ?? 0) >= 1) open.add(l.id);
    else break;
  }
  return open;
}
