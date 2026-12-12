// Pentatonic boxes and Endless mode's rules. Pure.
//
// A BOX is the standard two-notes-a-string pentatonic shape. Box N starts on
// the scale's Nth note on the low E string and takes the next two scale notes
// on every string going up (so the B string shifts up a fret on its own). For
// minor pentatonic, box 1 starts on the root; for major pentatonic, box 1
// starts on the major root (the same notes as the relative minor's box 2).
//
// A box is expressed as a fret window, because `shape()` over that window
// gives exactly the box: the build check proves it for every key, box and
// placement. That keeps boxes inside the existing pattern format (lo/hi), so
// levels, free play, speed bests and saved runs all understand them.
//
// Blues boxes are the minor pentatonic box's window played with the blues
// scale: the box plus whichever flat fives fall inside it.

import { keyPc, KEY_NAMES } from "../music/roman.ts";
import { STANDARD_TUNING } from "./notes.ts";
import {
  buildChart,
  SCALES,
  shape,
  type ChartNote,
  type Order,
  type ScaleId,
  type StringNum,
} from "./patterns.ts";

export const BOX_SCALES = [
  "minorPentatonic",
  "majorPentatonic",
  "blues",
] as const;
export type BoxScale = (typeof BOX_SCALES)[number];
export const BOX_NUMBERS = [1, 2, 3, 4, 5] as const;
/** Highest fret a box may reach (the fretboard draws to here). */
export const MAX_BOX_FRET = 17;

export function isBoxScale(s: ScaleId): s is BoxScale {
  return (BOX_SCALES as readonly string[]).includes(s);
}

/** The five-note scale a box is built from. */
function boxBase(scale: BoxScale): "minorPentatonic" | "majorPentatonic" {
  return scale === "blues" ? "minorPentatonic" : scale;
}

/**
 * The box's notes, two a string, low E up, with the low E's first note on
 * fret `f` (which must sit on the box's starting note).
 */
export function boxNotes(
  key: string,
  scale: BoxScale,
  box: number,
  octaveUp = 0,
): { string: StringNum; fret: number; midi: number }[] {
  const root = keyPc(key);
  if (root < 0) throw new Error(`unknown key ${key}`);
  const iv = SCALES[boxBase(scale)].intervals;
  const pcs = new Set(iv.map((i) => (root + i) % 12));
  const startPc = (root + iv[(box - 1) % 5]) % 12;
  const f0 = (((startPc - STANDARD_TUNING[6]) % 12) + 12) % 12;
  let m = STANDARD_TUNING[6] + f0 + 12 * octaveUp;
  const out: { string: StringNum; fret: number; midi: number }[] = [];
  for (const s of [6, 5, 4, 3, 2, 1] as StringNum[]) {
    for (let k = 0; k < 2; k++) {
      out.push({ string: s, fret: m - STANDARD_TUNING[s], midi: m });
      m++;
      while (!pcs.has(((m % 12) + 12) % 12)) m++;
    }
  }
  return out;
}

export type BoxWindow = { box: number; lo: number; hi: number };

/** Every placement of a box on the neck (frets 0..MAX_BOX_FRET), lowest first. */
export function boxPlacements(
  key: string,
  scale: BoxScale,
  box: number,
): BoxWindow[] {
  const out: BoxWindow[] = [];
  for (const up of [0, 1]) {
    const frets = boxNotes(key, scale, box, up).map((n) => n.fret);
    const lo = Math.min(...frets);
    const hi = Math.max(...frets);
    if (lo >= 0 && hi <= MAX_BOX_FRET) out.push({ box, lo, hi });
  }
  // The lowest start is fret 0..11, so that copy can dip a fret or two below
  // the nut (it's dropped) and the copy an octave up fits instead.
  return out;
}

/** The placement nearest fret `near` when given, else the lowest on the neck. */
export function boxWindow(
  key: string,
  scale: BoxScale,
  box: number,
  near?: number,
): BoxWindow {
  const all = boxPlacements(key, scale, box);
  if (!all.length) throw new Error(`box ${box} of ${key} ${scale} doesn't fit`);
  if (near !== undefined)
    return all.reduce((a, b) =>
      Math.abs(b.lo - near) < Math.abs(a.lo - near) ? b : a,
    );
  return all[0];
}

/** Every box placement for a key and scale, for free play's position list, by fret. */
export function boxesFor(key: string, scale: BoxScale): BoxWindow[] {
  return BOX_NUMBERS.flatMap((b) => boxPlacements(key, scale, b)).sort(
    (a, b) => a.lo - b.lo || a.box - b.box,
  );
}

/** Which box a window is, if it is one. */
export function boxOf(
  key: string,
  scale: ScaleId,
  lo: number,
  hi: number,
): number | null {
  if (!isBoxScale(scale)) return null;
  return (
    boxesFor(key, scale).find((w) => w.lo === lo && w.hi === hi)?.box ?? null
  );
}

// ---------------------------------------------------------------- Endless mode
//
// Round after round, each in a random key and box from the player's choices.
// A clean round (the speed ladder's rule) can nudge the tempo up; nothing ends
// it but Stop. Every round is a normal free-play run, saved as one.

export type EndlessOpts = {
  scales: BoxScale[];
  boxes: number[];
  keys: string[];
  perBeat: 1 | 2;
  order: Order;
  bpm: number;
  /** bpm added after a clean round; 0 keeps the tempo. */
  step: number;
  okMs: number;
};

export const NATURAL_KEYS = ["C", "D", "E", "F", "G", "A", "B"];

export const DEFAULT_ENDLESS: EndlessOpts = {
  scales: ["minorPentatonic"],
  boxes: [1],
  keys: [...KEY_NAMES],
  perBeat: 1,
  order: "updown",
  bpm: 60,
  step: 2,
  okMs: 180,
};

export const ENDLESS_MAX_BPM = 240;

export type Round = {
  key: string;
  scale: BoxScale;
  box: number;
  lo: number;
  hi: number;
};

/** Normalise stored options: anything missing or odd falls back to the default. */
export function normEndless(x: unknown): EndlessOpts {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const d = DEFAULT_ENDLESS;
  const arr = <T>(v: unknown, ok: (e: unknown) => e is T, dflt: T[]) => {
    const a = Array.isArray(v) ? [...new Set(v.filter(ok))] : [];
    return a.length ? a : dflt;
  };
  const scales = arr(
    o.scales,
    (e): e is BoxScale => typeof e === "string" && isBoxScale(e as ScaleId),
    d.scales,
  );
  const boxes = arr(
    o.boxes,
    (e): e is number =>
      typeof e === "number" && Number.isInteger(e) && e >= 1 && e <= 5,
    d.boxes,
  ).sort();
  const keys = arr(
    o.keys,
    (e): e is string => typeof e === "string" && KEY_NAMES.includes(e),
    d.keys,
  );
  const int = (v: unknown, lo: number, hi: number, dflt: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi
      ? v
      : dflt;
  const orders: Order[] = ["up", "down", "updown", "downup"];
  return {
    scales,
    boxes,
    keys,
    perBeat: o.perBeat === 2 ? 2 : 1,
    order: orders.includes(o.order as Order) ? (o.order as Order) : d.order,
    bpm: int(o.bpm, 30, ENDLESS_MAX_BPM, d.bpm),
    step: int(o.step, 0, 10, d.step),
    okMs: int(o.okMs, 40, 300, d.okMs),
  };
}

/**
 * The next round: a random key, scale and box from the options, never the
 * same as the last one when there is anything else to pick. Placement is the
 * box's copy nearest where the hand was (so the neck isn't crossed for
 * nothing), or its usual place on the first round.
 */
export function pickRound(
  o: EndlessOpts,
  prev: Round | null,
  rand: () => number = Math.random,
): Round {
  const combos: { key: string; scale: BoxScale; box: number }[] = [];
  for (const key of o.keys)
    for (const scale of o.scales)
      for (const box of o.boxes) combos.push({ key, scale, box });
  const fresh = combos.filter(
    (c) =>
      !prev ||
      c.key !== prev.key ||
      c.scale !== prev.scale ||
      c.box !== prev.box,
  );
  // Prefer a new key too, when the choices allow it.
  const newKey = fresh.filter((c) => !prev || c.key !== prev.key);
  const pool = newKey.length ? newKey : fresh.length ? fresh : combos;
  const c = pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
  const w = boxWindow(c.key, c.scale, c.box, prev ? prev.lo : undefined);
  return { ...c, lo: w.lo, hi: w.hi };
}

export function roundChart(
  r: Round,
  o: Pick<EndlessOpts, "order" | "perBeat">,
): ChartNote[] {
  return buildChart({
    positions: shape(r.key, r.scale, r.lo, r.hi),
    order: o.order,
    perBeat: o.perBeat,
  });
}

export function roundLabel(r: Round): string {
  return `${r.key} ${SCALES[r.scale].name}, box ${r.box}, ${r.lo === 0 ? "open position" : `frets ${r.lo}–${r.hi}`}`;
}

export type EndlessRound = Round & {
  bpm: number;
  accuracy: number;
  misses: number;
  clean: boolean;
};

export type EndlessState = {
  bpm: number;
  rounds: EndlessRound[];
  streak: number;
  bestStreak: number;
};

export function startEndless(o: EndlessOpts): EndlessState {
  return { bpm: o.bpm, rounds: [], streak: 0, bestStreak: 0 };
}

export function afterRound(
  s: EndlessState,
  r: Round,
  accuracy: number,
  misses: number,
  clean: boolean,
  step: number,
): EndlessState {
  const streak = clean ? s.streak + 1 : 0;
  return {
    bpm: clean ? Math.min(ENDLESS_MAX_BPM, s.bpm + step) : s.bpm,
    rounds: [...s.rounds, { ...r, bpm: s.bpm, accuracy, misses, clean }],
    streak,
    bestStreak: Math.max(s.bestStreak, streak),
  };
}

/** Average accuracy over the rounds played, and the weakest key+box combos. */
export function endlessSummary(s: EndlessState): {
  rounds: number;
  clean: number;
  avg: number | null;
  weakest: { label: string; accuracy: number }[];
} {
  const n = s.rounds.length;
  const avg = n
    ? Math.round(s.rounds.reduce((a, r) => a + r.accuracy, 0) / n)
    : null;
  const by = new Map<string, { sum: number; n: number }>();
  for (const r of s.rounds) {
    const k = `${r.key} ${SCALES[r.scale].name} box ${r.box}`;
    const e = by.get(k) ?? { sum: 0, n: 0 };
    e.sum += r.accuracy;
    e.n++;
    by.set(k, e);
  }
  const weakest = [...by.entries()]
    .map(([label, e]) => ({ label, accuracy: Math.round(e.sum / e.n) }))
    .filter((w) => w.accuracy < 90)
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 3);
  return {
    rounds: n,
    clean: s.rounds.filter((r) => r.clean).length,
    avg,
    weakest,
  };
}
