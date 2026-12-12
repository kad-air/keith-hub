// The Ska chord trainer's music: which small shapes to chop, where they live
// inside the barre chords you already know, the rhythm patterns, and a short
// list of ska progressions.
//
// The voicings themselves come from the Triad trainer's engine (./triads.ts):
// a ska "skank" is a three-note triad on the top strings, choked short on the
// offbeat. What this file adds is the teaching link: every major or minor
// triad on D-G-B or G-B-e is the top of an E-shape or A-shape barre, or of
// the open D, C or G shape slid up the neck, and `barreHomeFor` says which.
// A few voicings mix an open string into a fretted shape and belong to no
// chord you'd already know; `buildSka` leaves those out.
// `npm run check:ska` holds that claim to the notes on every fret.
//
// Pure, relative `.ts` imports only: build checks run it with plain node.

import type { ChordQuality } from "./roman.ts";
import { resolveProgression, type ResolvedChord } from "./roman.ts";
import { TUNING, voicings, type Movement, type StringSet, type Voicing } from "./triads.ts";
import type { ProgressionItem } from "./progressions.ts";

/** Skanks live on the top strings. */
export const SKA_SETS: StringSet[] = ["GBE", "DGB"];

// ── Where a skank shape lives inside a chord you already know ──────────────

export type ShapeName = "E" | "A" | "D" | "C" | "G";

type ShapeDef = {
  shape: ShapeName;
  /** The string the shape's root sits on (0 = low E) and its fret offset. */
  rootString: number;
  rootOff: number;
  /** Fret offsets from the shape's lowest fret, low E … high e; null = not played. */
  maj: (number | null)[];
  min: (number | null)[];
};

// The open chords, read as movable shapes. Offset 0 is the fret the index
// finger barres (the nut, when the shape is played open).
export const SHAPES: ShapeDef[] = [
  { shape: "E", rootString: 0, rootOff: 0, maj: [0, 2, 2, 1, 0, 0], min: [0, 2, 2, 0, 0, 0] },
  { shape: "A", rootString: 1, rootOff: 0, maj: [null, 0, 2, 2, 2, 0], min: [null, 0, 2, 2, 1, 0] },
  { shape: "D", rootString: 2, rootOff: 0, maj: [null, null, 0, 2, 3, 2], min: [null, null, 0, 2, 3, 1] },
  { shape: "C", rootString: 1, rootOff: 3, maj: [null, 3, 2, 0, 1, 0], min: [null, 3, 1, 0, 1, null] },
  { shape: "G", rootString: 0, rootOff: 3, maj: [3, 2, 0, 0, 0, 3], min: [3, 1, 0, 0, 3, 3] },
];

export type BarreHome = {
  shape: ShapeName;
  /** The shape's lowest fret: 0 means it is the open chord. */
  fret: number;
  /** All six strings of the full chord, low E … high e; null = not played. */
  full: (number | null)[];
};

/**
 * The full chord a skank voicing is the top of: the first of E, A, D, C, G
 * (barre shapes first, since those are the ones to reach for) whose notes on
 * the voicing's strings are exactly the voicing's frets. Major and minor
 * only; null for anything else, or when no shape fits on the neck.
 */
export function barreHomeFor(root: number, q: ChordQuality, v: Voicing): BarreHome | null {
  if (q !== "maj" && q !== "min") return null;
  for (const def of SHAPES) {
    const offs = def[q];
    const s0 = v.str[0];
    const o0 = offs[s0];
    if (o0 === null) continue;
    const fret = v.fr[0] - o0;
    if (fret < 0) continue;
    const full = offs.map((o) => (o === null ? null : o + fret));
    if (full.some((f) => f !== null && f > 17)) continue;
    if (!v.str.every((s, j) => full[s] === v.fr[j])) continue;
    if ((TUNING[def.rootString] + fret + def.rootOff) % 12 !== root % 12) continue;
    return { shape: def.shape, fret, full };
  }
  return null;
}

/** One line saying which chord a skank shape is the top of. */
export function barreHomeText(name: string, h: BarreHome): string {
  if (h.fret === 0) return `Top of your open ${name} chord`;
  if (h.shape === "E" || h.shape === "A")
    return `Top of your ${name} barre chord (${h.shape} shape, fret ${h.fret})`;
  return `Your open ${h.shape} chord shape, slid up to fret ${h.fret}`;
}

// ── Picking the shapes for a progression ────────────────────────────────────

export type SkaChord = ResolvedChord & {
  /** Voicings with a home chord (all of them for dim/aug), best first. */
  sorted: Voicing[];
};

export type SkaInput = {
  numerals: string;
  key: string;
  set: StringSet;
  pos: number;
  mode: Movement;
  /** Chord index → how many times it was re-tapped (cycles the voicing). */
  over: Record<number, number>;
};

/**
 * The Triad trainer's choice rule (./triads.ts `buildTrainer`), over the
 * voicings that are the top of a chord you know. "stay" picks the shape
 * nearest the position; "lead" the smallest move from the previous chord,
 * pulled back toward the position. A repeated chord keeps its shape.
 */
export function buildSka(inp: SkaInput): { chords: SkaChord[]; picks: Voicing[] } {
  const resolved =
    resolveProgression(inp.numerals, inp.key) ?? resolveProgression("I IV", inp.key) ?? [];
  const chords: SkaChord[] = [];
  const picks: Voicing[] = [];
  let prev: Voicing | null = null;
  resolved.forEach((rc, i) => {
    const all = voicings(rc.root, rc.q, inp.set);
    const homed = all.filter((v) => barreHomeFor(rc.root, rc.q, v));
    const pool = homed.length ? homed : all;
    const p = prev;
    const score = (v: Voicing) =>
      inp.mode === "stay" || !p
        ? Math.abs(v.ctr - inp.pos)
        : v.fr.reduce((s, f, j) => s + Math.abs(f - p.fr[j]), 0) + 0.6 * Math.abs(v.ctr - inp.pos);
    const sorted = [...pool].sort((a, b) => score(a) - score(b) || a.ctr - b.ctr);
    chords.push({ ...rc, sorted });
    const before = chords[i - 1];
    const same = p && i > 0 && before.off === rc.off && before.q === rc.q && inp.over[i] === undefined;
    const v = same && p ? p : sorted[(inp.over[i] || 0) % sorted.length];
    picks.push(v);
    prev = v;
  });
  return { chords, picks };
}

// ── Rhythm ─────────────────────────────────────────────────────────────────

/** One cell of the grid: rest, a chop played as an upstroke, or as a downstroke. */
export type Stroke = "-" | "u" | "d";

export type SkankPattern = {
  id: string;
  name: string;
  /** 8 cells (1 & 2 & 3 & 4 &) or 16 (1 e & a …). */
  cells: Stroke[];
  /** How the drums under it go. */
  drums: "ska" | "onedrop";
  desc: string;
};

const cells = (s: string) => s.split("") as Stroke[];

export const SKANK_PATTERNS: SkankPattern[] = [
  {
    id: "ska",
    name: "Ska",
    cells: cells("-u-u-u-u"),
    drums: "ska",
    desc: "A chop on every \"and\". Keep the strumming hand moving in eighths: it goes down silently on the beat and catches the strings on the way up.",
  },
  {
    id: "reggae",
    name: "Reggae",
    cells: cells("--d---d-"),
    drums: "onedrop",
    desc: "Half as many chops, on beats 2 and 4, at a slower tempo. Same small shapes, more space.",
  },
  {
    id: "double",
    name: "Double",
    cells: cells("--du--du--du--du"),
    drums: "ska",
    desc: "The ska-punk double: down on the \"and\", straight back up on the \"a\". Two chops where ska has one.",
  },
];

export function findPattern(id: string): SkankPattern {
  return SKANK_PATTERNS.find((p) => p.id === id) ?? SKANK_PATTERNS[0];
}

/** Count labels for a grid of 8 or 16 cells. */
export function cellLabels(n: number): string[] {
  const per = n / 4;
  const sub = per === 2 ? ["", "&"] : ["", "e", "&", "a"];
  return Array.from({ length: n }, (_, i) => (i % per === 0 ? String(i / per + 1) : sub[i % per]));
}

// ── Progressions ───────────────────────────────────────────────────────────
// Common ska and rocksteady movements. Same shape as the shared library's
// items; ids are "ska|<index>".

export const SKA_PROGRESSIONS: (ProgressionItem & { id: string })[] = [
  { n: "Two-chord skank", p: "I IV", e: "The simplest groove there is. Start here.", k: "G" },
  { n: "Skank loop", p: "I IV V IV", e: "The classic up-and-back", k: "C" },
  { n: "Three-chord bounce", p: "I IV I V", e: "Home between every move", k: "A" },
  { n: "Rocksteady turnaround", p: "I vi IV V", e: "The doo-wop changes, slowed down and chopped", k: "D" },
  { n: "Ska-punk drive", p: "I V vi IV", e: "The pop four, fast", k: "D" },
  { n: "Minor skank", p: "i iv", e: "Two minor chords, dark and steady", k: "A" },
  { n: "Minor walk", p: "i iv v i", e: "Minor with a turnaround", k: "E" },
  { n: "Two-tone minor", p: "i bVII bVI bVII", e: "The moody minor sound", k: "E" },
  { n: "Jazz-ska", p: "ii V I I", e: "The ii–V–I the early bands borrowed from jazz", k: "F" },
].map((x, i) => ({ ...x, id: `ska|${i}` }));

export function findSkaProgression(id: string) {
  return SKA_PROGRESSIONS.find((p) => p.id === id);
}
