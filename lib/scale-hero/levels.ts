// The level ladder. Pure: definitions, the unlock rule, and the chart each
// level plays. Seeded into `scale_levels` (lib/scale-hero/store.ts) so runs
// and progress can reference a level by id; the definitions here are the
// source of truth and re-seeding is idempotent.

import { keyPc } from "../music/roman.ts";
import type { ImprovSpec, ImprovTier } from "./improv.ts";
import { buildChart, patternKey, shape, type ChartNote, type Order, type ScaleId, type Sequence } from "./patterns.ts";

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
  /** Start on the lowest root, for `octaves` octaves. */
  fromRoot?: boolean;
  octaves?: number;
  count?: number;
  order: Order;
  sequence?: Sequence;
  perBeat: number;
  bpm: number;
  /** OK window, ms (Perfect and Good scale from it). */
  okMs: number;
  exactOctave: boolean;
  /** Offers the speed ladder on this pattern once the level has a star. */
  speedLadder?: boolean;
  /**
   * An improvisation level: no chart. The shape above is the box to improvise
   * in; `bpm` is the backing's tempo; `okMs`/`order`/`perBeat` are unused.
   */
  improv?: { tier: ImprovTier; progression: string; loops: number; barsPerChord: number };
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
  {
    id: 4,
    title: "Find the pulse",
    blurb: "The whole box at 70 bpm, and now the octave counts.",
    how: "Same box, faster. From here the exact note counts: an A on the wrong string an octave off is a miss.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "updown",
    perBeat: 1,
    bpm: 70,
    okMs: 180,
    exactOctave: true,
  },
  {
    id: 5,
    title: "Eighth notes",
    blurb: "Two notes a click. Opens the speed ladder.",
    how: "Box 1 up and down, two notes to every click. Alternate pick: down on the click, up between.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "updown",
    perBeat: 2,
    bpm: 60,
    okMs: 150,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 6,
    title: "G major, two octaves",
    blurb: "Your first seven-note scale, from G to G to G.",
    how: "Start on the low E string 3rd fret (G). Three notes on most strings; the 2nd and 5th frets are the stretch.",
    key: "G",
    scale: "major",
    lo: 2,
    hi: 5,
    fromRoot: true,
    octaves: 2,
    order: "updown",
    perBeat: 1,
    bpm: 70,
    okMs: 150,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 7,
    title: "In threes",
    blurb: "Box 1 as a sequence: 1-2-3, 2-3-4, 3-4-5…",
    how: "Three notes, step back two, three more. It sounds like a lick and trains your fingers out of autopilot.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "updown",
    sequence: "threes",
    perBeat: 2,
    bpm: 60,
    okMs: 140,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 8,
    title: "Box 2",
    blurb: "The next shape up the neck, frets 7 to 10.",
    how: "A minor pentatonic box 2 joins box 1 at the top. Low E 8th and 10th, A 7th and 10th, D 7th and 10th, G 7th and 9th, B 8th and 10th, e 8th and 10th.",
    key: "A",
    scale: "minorPentatonic",
    lo: 7,
    hi: 10,
    order: "updown",
    perBeat: 2,
    bpm: 60,
    okMs: 130,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 9,
    title: "A new key: E minor",
    blurb: "E minor pentatonic in open position.",
    how: "The same shape as box 1, moved to the nut: open strings and the 2nd and 3rd frets.",
    key: "E",
    scale: "minorPentatonic",
    lo: 0,
    hi: 3,
    order: "updown",
    perBeat: 2,
    bpm: 70,
    okMs: 120,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 10,
    title: "The blue note",
    blurb: "A blues scale: box 1 plus the flat five.",
    how: "Box 1 with one extra note: the 6th fret on the A string and the 8th on the G string (E♭).",
    key: "A",
    scale: "blues",
    lo: 5,
    hi: 8,
    order: "updown",
    perBeat: 2,
    bpm: 70,
    okMs: 110,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 11,
    title: "Stay in key",
    blurb: "Improvise over a backing track. Any notes, as long as they're in A minor.",
    how: "Am, G, F, G, round four times. Play whatever you like from box 1; scored on how much of the time you're on a note of the key (a long wrong note costs more than a passing one).",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "updown",
    perBeat: 1,
    bpm: 80,
    okMs: 150,
    exactOctave: false,
    improv: { tier: "key", progression: "i bVII bVI bVII", loops: 4, barsPerChord: 1 },
  },
  {
    id: 12,
    title: "Target the changes",
    blurb: "Land on a note of the chord on beats 1 and 3, and right on every change.",
    how: "Am, F, C, G, two bars each. The fretboard lights the chord's notes as it comes round; be on one when the chord changes. Other notes of the key earn a little, outside notes nothing.",
    key: "C",
    scale: "major",
    lo: 5,
    hi: 8,
    order: "updown",
    perBeat: 1,
    bpm: 70,
    okMs: 150,
    exactOctave: false,
    improv: { tier: "changes", progression: "vi IV I V", loops: 3, barsPerChord: 2 },
  },
  {
    id: 13,
    title: "Take a solo",
    blurb: "Twelve-bar blues in A, twice round. Rated like a solo.",
    how: "A, D and E over the blues form. Play phrases, leave space, move around, land on the chords, and end somewhere that sounds like an ending. Scored on six things, each with the numbers behind it.",
    key: "A",
    scale: "blues",
    lo: 5,
    hi: 8,
    order: "updown",
    perBeat: 1,
    bpm: 90,
    okMs: 150,
    exactOctave: false,
    improv: { tier: "solo", progression: "I I I I IV IV I I V IV I V", loops: 2, barsPerChord: 1 },
  },
];

/** The improvisation spec of an improv level. */
export function levelImprovSpec(l: LevelDef): ImprovSpec | null {
  if (!l.improv) return null;
  return {
    tier: l.improv.tier,
    progression: l.improv.progression,
    key: l.key,
    bpm: l.bpm,
    loops: l.improv.loops,
    barsPerChord: l.improv.barsPerChord,
    scale: l.scale,
  };
}

export function levelById(id: number): LevelDef | undefined {
  return LEVELS.find((l) => l.id === id);
}

export function levelChart(l: LevelDef): ChartNote[] {
  return buildChart({
    positions: shape(l.key, l.scale, l.lo, l.hi),
    fromRootPc: l.fromRoot ? keyPc(l.key) : undefined,
    octaves: l.octaves,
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

/** The speed-ladder key for a level's pattern. */
export function levelPatternKey(l: LevelDef): string {
  return patternKey({ ...l, fromRoot: l.fromRoot });
}
