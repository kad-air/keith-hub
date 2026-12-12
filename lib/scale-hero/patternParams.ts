// A pattern as URL parameters, for free play and the speed ladder. Pure.

import { keyPc, KEY_NAMES } from "../music/roman.ts";
import { boxOf } from "./boxes.ts";
import { buildChart, patternKey, patternLabel, SCALES, shape, type ChartNote, type Order, type ScaleId, type Sequence } from "./patterns.ts";

export type PatternParams = {
  key: string;
  scale: ScaleId;
  lo: number;
  hi: number;
  fromRoot: boolean;
  octaves?: number;
  order: Order;
  sequence: Sequence;
  perBeat: number;
  bpm: number;
  okMs: number;
  exactOctave: boolean;
};

export const DEFAULT_PATTERN: PatternParams = {
  key: "A",
  scale: "minorPentatonic",
  lo: 5,
  hi: 8,
  fromRoot: false,
  order: "updown",
  sequence: "straight",
  perBeat: 1,
  bpm: 70,
  okMs: 150,
  exactOctave: true,
};

const ORDERS: Order[] = ["up", "down", "updown", "downup"];
const SEQS: Sequence[] = ["straight", "threes", "fours", "thirds"];

export function toQuery(p: PatternParams): string {
  const q = new URLSearchParams({
    key: p.key,
    scale: p.scale,
    lo: String(p.lo),
    hi: String(p.hi),
    order: p.order,
    seq: p.sequence,
    per: String(p.perBeat),
    bpm: String(p.bpm),
    ok: String(p.okMs),
    oct: p.exactOctave ? "1" : "0",
  });
  if (p.fromRoot) q.set("root", String(p.octaves ?? 1));
  return q.toString();
}

/** Parse, falling back field by field to the default; never throws. */
export function fromQuery(q: Record<string, string | string[] | undefined>): PatternParams {
  const g = (k: string) => {
    const v = q[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const num = (k: string, lo: number, hi: number, d: number) => {
    const n = Number(g(k));
    return Number.isInteger(n) && n >= lo && n <= hi ? n : d;
  };
  const d = DEFAULT_PATTERN;
  const key = KEY_NAMES.includes(g("key") ?? "") ? g("key")! : d.key;
  const scale = (g("scale") ?? "") in SCALES ? (g("scale") as ScaleId) : d.scale;
  const lo = num("lo", 0, 17, d.lo);
  const hi = Math.max(lo + 2, num("hi", 2, 22, lo + (d.hi - d.lo)));
  const root = num("root", 1, 3, 0);
  return {
    key,
    scale,
    lo,
    hi: Math.min(hi, lo + 6),
    fromRoot: root > 0,
    octaves: root > 0 ? root : undefined,
    order: ORDERS.includes(g("order") as Order) ? (g("order") as Order) : d.order,
    sequence: SEQS.includes(g("seq") as Sequence) ? (g("seq") as Sequence) : d.sequence,
    perBeat: num("per", 1, 4, d.perBeat),
    bpm: num("bpm", 30, 300, d.bpm),
    okMs: num("ok", 40, 300, d.okMs),
    exactOctave: g("oct") === undefined ? d.exactOctave : g("oct") === "1",
  };
}

export function chartFor(p: PatternParams): ChartNote[] {
  return buildChart({
    positions: shape(p.key, p.scale, p.lo, p.hi),
    fromRootPc: p.fromRoot ? keyPc(p.key) : undefined,
    octaves: p.octaves,
    order: p.order,
    sequence: p.sequence,
    perBeat: p.perBeat,
  });
}

export function keyOf(p: PatternParams): string {
  return patternKey(p);
}

export function labelOf(p: PatternParams): string {
  return patternLabel({ ...p, box: boxOf(p.key, p.scale, p.lo, p.hi) });
}
