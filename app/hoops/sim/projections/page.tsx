import type { Metadata } from "next";
import Link from "next/link";
import HoopsNav from "@/components/hoops/HoopsNav";
import LeagueProjectionTrend from "@/components/hoops/LeagueProjectionTrend";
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
            The Mac Mini publishes one nightly once hoops-sim declares{" "}
            <span className="text-cream-dim">season_projection</span> on its bundle. Until then the
            real table is on{" "}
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
            {projection.meta.seasonStartYear}–{String(projection.meta.seasonStartYear + 1).slice(2)}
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
              ? "Sim plays out every remaining game using each team's rating, schedule, rest, and listed injuries. vs Pace shows how many wins higher or lower that lands than current win% stretched to 82 games."
              : "Record pace stretches each team's current winning percentage straight to 82 games — ignoring who is left on the schedule, point margin, and injuries. Set next to the sim to show where a team's record and its projection part ways."}
          </p>

          {series.length > 0 && <LeagueProjectionTrend series={series} model={model} />}

          {/* Wide desktop (2xl+): the two conferences side by side. */}
          <div className="grid gap-8 2xl:grid-cols-2 2xl:gap-10">
            <ProjectionTable conference="East" rows={projection.teams} model={model} />
            <ProjectionTable conference="West" rows={projection.teams} model={model} />
          </div>

          <div className="mt-5 grid max-w-[100ch] gap-2 font-mono text-kicker leading-relaxed text-cream-dimmer">
            {model === "pace" && (
              <p>
                <span className="text-cream-dim">Record pace.</span> Just wins divided by games played,
                times 82 — no schedule strength, no scoring margin, no injuries, and no playoff or title
                odds. Because teams do not all have the same number of games played on any given night,
                the league&apos;s pace wins do not have to sum to 1,230.
              </p>
            )}
            <p>
              <span className="text-cream-dim">What this is.</span> Simulated{" "}
              {projection.meta.replicates.toLocaleString("en-US")} times from the standings after the games
              of {fmtAsOf(projection.meta.asOfDate)}: every remaining game is played out by the model,
              and each team&apos;s row is what happened across those seasons. Method, in the sender&apos;s
              words: {projection.meta.method}
            </p>
            <p>
              <span className="text-cream-dim">Reading the columns.</span> W-L is the real record so far;
              Proj is the average final record; vs Pace is the sim minus raw record pace (negative means
              the sim expects a cooler finish than the record alone); 80% is the band the win total landed
              in four seasons out of five; Playoffs is a top-6 seed or a play-in win; Title is winning it
              all. On a narrow screen the play-in, conference-finals and finals columns are folded away.
            </p>
            <p>
              Rules under 6th and 10th mark the projected playoff and play-in lines by{" "}
              {model === "pace" ? "pace wins" : "projected wins"} only — the real tiebreakers are not
              applied here. A projection is a distribution, not a prediction: a 40% title chance loses
              the title six times in ten.
            </p>
          </div>
        </>
      )}
    </article>
  );
}
