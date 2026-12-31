import Link from "next/link";
import {
  GAMES_PER_TEAM,
  fmtAsOf,
  fmtPct,
  fmtProjRecord,
  fmtWinRange,
  paceComparisonLine,
  paceProjection,
} from "@/lib/hoops/projections";
import { trendChart, trendSummary, trendVerdict } from "@/lib/hoops/projectionHistory";
import type { TrendPoint } from "@/lib/hoops/projectionHistory";
import type { ProjectionMeta } from "@/lib/hoops/projectionStore";
import type { RawProjectionTeam } from "@/lib/hoops/types";

/**
 * The sim team page's PROJECTION card: tonight's rest-of-season projection for
 * this team (the same numbers as its row on /hoops/sim/projections) and the
 * line of how that projection has moved night by night this season.
 *
 * The chart is a plain server-rendered SVG stretched to its box
 * (preserveAspectRatio="none", strokes non-scaling); every coordinate comes
 * from `trendChart` in lib/hoops/projectionHistory.ts as a percentage, and the
 * axis labels are HTML placed at those same percentages, so text stays a
 * readable size on a phone. Every sentence comes from that module too.
 */
export default function TeamProjection({
  tri,
  current,
  meta,
  trend,
}: {
  tri: string;
  current: RawProjectionTeam | null;
  meta: ProjectionMeta | null;
  trend: TrendPoint[];
}) {
  if (!current && trend.length === 0) {
    return (
      <section className="mt-8">
        <h3 className="font-display text-lg text-cream">Projection</h3>
        <p className="mt-1 text-meta text-cream-dimmer">No rest-of-season projection has been received yet.</p>
      </section>
    );
  }
  const summary = trendSummary(trend);
  const chart = summary ? trendChart(trend) : null;
  const last = trend[trend.length - 1];
  const lastDot = chart ? chart.dots[chart.dots.length - 1] : null;
  const lastPace = last ? paceProjection(last) : null;
  const paceLineText = current ? paceComparisonLine(current) : null;
  const clipId = `team-proj-clip-${tri}`;

  return (
    <section className="mt-8" aria-label="Season projection">
      <h3 className="font-display text-lg text-cream">Projection</h3>
      {meta && (
        <p className="mt-1 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
          as of {fmtAsOf(meta.asOfDate)} · {meta.replicates.toLocaleString("en-US")} simulated seasons
        </p>
      )}

      {current && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Proj record" value={fmtProjRecord(current)} sub={`${current.wins}-${current.losses} now`} accent />
          <Stat label="80% range" value={fmtWinRange(current)} sub="wins" />
          <Stat label="Playoffs" value={fmtPct(current.playoff_pct)} sub={`${fmtPct(current.top6_pct)} top 6`} />
          <Stat label="Title" value={fmtPct(current.title_pct)} sub={`${fmtPct(current.finals_pct)} Finals`} />
        </div>
      )}

      {paceLineText && (
        <p className="mt-3 font-mono text-meta text-cream-dim">{paceLineText}</p>
      )}

      {summary && chart ? (
        <>
          <p className="mt-4 border-l-2 border-cat-hoops/50 pl-3 text-body text-cream-dim">
            {trendVerdict(summary)} Playoff odds {fmtPct(summary.first.playoffPct)} →{" "}
            {fmtPct(summary.last.playoffPct)}, title {fmtPct(summary.first.titlePct)} →{" "}
            {fmtPct(summary.last.titlePct)}.
          </p>

          <div className="mt-4 flex gap-2" role="img" aria-label={`${tri} projected wins, banked wins, and max possible wins by night`}>
            {/* y labels, in a gutter, at the chart's own percentages */}
            <div className="relative h-56 w-8 shrink-0">
              {chart.yTicks.map((t) => (
                <span
                  key={t.label}
                  className="absolute right-0 -translate-y-1/2 font-mono text-kicker tabular-nums text-cream-dimmer"
                  style={{ top: `${t.y}%` }}
                >
                  {t.label}
                </span>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="relative h-56 border-b border-l border-rule/60">
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 h-full w-full overflow-visible"
                  aria-hidden
                >
                  <defs>
                    <clipPath id={clipId}>
                      <rect x="0" y="0" width="100" height="100" />
                    </clipPath>
                  </defs>
                  {chart.yTicks.map((t) => (
                    <line
                      key={t.label}
                      x1="0"
                      x2="100"
                      y1={t.y}
                      y2={t.y}
                      className="stroke-rule/40"
                      strokeWidth="1"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                  <g clipPath={`url(#${clipId})`}>
                    <path d={chart.band} className="fill-cat-hoops/15" />
                    <path d={chart.winsFill} className="fill-cream/[0.06]" />
                    <path
                      d={chart.winsLine}
                      fill="none"
                      className="stroke-cream/75"
                      strokeWidth="1.6"
                      vectorEffect="non-scaling-stroke"
                    />
                    <path
                      d={chart.ceilingLine}
                      fill="none"
                      className="stroke-cream-dimmer/75"
                      strokeWidth="1.2"
                      strokeDasharray="4 3"
                      vectorEffect="non-scaling-stroke"
                    />
                    <line
                      x1="0"
                      x2="100"
                      y1={chart.startY}
                      y2={chart.startY}
                      className="stroke-cream-dimmer/70"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                      vectorEffect="non-scaling-stroke"
                    />
                    {chart.paceLine && (
                      <path
                        d={chart.paceLine}
                        fill="none"
                        className="stroke-cream-dim/80"
                        strokeWidth="1.5"
                        strokeDasharray="2 3"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    <path
                      d={chart.line}
                      fill="none"
                      className="stroke-cat-hoops"
                      strokeWidth="2"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                </svg>
                {/* banked-wins end point, as HTML so it stays round */}
                {lastDot && (
                  <span
                    className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cream/85"
                    style={{ left: `${lastDot.x}%`, top: `${chart.winsEndY}%` }}
                    title={`${fmtAsOf(last.date)}: ${last.wins} wins banked`}
                  />
                )}
                {/* tonight's projected wins point, as HTML so it stays round */}
                {lastDot && (
                  <span
                    className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cat-hoops"
                    style={{ left: `${lastDot.x}%`, top: `${lastDot.y}%` }}
                    title={`${fmtAsOf(last.date)}: ${last.projWins.toFixed(1)} projected wins`}
                  />
                )}
              </div>
              <div className="relative h-5">
                {chart.xTicks.map((t) => (
                  <span
                    key={`${t.label}-${t.x}`}
                    className={`absolute top-1 ${t.x === 0 ? "" : "-translate-x-1/2"} font-mono text-kicker uppercase text-cream-dimmer`}
                    style={{ left: `${t.x}%` }}
                  >
                    {t.label}
                  </span>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-kicker tabular-nums text-cream-dimmer">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3.5 bg-cat-hoops" aria-hidden />
                  <span className="text-cream-dim">Sim {last.projWins.toFixed(1)}</span>
                </span>
                {chart.paceLine && lastPace && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block w-3.5 border-t border-dotted border-cream-dim/80" aria-hidden />
                    <span>Pace {lastPace.wins.toFixed(1)}</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3.5 bg-cream/75" aria-hidden />
                  <span>Banked {last.wins}W</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 border-t border-dashed border-cream-dimmer/75" aria-hidden />
                  <span>Max {GAMES_PER_TEAM - last.losses}W</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 border-t border-dashed border-cream-dimmer/70" aria-hidden />
                  <span>Start {trend[0].projWins.toFixed(1)}</span>
                </span>
              </div>
            </div>
          </div>

          <p className="mt-2 text-meta text-cream-dimmer">
            Full 0–{GAMES_PER_TEAM} season scale, from {fmtAsOf(summary.first.date)} to{" "}
            {fmtAsOf(summary.last.date)}. The shaded band is the 80% win range; banked wins step up
            from 0 with each victory, and the dashed ceiling drops from {GAMES_PER_TEAM} with each
            loss. A line climbing above its start means {tri} has been winning more than its
            ratings said it would.
            {summary.rebuiltThrough && (
              <>
                {" "}
                Nights through {fmtAsOf(summary.rebuiltThrough)} were re-run afterwards with today&rsquo;s
                model, using only the games and injury list known that night; later nights are as the
                nightly ran them.
              </>
            )}
          </p>
        </>
      ) : (
        <p className="mt-3 text-meta text-cream-dimmer">
          The season&rsquo;s line starts once two nights of projections are stored.
        </p>
      )}

      <p className="mt-3 font-mono text-kicker uppercase tracking-kicker">
        <Link href="/hoops/sim/projections" className="text-cat-hoops hover:text-cream">
          Whole league&rsquo;s projection →
        </Link>
      </p>
    </section>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub: string; accent?: boolean }) {
  return (
    <div className={`border px-3 py-2 ${accent ? "border-cat-hoops/70 bg-cat-hoops/10" : "border-rule/60"}`}>
      <p className="font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">{label}</p>
      <p className={`mt-1 font-display text-xl tabular-nums ${accent ? "text-cat-hoops" : "text-cream"}`}>{value}</p>
      <p className="font-mono text-kicker text-cream-dimmer">{sub}</p>
    </div>
  );
}
