import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import HoopsNav from "@/components/hoops/HoopsNav";
import LiveProvider from "@/components/hoops/scores/LiveProvider";
import { SourceNote } from "@/components/hoops/scores/SourceNote";
import TeamGameRow from "@/components/hoops/scores/TeamGameRow";
import TeamRecordLine from "@/components/hoops/scores/TeamRecordLine";
import { FRANCHISES } from "@/lib/hoops/nba-franchises";
import { teamChartColor } from "@/lib/hoops/teamColors";
import { getRoster, getTeamGames, sourceMeta } from "@/lib/hoops/scores/data";
import { addDays, isGuardedDate, todayIn } from "@/lib/hoops/scores/dates";
import { viewerTz } from "@/lib/hoops/scores/viewerTz";
import { guardGames, guardRoster, teamRecord, type TeamRecord } from "@/lib/hoops/scores/guard";
import { gameDate, teamFromSlug } from "@/lib/hoops/scores/teams";
import type { Game, GameState } from "@/lib/hoops/scores/types";

export const dynamic = "force-dynamic";

export function generateMetadata({ params }: { params: { tri: string } }): Metadata {
  const tri = teamFromSlug(params.tri);
  return { title: tri ? `${FRANCHISES[tri].name} — Hoops` : "Hoops · Team — hub" };
}

const NEXT_N = 3;
const RECENT_N = 5;

/**
 * One real club: its record, the next few games and the last few, and the
 * roster, every player linking to their page. Off the same upstream as the
 * scores pages (ESPN's site API), not the hoops-sim bundle — the sim's view of
 * the team is one link away.
 *
 * 🔴 Spoiler mode, the scores list's own rule (lib/hoops/scores/guard.ts): a
 * game that has started on a guarded date (today, and last night until 3 AM
 * in the viewer's zone) ships veiled, and the record, home/road split, streak and
 * last-five strip are counted WITHOUT it. Under a LiveProvider the rows pick
 * up the viewer's reveal or sync from this device, as the scores list's cards
 * do, and the record adds back every guarded game that tick shows unlocked
 * (revealed, or synced through the final — TeamRecordLine.tsx). An injury
 * stamped since the guarded tip is held until the window ends.
 */
export default async function HoopsScoresTeamPage({ params }: { params: { tri: string } }) {
  const tri = teamFromSlug(params.tri);
  if (!tri) notFound();
  const slug = tri.toLowerCase();
  const now = new Date();
  const tz = viewerTz();
  const today = todayIn(now, tz);
  const team = FRANCHISES[tri];

  const [sched, rosterF] = await Promise.all([getTeamGames(tri, now), getRoster(tri)]);
  const raw = sched.games;
  const { games, guarded } = guardGames(raw, now, tz);

  const regular = teamRecord(raw, tri, now, "regular", RECENT_N, tz);
  const preseason = teamRecord(raw, tri, now, "preseason", RECENT_N, tz);
  const playoffs = teamRecord(raw, tri, now, "postseason", RECENT_N, tz);
  const started = (r: TeamRecord) => r.wins + r.losses + r.held > 0;
  const headline = started(playoffs)
    ? { label: "Playoffs", kind: "postseason" as const, rec: playoffs }
    : started(regular)
      ? { label: null, kind: "regular" as const, rec: regular }
      : started(preseason)
        ? { label: "Preseason", kind: "preseason" as const, rec: preseason }
        : null;

  const upcoming = games.filter((g) => g.state === "pre" && !g.postponed).slice(0, NEXT_N);
  // The record's own season type only, so the list and the record agree (a
  // preseason result under a regular-season record reads as a mistake).
  const recent = games
    .filter((g) => g.state !== "pre" && (!headline || g.seasonKind === headline.kind))
    .slice(-RECENT_N)
    .reverse();

  const roster = rosterF.data ? guardRoster(rosterF.data, raw, now, tz) : null;

  // The rows tick when this page lists a guarded day's game (a viewer's
  // reveal or sync applies) or a game today (a tip turns the row live).
  const shown = [...upcoming, ...recent];
  const days = [today, addDays(today, -1)].filter(
    (d) => isGuardedDate(d, now, tz) && shown.some((g) => gameDate(g.startUtc) === d),
  );
  const states: Record<string, GameState> = Object.fromEntries(
    shown.filter((g) => days.includes(gameDate(g.startUtc))).map((g) => [g.id, g.state]),
  );

  const row = (g: Game) => <TeamGameRow key={g.id} game={g} tri={tri} guarded={guarded.has(g.id)} />;

  // The header rides inside the provider too: the record adds back each
  // guarded game the viewer has unlocked, off the same live tick as the rows.
  const body = (
    <>
      <header>
        <h2 className="flex items-center gap-2.5 font-display text-xl text-cream sm:text-2xl">
          <span
            aria-hidden
            className="hoops-team h-5 w-[3px] shrink-0 rounded-full"
            style={{ "--team": teamChartColor(tri), backgroundColor: "var(--team-c)" } as CSSProperties}
          />
          <span>
            <span className="font-mono text-meta text-cat-hoops">{tri}</span> {team.name}
          </span>
        </h2>
        <p className="mt-1 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
          {team.conference} · {team.division}
          {sched.season && ` · ${sched.season}`}
        </p>
        {headline && (
          <TeamRecordLine
            tri={tri}
            label={headline.label}
            results={headline.rec.results}
            held={headline.rec.heldGames}
            recentN={RECENT_N}
          />
        )}
        <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-kicker uppercase tracking-kicker">
          <Link href={`/hoops/scores/teams/${slug}/schedule`} className="text-cat-hoops hover:text-cream">
            Schedule
          </Link>
          <Link href="/hoops/scores/standings" className="text-cat-hoops hover:text-cream">
            Standings
          </Link>
          <Link href={`/hoops/sim/teams/${tri}`} className="text-cat-hoops hover:text-cream">
            In the sim →
          </Link>
        </p>
      </header>

      <section className="mt-6">
        <h3 className="mb-1.5 font-mono text-meta uppercase tracking-kicker text-cat-hoops">Next</h3>
        {upcoming.length ? (
          <ul>{upcoming.map(row)}</ul>
        ) : (
          <p className="font-display text-body text-cream-dim">Nothing scheduled.</p>
        )}
      </section>
      {recent.length > 0 && (
        <section className="mt-6">
          <h3 className="mb-1.5 font-mono text-meta uppercase tracking-kicker text-cat-hoops">Recent</h3>
          <ul>{recent.map(row)}</ul>
        </section>
      )}
      <p className="mt-2.5 font-mono text-kicker uppercase tracking-kicker">
        <Link href={`/hoops/scores/teams/${slug}/schedule`} className="text-cat-hoops hover:text-cream">
          Full schedule →
        </Link>
      </p>
    </>
  );

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[1180px] 2xl:max-w-[1400px]">
      <HoopsNav area="scores" active="teams" />
      <p className="mb-3 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
        <Link href="/hoops/scores/teams" className="text-cat-hoops hover:text-cream">
          ‹ Teams
        </Link>
      </p>


      {/* Desktop (xl+): the season and its games on the left, the roster on
          the right. One column below xl. */}
      <div className="xl:grid xl:grid-cols-2 xl:gap-x-12">
      <div className="min-w-0">
      {days.length ? (
        <LiveProvider dates={days} states={states} guarded={days}>
          {body}
        </LiveProvider>
      ) : (
        body
      )}
      </div>

      <section className="mt-8 min-w-0 xl:mt-0">
        <h3 className="mb-1.5 font-mono text-meta uppercase tracking-kicker text-cat-hoops">Roster</h3>
        {!roster ? (
          <p className="font-display text-body text-cream-dim">Roster unavailable right now.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap font-mono text-data tabular-nums">
                <thead>
                  <tr className="border-b border-rule/60 text-kicker uppercase tracking-kicker text-cream-dimmer">
                    <th className="w-8 pb-2 text-right font-normal">#</th>
                    <th className="pb-2 pl-2.5 text-left font-normal">Player</th>
                    <th className="px-2 pb-2 text-left font-normal">Pos</th>
                    <th className="px-2 pb-2 text-right font-normal">Ht</th>
                    <th className="px-2 pb-2 text-right font-normal max-sm:hidden">Wt</th>
                    <th className="px-2 pb-2 text-right font-normal">Age</th>
                    <th className="px-2 pb-2 text-right font-normal max-sm:hidden">Exp</th>
                  </tr>
                </thead>
                <tbody>
                  {roster.roster.players.map((p) => (
                    <tr key={p.id} className="border-b border-rule/30">
                      <td className="py-2 text-right text-cream-dimmer">{p.jersey ?? ""}</td>
                      <td className="py-2 pl-2.5 text-left">
                        <Link
                          href={`/hoops/scores/players/${p.id}`}
                          className="font-display text-body text-cream hover:text-cat-hoops"
                          data-kb-item
                        >
                          {p.name}
                        </Link>
                        {p.injury && (
                          <span className="ml-1.5 text-kicker uppercase text-cat-hoops">{p.injury.status}</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-left text-cream-dim">{p.pos ?? ""}</td>
                      <td className="px-2 py-2 text-right text-cream-dim">{p.height ?? ""}</td>
                      <td className="px-2 py-2 text-right text-cream-dim max-sm:hidden">{p.weight ?? ""}</td>
                      <td className="px-2 py-2 text-right text-cream-dim">{p.age ?? ""}</td>
                      <td className="px-2 py-2 text-right text-cream-dim max-sm:hidden">
                        {p.experience === null ? "" : p.experience === 0 ? "R" : p.experience}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {roster.roster.coach && (
              <p className="mt-2 font-mono text-kicker text-cream-dimmer">Head coach: {roster.roster.coach}</p>
            )}
            {roster.heldInjuries > 0 && (
              <p className="mt-1 font-mono text-kicker text-cream-dimmer">
                {roster.heldInjuries === 1 ? "One injury update" : `${roster.heldInjuries} injury updates`} since the
                guarded tip {roster.heldInjuries === 1 ? "is" : "are"} hidden until the 3 AM spoiler window ends.
              </p>
            )}
          </>
        )}
      </section>
      </div>

      <SourceNote fetched={[...sched.fetched, rosterF].map(sourceMeta)} />
    </article>
  );
}
