import type { Metadata } from "next";
import Link from "next/link";
import HoopsNav from "@/components/hoops/HoopsNav";
import LeagueProjectionTrend from "@/components/hoops/LeagueProjectionTrend";
import NotesDrawer from "@/components/hoops/NotesDrawer";
import ProjectionTable from "@/components/hoops/ProjectionTable";
import { FRANCHISES } from "@/lib/hoops/nba-franchises";
import type { TeamSeries } from "@/lib/hoops/leagueTrend";
import {
  PROJECTION_MODELS,
  fmtAsOf,
  isProjectionModel,
} from "@/lib/hoops/projections";
import type { ProjectionModel } from "@/lib/hoops/projections";
import { getLeagueTrend, getProjection, getResultsWindow } from "@/lib/hoops/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hoops · Projections — hub" };

/**
 * The rest of the season, as hoops-sim projects it nightly: each conference
 * ordered by projected wins, with the record so far, the projected record,
 * the 80% band on wins, and the playoff / title odds. Everything on this page
 * is the sender's number, dated by the sender's own as_of_date — the hub
 * computes nothing here but the order, the formatting, and the raw record-pace
 * baseline (lib/hoops/projections.ts), so the "as of" line is the one fact that
 * tells the reader how fresh it is.
 */
export default function HoopsProjectionsPage({
  searchParams,
}: {
  searchParams?: { model?: string };
}) {
  const model: ProjectionModel = isProjectionModel(searchParams?.model) ? searchParams.model : "sim";
  const projection = getProjection();
  const through = getResultsWindow()?.to ?? null;
  const { byTeam } = getLeagueTrend();
  const series: TeamSeries[] = Object.entries(byTeam)
    .filter(([tri]) => FRANCHISES[tri])
    .map(([tri, points]) => ({
      tri,
      conference: FRANCHISES[tri].conference,
      division: FRANCHISES[tri].division,
      points,
    }));

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[1180px] 2xl:max-w-[1400px]">
      <HoopsNav area="sim" active="projections" through={through} />
      <h2 className="mb-1 font-display text-lg text-cream">Rest of season</h2>

      {!projection ? (
        <div className="mt-3 border border-rule/60 p-4">
          <p className="font-display text-body text-cream-dim">
            No projection has been received yet.
          </p>
          <p className="mt-2 font-mono text-kicker leading-relaxed text-cream-dimmer">
            Published nightly once hoops-sim sends{" "}
            <span className="text-cream-dim">season_projection</span>. Real standings are on{" "}
            <Link href="/hoops/scores/standings" className="text-cat-hoops hover:text-cream">
              Standings
            </Link>
            .
          </p>
        </div>
      ) : (
        <>
          <p className="mb-3 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
            as of {fmtAsOf(projection.meta.asOfDate)} ·{" "}
            {projection.meta.seasonStartYear}–{String(projection.meta.seasonStartYear + 1).slice(2)} ·{" "}
            {projection.meta.replicates.toLocaleString("en-US")} sims
          </p>

          <div className="mb-3 flex max-w-[340px] gap-2" role="tablist" aria-label="Projection model">
            {PROJECTION_MODELS.map((m) => {
              const active = m.key === model;
              const href = m.key === "sim" ? "/hoops/sim/projections" : "/hoops/sim/projections?model=pace";
              return (
                <Link
                  key={m.key}
                  href={href}
                  scroll={false}
                  role="tab"
                  aria-selected={active}
                  className={`flex-1 whitespace-nowrap border px-2 py-1.5 text-center font-mono text-meta uppercase tracking-kicker transition-colors ${
                    active
                      ? "border-cat-hoops/70 bg-cat-hoops/10 text-cat-hoops"
                      : "border-rule/60 text-cream-dim hover:border-cat-hoops/40 hover:text-cream"
                  }`}
                >
                  {m.label}
                </Link>
              );
            })}
          </div>

          <p className="mb-5 border-l-2 border-cat-hoops/50 pl-3 text-body text-cream-dim">
            {model === "sim"
              ? "Remaining games simulated with current ratings, schedule, rest, and injuries."
              : "Current win% stretched to 82 games — no schedule or injury adjustments."}
          </p>

          {series.length > 0 && <LeagueProjectionTrend series={series} model={model} />}

          {/* Wide desktop (2xl+): the two conferences side by side. */}
          <div className="grid gap-8 2xl:grid-cols-2 2xl:gap-10">
            <ProjectionTable conference="East" rows={projection.teams} model={model} />
            <ProjectionTable conference="West" rows={projection.teams} model={model} />
          </div>

          <NotesDrawer summaryMeta={`${projection.meta.replicates.toLocaleString("en-US")} sims`}>
            {model === "pace" && (
              <p>
                <span className="text-cream-dim">Record pace:</span> win% × 82 (no schedule, margin,
                or injury adjustments; league totals may not sum to 1,230 mid-season).
              </p>
            )}
            <p>
              <span className="text-cream-dim">Columns:</span> W-L actual record · Proj mean final ·
              vs Pace sim minus raw pace · 80% win band (4 of 5 seasons) · Playoffs top-6 or
              play-in win · Title championship odds.
            </p>
            <p>
              <span className="text-cream-dim">Method:</span> {projection.meta.method}
            </p>
            <p>
              Lines under 6th and 10th sort by{" "}
              {model === "pace" ? "pace wins" : "projected wins"} without tiebreakers.
            </p>
          </NotesDrawer>
        </>
      )}
    </article>
  );
}
