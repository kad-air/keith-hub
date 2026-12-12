// The Triad trainer's voicing engine, ported from Keith's original page
// (docs/reference/triad-trainer.html: `voicings`, `tone`, `build`, `groups`,
// `squash`). Numerals and chord names come from ./roman.ts, the progression
// list from ./progressions.ts, so the trainer and Scale Hero read one copy.
//
// Behaviour is the original's, and `npm run check:triads` holds it to that:
// it runs the ORIGINAL functions, extracted from the reference HTML, beside
// these over every progression × key × string set × position × movement and
// demands the same voicings.
//
// Pure, relative `.ts` imports only: build checks run it with plain node.

import { resolveProgression, type ChordQuality, type ResolvedChord } from "./roman.ts";

/** Standard tuning as MIDI numbers, string index 0 = low E … 5 = high e. */
export const TUNING = [40, 45, 50, 55, 59, 64];

/** Any three neighbouring strings. The original page offered DGB and GBE. */
export type StringSet = "EAD" | "ADG" | "DGB" | "GBE";
export const STRING_SETS: Record<StringSet, number[]> = {
  EAD: [0, 1, 2],
  ADG: [1, 2, 3],
  DGB: [2, 3, 4],
  GBE: [3, 4, 5],
};
export const STRING_SET_ORDER: StringSet[] = ["EAD", "ADG", "DGB", "GBE"];
/** Display names, low to high; the top E is lower-case "e" as on the neck. */
export const STRING_SET_LABEL: Record<StringSet, string> = {
  EAD: "E A D",
  ADG: "A D G",
  DGB: "D G B",
  GBE: "G B e",
};

export type Inversion = "Root" | "1st inv" | "2nd inv";

export type Voicing = {
  /** Frets on the set's three strings, low to high. */
  fr: number[];
  /** Mean fret (open strings count as 0): where on the neck the shape sits. */
  ctr: number;
  inv: Inversion;
  /** String indices (0 = low E), low to high. */
  str: number[];
};

const INTERVALS: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
};

/** Every playable close voicing of the triad on a string set, frets 0–15. */
export function voicings(root: number, q: ChordQuality, set: StringSet): Voicing[] {
  const pcs = INTERVALS[q].map((i) => (root + i) % 12);
  const str = STRING_SETS[set];
  const res: Voicing[] = [];
  const opts = str.map((s) => {
    const a: number[] = [];
    for (let f = 0; f <= 15; f++) if (pcs.includes((TUNING[s] + f) % 12)) a.push(f);
    return a;
  });
  for (const a of opts[0])
    for (const b of opts[1])
      for (const c of opts[2]) {
        const fr = [a, b, c];
        const got = new Set(fr.map((f, i) => (TUNING[str[i]] + f) % 12));
        if (got.size < 3) continue;
        const fd = fr.filter((f) => f > 0);
        const mx = Math.max(...fr);
        const mn = fd.length ? Math.min(...fd) : 0;
        if (fr.includes(0) ? mx > 4 : mx - mn > 3) continue;
        const ctr = fr.reduce((s, f) => s + f, 0) / 3;
        const bass = ((TUNING[str[0]] + a) % 12 - root + 12) % 12;
        const inv: Inversion = bass === 0 ? "Root" : bass === 3 || bass === 4 ? "1st inv" : "2nd inv";
        res.push({ fr, ctr, inv, str });
      }
  return res;
}

/** A note's role in the chord: R, 3, ♭3, 5, ♭5 or ♯5. */
export function toneLabel(root: number, q: ChordQuality, midi: number): string {
  void q;
  const d = ((midi % 12) - root + 12) % 12;
  return d === 0 ? "R" : d === 3 ? "♭3" : d === 4 ? "3" : d === 6 ? "♭5" : d === 8 ? "♯5" : "5";
}

export type Movement = "lead" | "stay";

export type TrainerChord = ResolvedChord & {
  /** All voicings, best first for this position and movement. */
  sorted: Voicing[];
};

export type TrainerInput = {
  numerals: string;
  key: string;
  set: StringSet;
  pos: number;
  mode: Movement;
  group: boolean;
  /** Per-chord voicing override: chord index → how many times it was re-tapped. */
  over: Record<number, number>;
};

/**
 * The trainer's `build`: resolve the numerals in the key (falling back to
 * I V vi IV when they don't parse), then pick a voicing for each chord.
 * "stay" picks the shape nearest the chosen position; "lead" picks the
 * smallest finger movement from the previous chord, with a pull back toward
 * the position. With grouping on, a repeated chord keeps the previous shape
 * unless it was overridden.
 */
export function buildTrainer(inp: TrainerInput): { chords: TrainerChord[]; picks: Voicing[] } {
  const resolved =
    resolveProgression(inp.numerals, inp.key) ?? resolveProgression("I V vi IV", inp.key) ?? [];
  const chords: TrainerChord[] = [];
  const picks: Voicing[] = [];
  let prev: Voicing | null = null;
  resolved.forEach((rc, i) => {
    const all = voicings(rc.root, rc.q, inp.set);
    const p = prev;
    const score = (v: Voicing) =>
      inp.mode === "stay" || !p
        ? Math.abs(v.ctr - inp.pos)
        : v.fr.reduce((s, f, j) => s + Math.abs(f - p.fr[j]), 0) + 0.6 * Math.abs(v.ctr - inp.pos);
    const sorted = [...all].sort((a, b) => score(a) - score(b) || a.ctr - b.ctr);
    const c: TrainerChord = { ...rc, sorted };
    chords.push(c);
    const before = chords[i - 1];
    const same =
      inp.group && p && i > 0 && before.off === c.off && before.q === c.q && inp.over[i] === undefined;
    const v = same && p ? p : sorted[(inp.over[i] || 0) % sorted.length];
    picks.push(v);
    prev = v;
  });
  return { chords, picks };
}

export type CardGroup = { s: number; n: number };

/** Runs of the same chord in the same shape, merged into one card (when grouping is on). */
export function groupCards(chords: TrainerChord[], picks: Voicing[], group: boolean): CardGroup[] {
  const g: CardGroup[] = [];
  chords.forEach((c, i) => {
    const l = g[g.length - 1];
    if (
      group &&
      l &&
      chords[l.s].off === c.off &&
      chords[l.s].q === c.q &&
      picks[l.s].fr.join() === picks[i].fr.join()
    )
      l.n++;
    else g.push({ s: i, n: 1 });
  });
  return g;
}

/** "I I I I IV" → "I ×4 IV" when grouping is on. */
export function squashNumerals(p: string, group: boolean): string {
  if (!group) return p;
  const o: [string, number][] = [];
  p.trim()
    .split(/\s+/)
    .forEach((x) => {
      const l = o[o.length - 1];
      if (l && l[0] === x) l[1]++;
      else o.push([x, 1]);
    });
  return o.map(([x, n]) => (n > 1 ? `${x} ×${n}` : x)).join(" ");
}
