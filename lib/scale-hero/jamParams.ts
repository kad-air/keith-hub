// A jam: any progression from the shared library (or typed numerals), any
// key, tempo and length, either improvisation tier, and a box to show on the
// fretboard. All of it lives in the URL. Pure.

import { findProgression } from "../music/progressions.ts";
import { parseRoman, KEY_NAMES } from "../music/roman.ts";
import { chordsOf, type ImprovSpec, type ImprovTier } from "./improv.ts";
import { positionsFor, type ScaleId } from "./patterns.ts";

export type JamParams = {
  /** A library id ("Rock|4"), or "" for typed numerals. */
  prog: string;
  /** Numerals when `prog` is "" (and what the library item says otherwise). */
  numerals: string;
  key: string;
  bpm: number;
  loops: number;
  barsPerChord: number;
  tier: ImprovTier;
  /**
   * Box: the key's pentatonic, its full scale, or the blues scale (minor
   * pentatonic plus the flat five, the sound over a major blues). Its notes
   * also count as "in key".
   */
  box: "pent" | "full" | "blues";
  pos: number;
};

export const DEFAULT_JAM: JamParams = {
  prog: "Blues|0",
  numerals: "I I I I IV IV I I V IV I V",
  key: "A",
  bpm: 80,
  loops: 2,
  barsPerChord: 1,
  tier: "key",
  box: "blues",
  pos: 2,
};

const num = (v: string | undefined, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isInteger(n) && n >= lo && n <= hi ? n : d;
};

export function jamFromQuery(q: Record<string, string | string[] | undefined>): JamParams {
  const one = (k: string) => {
    const v = q[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const d = DEFAULT_JAM;
  const progId = one("prog");
  const lib = progId ? findProgression(progId) : undefined;
  const typed = one("p");
  const numerals = lib ? lib.p : typed && parseRoman(typed) ? typed : d.numerals;
  const prog = lib ? lib.id : typed && parseRoman(typed) ? "" : d.prog;
  const keyQ = one("key");
  const key = keyQ && KEY_NAMES.includes(keyQ) ? keyQ : lib ? lib.k : d.key;
  return {
    prog,
    numerals,
    key: KEY_NAMES.includes(key) ? key : d.key,
    bpm: num(one("bpm"), 40, 200, d.bpm),
    loops: num(one("loops"), 1, 8, d.loops),
    barsPerChord: num(one("bpc"), 1, 4, d.barsPerChord),
    tier: one("tier") === "changes" ? "changes" : one("tier") === "solo" ? "solo" : "key",
    box: one("box") === "full" ? "full" : one("box") === "pent" ? "pent" : one("box") === "blues" ? "blues" : d.box,
    pos: num(one("pos"), 0, 12, d.pos),
  };
}

export function jamToQuery(p: JamParams): string {
  const q = new URLSearchParams();
  if (p.prog) q.set("prog", p.prog);
  else q.set("p", p.numerals);
  q.set("key", p.key);
  q.set("bpm", String(p.bpm));
  q.set("loops", String(p.loops));
  q.set("bpc", String(p.barsPerChord));
  q.set("tier", p.tier);
  q.set("box", p.box);
  q.set("pos", String(p.pos));
  return q.toString();
}

/** Bars, capped the way the server caps a jam (256 bars). */
export function jamBars(p: JamParams): number {
  return (parseRoman(p.numerals)?.length ?? 0) * p.loops * p.barsPerChord;
}

export function jamSpec(p: JamParams): ImprovSpec {
  return {
    tier: p.tier,
    progression: p.numerals,
    key: p.key,
    bpm: p.bpm,
    loops: p.loops,
    barsPerChord: p.barsPerChord,
    scale: jamScale(p),
  };
}

/** Major or minor, by whether the progression starts on i. */
export function jamIsMinor(p: JamParams): boolean {
  const c = chordsOf({ tier: p.tier, progression: p.numerals, key: p.key, bpm: p.bpm, loops: 1, barsPerChord: 1 })[0];
  return !!c && c.q === "min" && c.off === 0;
}

export function jamScale(p: JamParams): ScaleId {
  if (p.box === "blues") return "blues";
  const minor = jamIsMinor(p);
  return p.box === "pent" ? (minor ? "minorPentatonic" : "majorPentatonic") : minor ? "naturalMinor" : "major";
}

export function jamBox(p: JamParams): { key: string; scale: ScaleId; lo: number; hi: number } {
  const scale = jamScale(p);
  const ps = positionsFor(p.key, scale);
  const at = ps[Math.min(p.pos, ps.length - 1)] ?? { lo: 5, hi: 8 };
  return { key: p.key, scale, lo: at.lo, hi: at.hi };
}
