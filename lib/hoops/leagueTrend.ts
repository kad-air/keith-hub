// The all-teams projection trend on /hoops/sim/projections: every team's
// projection, night by night, as one chart.
//
// Pure, like the team card's maths in projectionHistory.ts, so the gate
// (scripts/check-hoops-projection-history.ts) checks the real picture. The
// chart is drawn in PERCENT coordinates (0..100 both ways) for an SVG stretched
// to its box with non-scaling strokes, the same approach as the team card: the
// axis labels, dots, end labels and tooltip are HTML at the same percentages,
// so text stays a readable size on a phone.

import { dayNumber, type TrendPoint } from "./projectionHistory.ts";
import { paceProjection, type ProjectionModel } from "./projections.ts";

export type TrendMetric = "wins" | "playoffs" | "title";
export type TrendScope = "all" | "East" | "West";

export const METRICS: ReadonlyArray<{ key: TrendMetric; label: string; long: string }> = [
  { key: "wins", label: "Wins", long: "Projected wins" },
  { key: "playoffs", label: "Playoffs", long: "Playoff odds" },
  { key: "title", label: "Title", long: "Title odds" },
];

/** One team's season, as the page hands it to the chart. */
export interface TeamSeries {
  tri: string;
  conference: "East" | "West";
  division: string;
  points: TrendPoint[];
}

/** Raw record-pace wins for one night (wins / played × 82), or null at 0-0. */
export function paceWinsOf(p: Pick<TrendPoint, "wins" | "losses">): number | null {
  return paceProjection(p)?.wins ?? null;
}

/** The number a metric plots for one night: wins as wins, odds as 0..100. */
export function metricValue(p: TrendPoint, m: TrendMetric): number {
  if (m === "wins") return p.projWins;
  if (m === "playoffs") return p.playoffPct * 100;
  return p.titlePct * 100;
}

/** "47.3" for wins; "62%", "<1%", "0%" for odds. */
export function fmtMetric(v: number, m: TrendMetric): string {
  if (m === "wins") return v.toFixed(1);
  if (v <= 0) return "0%";
  if (v < 0.5) return "<1%";
  if (v > 99.5 && v < 100) return ">99%";
  return `${Math.round(v)}%`;
}

export function inScope(s: { conference: string }, scope: TrendScope): boolean {
  return scope === "all" || s.conference === scope;
}

export interface LeagueTrendChart {
  /** Every night any team has, ascending. */
  dates: string[];
  /** x (percent) of each entry of `dates`. */
  xs: number[];
  lines: Array<{
    tri: string;
    path: string;
    /** One per stored night of this team, in date order. */
    pts: Array<{ dateIndex: number; x: number; y: number; value: number }>;
  }>;
  /** The 80% band on wins, per team (only drawn for a single focused team). */
  bands: Record<string, string>;
  yMin: number;
  yMax: number;
  yTicks: Array<{ y: number; label: string }>;
  xTicks: Array<{ x: number; label: string }>;
  /** y of 41 wins (an .500 season), or null when not on the wins metric or out of range. */
  evenY: number | null;
  /** True when the y range was fitted to a few teams (`zoomTo`) rather than the
   *  whole scope; lines of other teams may then run off the plot. */
  zoomed: boolean;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const r1 = (n: number) => Math.round(n * 10) / 10;

/** The y range a metric is drawn on, from the series in view. Wins pads to whole
 *  fives around the lines; playoff odds are always 0..100; title odds run from 0
 *  to a round ceiling over the best team, since most of the league is near 0. */
export function metricDomain(series: readonly TeamSeries[], m: TrendMetric): { min: number; max: number } {
  const vals = series.flatMap((s) => s.points.map((p) => metricValue(p, m)));
  if (vals.length === 0) return m === "wins" ? { min: 20, max: 60 } : { min: 0, max: 100 };
  if (m === "wins") {
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return { min: Math.max(0, Math.floor((lo - 1) / 5) * 5), max: Math.min(82, Math.ceil((hi + 1) / 5) * 5) };
  }
  if (m === "playoffs") return { min: 0, max: 100 };
  const hi = Math.max(...vals);
  const ceil = [5, 10, 20, 30, 40, 50, 60, 80, 100].find((c) => c >= hi + 1) ?? 100;
  return { min: 0, max: ceil };
}

/** A round tick step that gives about five ticks over `range`. */
export function niceStep(range: number): number {
  const steps = [1, 2, 5, 10, 20, 25, 50];
  return steps.find((st) => range / st <= 6) ?? 50;
}

/**
 * The y range fitted to a handful of teams — the pinned ones — across every
 * night they have, padded a little and rounded out to the tick step so the
 * axis reads in round numbers. With exactly one team on wins, its 80% band is
 * held too (it's drawn then, and shouldn't be cut off). A very tight set is
 * opened to a minimum span so two flat lines don't fill the plot edge to edge.
 * Wins stay within 0..82 and odds within 0..100. Null when none of `tris` has
 * a point.
 */
export function focusDomain(
  series: readonly TeamSeries[],
  tris: readonly string[],
  m: TrendMetric,
): { min: number; max: number; step: number } | null {
  const want = new Set(tris);
  const picked = series.filter((s) => want.has(s.tri) && s.points.length > 0);
  if (picked.length === 0) return null;
  const vals = picked.flatMap((s) => s.points.map((p) => metricValue(p, m)));
  if (m === "wins" && picked.length === 1) for (const p of picked[0].points) vals.push(p.p10, p.p90);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const minSpan = 4;
  if (hi - lo < minSpan) {
    const mid = (lo + hi) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const pad = Math.max(0.5, (hi - lo) * 0.08);
  lo -= pad;
  hi += pad;
  const ceilV = m === "wins" ? 82 : 100;
  const step = niceStep(hi - lo);
  const min = Math.max(0, Math.floor(lo / step) * step);
  const max = Math.min(ceilV, Math.ceil(hi / step) * step);
  return { min, max, step };
}

/**
 * Lay out every series in `series` (already filtered to the scope in view).
 * x is calendar time across the union of nights, y is the metric, higher is
 * more. Series with no points are dropped; a series with one point draws a dot.
 */
export function leagueTrendChart(
  series: readonly TeamSeries[],
  m: TrendMetric,
  opts: { zoomTo?: readonly string[]; model?: ProjectionModel } = {},
): LeagueTrendChart | null {
  const model: ProjectionModel = opts.model ?? "sim";
  const effectiveMetric: TrendMetric = model === "pace" ? "wins" : m;
  const effectiveSeries: TeamSeries[] =
    model === "pace"
      ? series.map((s) => ({
          ...s,
          points: s.points.flatMap((p) => {
            const pw = paceWinsOf(p);
            return pw == null ? [] : [{ ...p, projWins: pw }];
          }),
        }))
      : [...series];

  const dateSet = new Set<string>();
  for (const s of effectiveSeries) for (const p of s.points) dateSet.add(p.date);
  const dates = [...dateSet].sort();
  if (dates.length < 2) return null;

  // Pinned teams in view: fit y to them. Otherwise the whole scope's range.
  const fit = opts.zoomTo && opts.zoomTo.length > 0 ? focusDomain(effectiveSeries, opts.zoomTo, effectiveMetric) : null;
  const { min: yMin, max: yMax } = fit ?? metricDomain(effectiveSeries, effectiveMetric);
  const d0 = dayNumber(dates[0]);
  const d1 = dayNumber(dates[dates.length - 1]);
  const span = Math.max(1, d1 - d0);
  const xOf = (date: string) => r1(((dayNumber(date) - d0) / span) * 100);
  const yOf = (v: number) => r1((1 - (v - yMin) / Math.max(1e-9, yMax - yMin)) * 100);
  const xs = dates.map(xOf);
  const indexOf = new Map(dates.map((d, i) => [d, i]));

  const lines: LeagueTrendChart["lines"] = [];
  const bands: Record<string, string> = {};
  for (const s of effectiveSeries) {
    if (s.points.length === 0) continue;
    const pts = s.points.map((p) => {
      const value = metricValue(p, effectiveMetric);
      return { dateIndex: indexOf.get(p.date)!, x: xOf(p.date), y: yOf(value), value };
    });
    const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
    lines.push({ tri: s.tri, path, pts });
    if (model === "sim" && effectiveMetric === "wins") {
      const upper = s.points.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.date)},${yOf(p.p90)}`).join(" ");
      const lower = [...s.points].reverse().map((p) => `L${xOf(p.date)},${yOf(p.p10)}`).join(" ");
      bands[s.tri] = `${upper} ${lower} Z`;
    }
  }

  const range = yMax - yMin;
  const step = fit ? fit.step : effectiveMetric === "wins" ? (range > 30 ? 10 : 5) : range > 50 ? 25 : range > 20 ? 10 : 5;
  const yTicks: LeagueTrendChart["yTicks"] = [];
  for (let v = Math.ceil(yMin / step) * step; v <= yMax + 1e-9; v += step) {
    yTicks.push({ y: yOf(v), label: effectiveMetric === "wins" ? String(v) : `${v}%` });
  }

  // The first night with its date, then the 1st of each month in the span —
  // skipping a 1st so close to the start that the two labels would collide.
  const [sy, sm, sd] = dates[0].split("-").map(Number);
  const xTicks: LeagueTrendChart["xTicks"] = [{ x: 0, label: `${MONTHS[sm - 1]} ${sd}` }];
  for (let yy = sy, mm = sm + 1; ; mm++) {
    if (mm > 12) {
      mm = 1;
      yy++;
    }
    const iso = `${yy}-${String(mm).padStart(2, "0")}-01`;
    if (dayNumber(iso) > d1) break;
    if (xOf(iso) >= 14) xTicks.push({ x: xOf(iso), label: MONTHS[mm - 1] });
  }

  const evenY = effectiveMetric === "wins" && yMin < 41 && yMax > 41 ? yOf(41) : null;
  return { dates, xs, lines, bands, yMin, yMax, yTicks, xTicks, evenY, zoomed: fit != null };
}

/**
 * SVG path for the OTHER model's line for one focused team, laid out in `chart`'s
 * exact x/y coordinate box (0..100). On Sim it draws raw record pace (skipping
 * 0-0 nights); on Record pace it draws projected sim wins. Null when fewer than
 * two plottable points exist.
 */
export function comparisonLinePath(
  chart: Pick<LeagueTrendChart, "dates" | "xs" | "yMin" | "yMax">,
  series: readonly TeamSeries[],
  tri: string,
  model: ProjectionModel,
): string | null {
  const s = series.find((x) => x.tri === tri);
  if (!s || chart.dates.length < 2) return null;
  const d0 = dayNumber(chart.dates[0]);
  const d1 = dayNumber(chart.dates[chart.dates.length - 1]);
  const span = Math.max(1, d1 - d0);
  const xOf = (date: string) => r1(((dayNumber(date) - d0) / span) * 100);
  const yOf = (v: number) => r1((1 - (v - chart.yMin) / Math.max(1e-9, chart.yMax - chart.yMin)) * 100);
  const pts: Array<{ x: number; y: number }> = [];
  for (const p of s.points) {
    const val = model === "sim" ? paceWinsOf(p) : p.projWins;
    if (val == null) continue;
    pts.push({ x: xOf(p.date), y: yOf(val) });
  }
  if (pts.length < 2) return null;
  return pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
}

/** The night nearest a horizontal position (percent across the plot). */
export function nearestNight(chart: Pick<LeagueTrendChart, "xs">, xPct: number): number {
  let best = 0;
  for (let i = 1; i < chart.xs.length; i++) {
    if (Math.abs(chart.xs[i] - xPct) < Math.abs(chart.xs[best] - xPct)) best = i;
  }
  return best;
}

/** The team whose line passes closest to (night, yPct), among `candidates`
 *  (every team in view when empty). A team with no point that night is
 *  measured at its nearest earlier night, so a missed night doesn't hide it.
 *  A line that is off the plot at that night (the chart is zoomed to pinned
 *  teams) can't be picked: the reader can't see it. */
export function nearestTeam(
  chart: Pick<LeagueTrendChart, "lines">,
  dateIndex: number,
  yPct: number,
  candidates?: ReadonlySet<string>,
): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const l of chart.lines) {
    if (candidates && candidates.size > 0 && !candidates.has(l.tri)) continue;
    const p = pointAt(l, dateIndex);
    if (!p || p.y < -2 || p.y > 102) continue;
    const d = Math.abs(p.y - yPct);
    if (d < bestD) {
      bestD = d;
      best = l.tri;
    }
  }
  return best;
}

/** A line's point on a night, or its last point before it; null before its first. */
export function pointAt<P extends { dateIndex: number }>(line: { pts: P[] }, dateIndex: number): P | null {
  let hit: P | null = null;
  for (const p of line.pts) {
    if (p.dateIndex > dateIndex) break;
    hit = p;
  }
  return hit;
}

/**
 * Vertical positions for the end-of-line labels of the focused teams: each as
 * close to its own line's end as it can be while no two sit closer than `gap`
 * percent, all inside 0..100. Labels that would collide are grouped and the
 * group is centred on its lines' ends (not pushed down from the top one), so
 * no label drifts further from its line than the crowding forces. Input order
 * doesn't matter; output keeps each tri with its label y.
 */
export function spreadLabels(
  items: ReadonlyArray<{ tri: string; y: number }>,
  gap = 7,
): Array<{ tri: string; y: number }> {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.tri.localeCompare(b.tri));
  if (sorted.length === 0) return [];
  const g = Math.min(gap, sorted.length > 1 ? 100 / (sorted.length - 1) : gap);
  // Clusters of consecutive labels; each sits at `top`, spaced by g.
  type Cluster = { from: number; n: number; sum: number; top: number };
  const place = (c: Cluster) => {
    const span = (c.n - 1) * g;
    const top = c.sum / c.n - span / 2;
    c.top = Math.min(100 - span, Math.max(0, top));
  };
  const clusters: Cluster[] = [];
  sorted.forEach((it, i) => {
    const c: Cluster = { from: i, n: 1, sum: it.y, top: 0 };
    place(c);
    clusters.push(c);
    // Merge back while the new cluster overlaps the one above it.
    while (clusters.length > 1) {
      const b = clusters[clusters.length - 1];
      const a = clusters[clusters.length - 2];
      if (a.top + (a.n - 1) * g + g - 1e-9 <= b.top) break;
      a.n += b.n;
      a.sum += b.sum;
      place(a);
      clusters.pop();
    }
  });
  const out: Array<{ tri: string; y: number }> = [];
  for (const c of clusters) {
    const top = r1(c.top);
    for (let k = 0; k < c.n; k++) out.push({ tri: sorted[c.from + k].tri, y: r1(top + k * g) });
  }
  return out;
}
