/**
 * Pure client-safe view calculations for /money/*.
 * MUST import only `./types.ts` (zero node:*, DB, or fs imports).
 */
import type {
  LiveMonarchOverlay,
  MoneyHealthState,
  MoneyReadModel,
  MoneyStockBlock,
  MoneyStockRun,
} from "./types.ts";

export const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DAY_MS = 86_400_000;
const STATES: ReadonlySet<string> = new Set(["ok", "min", "under", "short"]);
const EARNED: ReadonlySet<string> = new Set(["pay", "bonus", "stock", "other"]);
export const INCOME_KINDS: ReadonlySet<string> = new Set(["pay", "bonus", "stock", "other", "borrow"]);

export const num = (n: number): string => Math.round(n).toLocaleString("en-US");
export const signed = (n: number): string => (n < 0 ? "−" : "+") + num(Math.abs(n));
export const cap1 = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const ord = (n: number): string =>
  n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
export const kfmt = (v: number): string =>
  Math.abs(v) >= 1e6
    ? (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M"
    : Math.abs(v) >= 1000
      ? (Math.round(v / 100) / 10).toString().replace(/\.0$/, "") + "k"
      : String(Math.round(v));
export const KK = (v: number): string => kfmt(v).replace("k", "K");
export const usd = (v: number): string =>
  "$" + (Math.round(v * 100) / 100).toFixed(Math.abs(v - Math.round(v)) < 0.005 ? 0 : 2);
export const listWords = (a: string[]): string =>
  a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
export const mo1 = (v: number | null | undefined): string => (v == null ? "—" : `${v.toFixed(1)} months`);

export function niceStep(max: number, n: number): number {
  const safeMax = max > 0 ? max : 1;
  const raw = safeMax / Math.max(1, n);
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p;
}

export function shortEventLabel(s: string): string {
  return s
    .replace(/ \(paid in stock, after tax\)$/, "")
    .replace(/^G\d+ vest.*/, "Vest")
    .replace(/^Extra to /, "to ")
    .replace(/^Left on (.*): only the minimum paid this month$/, "left on $1")
    .replace(/^Put on a card to hold the cushion$/, "on a card")
    .replace(/ payment$/, "")
    .replace(/^Tax true-up.*/, "Tax true-up")
    .replace(/^Internal Revenue Service$/, "IRS");
}

export function eventTone(kind: string, amount: number): "in" | "dbt" | "" {
  if (EARNED.has(kind) && amount > 0) return "in";
  if (kind === "extra" || kind === "borrow") return "dbt";
  return "";
}

export const ym = (s: string): { y: number; m: number } => ({
  y: Number(s.slice(0, 4)),
  m: Number(s.slice(5, 7)),
});

export function parseDay(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function isoDay(t: Date): string {
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

export function dayNum(t: Date): number {
  return Math.round(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / DAY_MS);
}

export function monthEnd(key: string): Date {
  const { y, m } = ym(key);
  return new Date(y, m, 0);
}

export function addMonths(key: string, n: number): string {
  const { y, m } = ym(key);
  const k = y * 12 + m - 1 + n;
  return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`;
}

export function dayShort(s: string): string {
  const d = parseDay(s);
  return `${MON[d.getMonth()]} ${d.getDate()}`;
}

export function dayLong(t: Date): string {
  return `${MON[t.getMonth()]} ${t.getDate()}, ${t.getFullYear()}`;
}

export function monthShort(s: string | null | undefined, horizon = "2034-12"): string {
  if (!s) return "after " + horizon.slice(0, 4);
  const { y, m } = ym(s);
  return `${MON[m - 1]} ${y}`;
}

export function monthLong(s: string | null | undefined, horizon = "2034-12"): string {
  if (!s) return "after " + horizon.slice(0, 4);
  const { y, m } = ym(s);
  return `${LONG[m - 1]} ${y}`;
}

export function monthsUntil(asOf: Date, key: string): number {
  const { y, m } = ym(key);
  return (y - asOf.getFullYear()) * 12 + (m - 1 - asOf.getMonth());
}

export function clockTime(t: Date): string {
  return t.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export interface DayPoint {
  t: Date;
  k: string;
  i: number;
  debt: number;
  cash: number;
  today?: boolean;
}

export interface DayEvent {
  label: string;
  amount: number;
  kind: string;
}

export interface DayCharge {
  label: string;
  amount: number;
  card: string;
}

export interface MonthDetail {
  low: number;
  lowDay: number;
  daily: number;
  start: number;
  end: number;
  state: MoneyHealthState | null;
  under: number;
  refill: number;
  carried: number;
}

export interface MonthSummaryRow {
  m: string;
  debt: number;
  cash: number;
  stock: number;
  bonus: number;
  low: number;
  extra: number;
  kept: number;
}

export interface MoneySeries {
  asOf: Date;
  asOfText: string;
  points: DayPoint[];
  events: Map<number, DayEvent[]>;
  charges: Map<number, DayCharge[]>;
  months: Map<string, MonthDetail>;
  refills: Map<number, number>;
  monthRows: MonthSummaryRow[];
}

export function buildMoneySeries(model: MoneyReadModel): MoneySeries {
  const asOf = parseDay(model.as_of);
  const asOfText = dayLong(asOf);
  const s = model.days;
  const s0 = parseDay(s.start);
  const c0 = model.checking ? model.checking.balance : model.today.cash;
  const points: DayPoint[] = [
    { t: asOf, k: model.as_of, i: -1, debt: model.today.debt, cash: c0, today: true },
  ];
  for (let i = 0; i < s.cash.length; i++) {
    const t = new Date(s0.getFullYear(), s0.getMonth(), s0.getDate() + i);
    points.push({ t, k: isoDay(t), i, debt: s.debt[i], cash: s.cash[i] });
  }

  const events = new Map<number, DayEvent[]>();
  for (const [i, l, a, k] of s.ev || []) {
    if (!events.has(i)) events.set(i, []);
    events.get(i)!.push({
      label: s.labels[l] ?? "",
      amount: a,
      kind: s.kinds[k] ?? "",
    });
  }

  const charges = new Map<number, DayCharge[]>();
  for (const [i, l, a, c] of s.ch || []) {
    if (!charges.has(i)) charges.set(i, []);
    charges.get(i)!.push({
      label: s.labels[l] ?? "",
      amount: a,
      card: s.labels[c] ?? "",
    });
  }

  const months = new Map<string, MonthDetail>();
  for (const r of s.months || []) {
    const key = String(r[0]);
    const st = String(r[6] ?? "");
    months.set(key, {
      low: Number(r[1] ?? 0),
      lowDay: Number(r[2] ?? 1),
      daily: Number(r[3] ?? 0),
      start: Number(r[4] ?? 0),
      end: Number(r[5] ?? 0),
      state: STATES.has(st) ? (st as MoneyHealthState) : null,
      under: Number(r[7] ?? 0),
      refill: Number(r[8] ?? 0),
      carried: Number(r[9] ?? 0),
    });
  }

  const refills = new Map<number, number>();
  for (const [i, a] of s.refill || []) refills.set(i, a);

  const monthRows: MonthSummaryRow[] = (model.months || []).map((r) => ({
    m: String(r[0]),
    debt: Number(r[1] ?? 0),
    cash: Number(r[2] ?? 0),
    stock: Number(r[7] ?? 0),
    bonus: Number(r[8] ?? 0),
    low: Number(r[9] ?? 0),
    extra: Number(r[10] ?? 0),
    kept: Number(r[11] ?? 0),
  }));

  return { asOf, asOfText, points, events, charges, months, refills, monthRows };
}

export function pointAt(series: MoneySeries, t: Date): DayPoint | null {
  const k = dayNum(t) - dayNum(series.points[0].t);
  return k >= 0 && k < series.points.length ? series.points[k] : null;
}

export function idxAt(series: MoneySeries, key: string): number {
  return Math.max(0, Math.min(series.points.length - 1, dayNum(parseDay(key)) - dayNum(series.points[0].t)));
}

export function monthSpan(series: MoneySeries, key: string): [number, number] {
  return [Math.max(0, idxAt(series, `${key}-01`)), idxAt(series, isoDay(monthEnd(key)))];
}

export function atEnd(series: MoneySeries, key: string): DayPoint {
  return pointAt(series, monthEnd(key)) ?? series.points[series.points.length - 1];
}

export function extraIn(series: MoneySeries, key: string): number {
  let sum = 0;
  for (const p of series.points) {
    if (!p.today && p.k.startsWith(key)) {
      for (const e of series.events.get(p.i) ?? []) {
        if (e.kind === "extra") sum -= e.amount;
      }
    }
  }
  return sum;
}

export function goalAt(model: MoneyReadModel, key: string): number {
  const floor = model.rules?.floor ?? 10_000;
  return (model.rules?.steps ?? []).reduce((g, [m, v]) => (key >= m ? v : g), floor);
}

export function goalLabel(model: MoneyReadModel, key?: string): string {
  return KK(goalAt(model, key ?? model.as_of.slice(0, 7)));
}

export function goalWords(model: MoneyReadModel): string {
  const curYm = model.as_of.slice(0, 7);
  const later = (model.rules?.steps ?? [])
    .filter(([m]) => m > curYm)
    .map(([m, v]) => `${KK(v)} from ${monthLong(m, model.horizon)}`);
  return [goalLabel(model, curYm), ...later].join(", ");
}

export interface MonthHealthView {
  state: MoneyHealthState;
  value: string;
  sub: string;
  month: string;
  y: number;
}

export function monthHealth(
  model: MoneyReadModel,
  series: MoneySeries,
  key: string,
): MonthHealthView | null {
  const md = series.months.get(key);
  if (!md || !md.state) return null;
  const { y, m } = ym(key);
  const on = `${MON[m - 1]} ${md.lowDay}`;
  const days = `${md.under} day${md.under === 1 ? "" : "s"} under ${goalLabel(model, key)}`;
  const value = {
    ok: "Yes",
    min: "On minimums",
    under: `Dips to ${kfmt(md.low)}`,
    short: `Short ${kfmt(-md.low)}`,
  }[md.state];
  const sub = {
    ok: `Lowest ${num(md.low)} on ${on}, every card paid in full`,
    min: `Lowest ${num(md.low)} on ${on}, by leaving ${num(md.carried)} of the month's card charges on the cards`,
    under: `Lowest ${num(md.low)} on ${on}; ${days}`,
    short: `${num(-md.low)} more going out than Fidelity holds by ${on}, even with cards on their minimums; ${days}`,
  }[md.state];
  return { state: md.state, value, sub, month: LONG[m - 1], y };
}

export function effectiveSynced(
  morningSynced: string | null | undefined,
  idHash: string | null | undefined,
  live: LiveMonarchOverlay | null | undefined,
): string | null {
  const liveTs = idHash && live?.syncedByHash ? live.syncedByHash[idHash] : null;
  if (!liveTs) return morningSynced ?? null;
  if (!morningSynced) return liveTs;
  return Date.parse(liveTs) > Date.parse(morningSynced) ? liveTs : morningSynced;
}

export function syncAgeDays(synced: string | null | undefined, nowMs = Date.now()): number | null {
  if (!synced) return null;
  const t = Date.parse(synced);
  return Number.isFinite(t) ? (nowMs - t) / DAY_MS : null;
}

export function isAccountStale(
  synced: string | null | undefined,
  staleDays = 3,
  nowMs = Date.now(),
): boolean {
  const age = syncAgeDays(synced, nowMs);
  return age != null && age >= staleDays;
}

// ── NTRA stock slider math (exact port of money/dashboard.html) ─────────────

export interface InterpolatedStockRun extends MoneyStockRun {
  a: MoneyStockRun;
  b: MoneyStockRun;
  w: number;
  exact: MoneyStockRun | null;
}

export interface StockStep {
  lo: number;
  hi: number;
  free: string | null;
}

export function clampStockPrice(stock: MoneyStockBlock, price: number): number {
  const lo = stock.runs[0].price;
  const hi = stock.runs[stock.runs.length - 1].price;
  return Math.min(hi, Math.max(lo, Math.round(price * 100) / 100));
}

export function stockTodayRun(stock: MoneyStockBlock): MoneyStockRun {
  return stock.runs.find((r) => Math.abs(r.price - stock.now) < 0.005) ?? stock.runs[0];
}

export function interpolateStockRun(runs: MoneyStockRun[], price: number): InterpolatedStockRun {
  const exact = runs.find((r) => Math.abs(r.price - price) < 0.005);
  if (exact) return { ...exact, a: exact, b: exact, w: 0, exact };
  const j = runs.findIndex((r) => r.price > price);
  if (j <= 0) {
    const edge = j === 0 ? runs[0] : runs[runs.length - 1];
    return { ...edge, price, a: edge, b: edge, w: 0, exact: edge };
  }
  const a = runs[j - 1];
  const b = runs[j];
  const w = (price - a.price) / (b.price - a.price);
  const mix = (x: number, y: number) => x + (y - x) * w;
  return {
    ...a,
    price,
    a,
    b,
    w,
    exact: null,
    interest: a.free ? mix(a.interest, b.interest) : a.interest,
    debt: a.debt.map((v, i) => mix(v, b.debt[i] ?? v)),
  };
}

export function buildStockSteps(stock: MoneyStockBlock): StockStep[] {
  const lo = stock.runs[0].price;
  const hi = stock.runs[stock.runs.length - 1].price;
  const steps: StockStep[] = [];
  let from = lo;
  for (const [p, before] of stock.flips) {
    steps.push({ lo: from, hi: p - 1, free: before });
    from = p;
  }
  const tail = stock.flips.length ? stock.flips[stock.flips.length - 1][2] : stock.runs[0].free;
  steps.push({ lo: from, hi, free: tail });
  return steps.reverse();
}

export function stockMonthsApart(a: string, b: string): number {
  const A = ym(a);
  const B = ym(b);
  return (B.y - A.y) * 12 + B.m - A.m;
}

export function stockShiftLabel(
  r: InterpolatedStockRun,
  todayRun: MoneyStockRun,
  horizon: string,
): string {
  if (r.exact === todayRun) return "today's price";
  if (!r.free && !todayRun.free) return "same as at today's price";
  if (!r.free) return `not by ${horizon.slice(0, 4)}; ${monthShort(todayRun.free, horizon)} at today's price`;
  if (!todayRun.free) return `not by ${horizon.slice(0, 4)} at today's price`;
  const n = stockMonthsApart(r.free, todayRun.free);
  return n === 0
    ? "same as at today's price"
    : `${Math.abs(n)} month${Math.abs(n) === 1 ? "" : "s"} ${n > 0 ? "sooner" : "later"} than at today's price`;
}

export function stockFirstVest(todayRun: MoneyStockRun, asOfYm: string): string | null {
  return todayRun.to_debt.find(([m]) => m > asOfYm)?.[0] ?? null;
}
