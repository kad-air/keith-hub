// The level ladder. Pure: definitions, the unlock rule, and the chart each
// level plays. Seeded into `scale_levels` (lib/scale-hero/store.ts) so runs
// and progress can reference a level by id; the definitions here are the
// source of truth and re-seeding is idempotent.

import { keyPc } from "../music/roman.ts";
import type { ImprovSpec, ImprovTier } from "./improv.ts";
import {
  buildChart,
  patternKey,
  shape,
  type ChartNote,
  type Order,
  type ScaleId,
  type Sequence,
} from "./patterns.ts";

export type LevelDef = {
  id: number;
  /** The ladder section it sits in (set from CHAPTERS). */
  chapter?: string;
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
  improv?: {
    tier: ImprovTier;
    progression: string;
    loops: number;
    barsPerChord: number;
  };
};

const DEFS: LevelDef[] = [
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
    blurb:
      "Improvise over a backing track. Any notes, as long as they're in A minor.",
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
    improv: {
      tier: "key",
      progression: "i bVII bVI bVII",
      loops: 4,
      barsPerChord: 1,
    },
  },
  {
    id: 12,
    title: "Target the changes",
    blurb:
      "Land on a note of the chord on beats 1 and 3, and right on every change.",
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
    improv: {
      tier: "changes",
      progression: "vi IV I V",
      loops: 3,
      barsPerChord: 2,
    },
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
    improv: {
      tier: "solo",
      progression: "I I I I IV IV I I V IV I V",
      loops: 2,
      barsPerChord: 1,
    },
  },
  // ---- Added 2026-12-12: the deeper pentatonic track. Ids continue from 14
  // so saved progress keeps pointing at the same levels; CHAPTERS sets order.
  {
    id: 14,
    title: "Root to root",
    blurb: "A to A in box 1: six notes up and back.",
    how: "Low E 5th fret (A) up to the D string 7th fret (the next A) and back down. The A's are the root: everything in the box is built around them.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    fromRoot: true,
    octaves: 1,
    order: "updown",
    perBeat: 1,
    bpm: 50,
    okMs: 230,
    exactOctave: false,
  },
  {
    id: 15,
    title: "Steady at 60",
    blurb: "The whole box at 60 bpm, a little tighter.",
    how: "Box 1 up and down again, a notch faster. Keep the index finger parked on the 5th fret.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "updown",
    perBeat: 1,
    bpm: 60,
    okMs: 200,
    exactOctave: false,
  },
  {
    id: 16,
    title: "Top down",
    blurb: "Box 1 starting from the high e string, down and back up.",
    how: "Start on the high e 8th fret and walk down to the low E 5th, then climb back. Starting at the top is how most licks start.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "downup",
    perBeat: 1,
    bpm: 80,
    okMs: 170,
    exactOctave: true,
  },
  {
    id: 17,
    title: "Eighths at 75",
    blurb: "Two notes a click, faster.",
    how: "Box 1 up and down in eighths at 75. Keep the picking strictly alternate; if it falls apart, the speed ladder on level 5 builds up to it.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "updown",
    perBeat: 2,
    bpm: 75,
    okMs: 140,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 18,
    title: "In fours",
    blurb: "1-2-3-4, 2-3-4-5… four-note groups through box 1.",
    how: "Four notes up, step back three, four more. Each group starts one note higher.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "updown",
    sequence: "fours",
    perBeat: 2,
    bpm: 60,
    okMs: 140,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 19,
    title: "Skipping",
    blurb: "Box 1 in skips: 1-3, 2-4, 3-5…",
    how: "Jump over the next note and come back for it. The skips cross strings, which is the hard part.",
    key: "A",
    scale: "minorPentatonic",
    lo: 5,
    hi: 8,
    order: "updown",
    sequence: "thirds",
    perBeat: 2,
    bpm: 55,
    okMs: 140,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 20,
    title: "Move it: G minor",
    blurb: "The same shape, two frets down. Now it's G.",
    how: "Box 1 with your index finger on the 3rd fret instead of the 5th. Same fingers, same pattern; the low E note under your index finger names the key.",
    key: "G",
    scale: "minorPentatonic",
    lo: 3,
    hi: 6,
    order: "updown",
    perBeat: 1,
    bpm: 70,
    okMs: 170,
    exactOctave: true,
  },
  {
    id: 21,
    title: "C minor",
    blurb: "Box 1 at the 8th fret.",
    how: "Index finger on the 8th fret (C on the low E). Frets 8, 10 and 11 instead of 5, 7 and 8.",
    key: "C",
    scale: "minorPentatonic",
    lo: 8,
    hi: 11,
    order: "updown",
    perBeat: 1,
    bpm: 75,
    okMs: 160,
    exactOctave: true,
  },
  {
    id: 22,
    title: "D minor",
    blurb: "Box 1 at the 10th fret, in eighths.",
    how: "Index on the 10th fret. The frets are closer together up here, so the stretch is easier.",
    key: "D",
    scale: "minorPentatonic",
    lo: 10,
    hi: 13,
    order: "updown",
    perBeat: 2,
    bpm: 65,
    okMs: 130,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 23,
    title: "F♯ minor",
    blurb: "Box 1 at the 2nd fret, a wide stretch.",
    how: "Index on the 2nd fret, pinky on the 5th. Down here the frets are wide; let your thumb drop behind the neck.",
    key: "F#",
    scale: "minorPentatonic",
    lo: 2,
    hi: 5,
    order: "updown",
    perBeat: 2,
    bpm: 65,
    okMs: 130,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 24,
    title: "B♭ minor",
    blurb: "Box 1 at the 6th fret: a key between the frets you know.",
    how: "Index on the 6th fret. Not a key you'll see often, which is the point: the shape works anywhere.",
    key: "Bb",
    scale: "minorPentatonic",
    lo: 6,
    hi: 9,
    order: "updown",
    perBeat: 2,
    bpm: 70,
    okMs: 125,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 25,
    title: "Box 3",
    blurb: "A minor pentatonic box 3, frets 9 to 13.",
    how: "Starts on the low E 10th fret (D). The B string reaches to the 13th; shift your hand up a fret for it.",
    key: "A",
    scale: "minorPentatonic",
    lo: 9,
    hi: 13,
    order: "updown",
    perBeat: 1,
    bpm: 70,
    okMs: 150,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 26,
    title: "Box 4",
    blurb: "Box 4 at the 12th fret: box 1's open-E shape, an octave up.",
    how: "Low E 12th and 15th, A 12th and 15th, D 12th and 14th, G 12th and 14th, B 13th and 15th, e 12th and 15th.",
    key: "A",
    scale: "minorPentatonic",
    lo: 12,
    hi: 15,
    order: "updown",
    perBeat: 1,
    bpm: 70,
    okMs: 150,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 27,
    title: "Box 5",
    blurb: "Box 5 sits just below box 1, frets 2 to 5.",
    how: "Low E 3rd and 5th, A 3rd and 5th, D 2nd and 5th, G 2nd and 5th, B 3rd and 5th, e 3rd and 5th. Its top notes are box 1's bottom notes.",
    key: "A",
    scale: "minorPentatonic",
    lo: 2,
    hi: 5,
    order: "updown",
    perBeat: 1,
    bpm: 70,
    okMs: 150,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 28,
    title: "Box 2 in E",
    blurb: "E minor pentatonic box 2, frets 2 to 5, in eighths.",
    how: "The box 2 shape, moved down so it starts on the low E 3rd fret (G).",
    key: "E",
    scale: "minorPentatonic",
    lo: 2,
    hi: 5,
    order: "updown",
    perBeat: 2,
    bpm: 65,
    okMs: 130,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 29,
    title: "Box 4 in C",
    blurb: "C minor pentatonic box 4, frets 3 to 6.",
    how: "The box 4 shape starting on the low E 3rd fret (G).",
    key: "C",
    scale: "minorPentatonic",
    lo: 3,
    hi: 6,
    order: "updown",
    perBeat: 2,
    bpm: 65,
    okMs: 130,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 30,
    title: "Box 3 in D",
    blurb: "D minor pentatonic box 3, frets 2 to 6.",
    how: "The box 3 shape starting on the low E 3rd fret (G), with the B string stretching to the 6th.",
    key: "D",
    scale: "minorPentatonic",
    lo: 2,
    hi: 6,
    order: "updown",
    perBeat: 2,
    bpm: 65,
    okMs: 130,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 31,
    title: "C major pentatonic",
    blurb: "The same notes as A minor box 2, now heard from C.",
    how: "Start on the low E 8th fret (C). Same frets as box 2 of A minor, but C is home now, so it sounds bright instead of bluesy.",
    key: "C",
    scale: "majorPentatonic",
    lo: 7,
    hi: 10,
    order: "updown",
    perBeat: 1,
    bpm: 75,
    okMs: 150,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 32,
    title: "G major pentatonic",
    blurb: "Country and folk's favourite shape, frets 2 to 5.",
    how: "Start on the low E 3rd fret (G). It's the E minor box 2 shape with G as home.",
    key: "G",
    scale: "majorPentatonic",
    lo: 2,
    hi: 5,
    order: "updown",
    perBeat: 2,
    bpm: 65,
    okMs: 130,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 33,
    title: "C major, two octaves",
    blurb: "The major scale moved up: C to C to C from the 8th fret.",
    how: "Start on the low E 8th fret (C). The same fingering as G major on level 6, five frets higher.",
    key: "C",
    scale: "major",
    lo: 7,
    hi: 11,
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
    id: 34,
    title: "A natural minor",
    blurb: "Box 1 filled in: the full seven-note minor scale, two octaves.",
    how: "Box 1 plus B and F, from the low E 5th fret. Mostly frets 5, 7 and 8; the G string reaches back to the 4th and the B string adds the 6th.",
    key: "A",
    scale: "naturalMinor",
    lo: 4,
    hi: 8,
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
    id: 35,
    title: "Blues in E",
    blurb: "The E blues scale in open position, in eighths.",
    how: "E minor pentatonic at the nut plus the flat five (B♭): A string 1st fret and G string 3rd.",
    key: "E",
    scale: "blues",
    lo: 0,
    hi: 3,
    order: "updown",
    perBeat: 2,
    bpm: 75,
    okMs: 120,
    exactOctave: true,
    speedLadder: true,
  },
  {
    id: 36,
    title: "Stay in key in E",
    blurb: "Improvise over Em, D, C, D using E minor pentatonic at the nut.",
    how: "Em, D, C, D, round four times. Play anything from the open box; scored on how much of the time you're on a note of E minor.",
    key: "E",
    scale: "minorPentatonic",
    lo: 0,
    hi: 3,
    order: "updown",
    perBeat: 1,
    bpm: 85,
    okMs: 150,
    exactOctave: false,
    improv: {
      tier: "key",
      progression: "i bVII bVI bVII",
      loops: 4,
      barsPerChord: 1,
    },
  },
];

/** The ladder, in order, in sections. Ids are stable; order is free to change. */
export const CHAPTERS: { title: string; blurb: string; ids: number[] }[] = [
  {
    title: "Box 1 in A",
    blurb:
      "The minor pentatonic's home shape, from five notes to eighths and sequences.",
    ids: [1, 2, 14, 3, 15, 4, 16, 5, 17, 7, 18, 19],
  },
  {
    title: "Box 1 in every key",
    blurb: "The same shape slid up and down the neck.",
    ids: [20, 21, 9, 22, 23, 24],
  },
  {
    title: "All five boxes",
    blurb: "The rest of the neck, in A and then in other keys.",
    ids: [8, 25, 26, 27, 28, 29, 30],
  },
  {
    title: "More scales",
    blurb: "Major pentatonic, the major and minor scales, and blues.",
    ids: [31, 32, 6, 33, 34, 10, 35],
  },
  {
    title: "Improvise",
    blurb: "Backing tracks: stay in key, then hit the changes, then a solo.",
    ids: [11, 36, 12, 13],
  },
];

export const LEVELS: LevelDef[] = CHAPTERS.flatMap((c) =>
  c.ids.map((id) => {
    const d = DEFS.find((l) => l.id === id);
    if (!d) throw new Error(`level ${id} is in a chapter but not defined`);
    return { ...d, chapter: c.title };
  }),
);

/** The level's place in the ladder, 1-based: what the player sees as its number. */
export function levelNumber(id: number): number {
  return LEVELS.findIndex((l) => l.id === id) + 1;
}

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

/**
 * The first level is always open; each later level opens once the one before
 * it in the ladder has a star. A level that already has a star stays open
 * (levels can be inserted between ones already played), and so does the one
 * after it.
 */
export function unlockedLevels(bestStars: Record<number, number>): Set<number> {
  const open = new Set<number>();
  LEVELS.forEach((l, i) => {
    const prev = LEVELS[i - 1];
    if (!prev || (bestStars[prev.id] ?? 0) >= 1 || (bestStars[l.id] ?? 0) >= 1)
      open.add(l.id);
  });
  return open;
}

/** The speed-ladder key for a level's pattern. */
export function levelPatternKey(l: LevelDef): string {
  return patternKey({ ...l, fromRoot: l.fromRoot });
}
