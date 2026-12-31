import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import HoopsNav from "@/components/hoops/HoopsNav";
import { SourceNote } from "@/components/hoops/scores/SourceNote";
import { getStandings, sourceMeta } from "@/lib/hoops/scores/data";
import { teamChartColor } from "@/lib/hoops/teamColors";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hoops · Standings — hub" };

/**
 * Real standings by conference, off the same live upstream as /hoops/scores
 * (not the hoops-sim bundle). Order is the source's playoff seed, which
 * carries the tiebreakers. A rule under 6th and 10th marks the play-in.
 * Each team links to its page (/hoops/scores/teams/<tri>).
 *
 * Not spoiler-guarded: the records are the source's own and include last
 * night's results. The team pages compute their records from unguarded games.
 */
export default async function HoopsStandingsPage() {
  const st = await getStandings();
  const cols = ["W", "L", "PCT", "GB", "L10", "STRK"];
  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[1180px] 2xl:max-w-[1400px]">
      <HoopsNav area="scores" active="standings" />
      {st.data?.season && (
        <p className="mb-4 font-mono text-kicker uppercase tracking-kicker text-cream-dim">
          {st.data.season} · <Link href="/hoops/scores" className="text-cat-hoops hover:text-cream">Scores</Link>
        </p>
      )}
      {!st.data ? (
        <p className="font-display text-body text-cream-dim">Standings unavailable right now.</p>
      ) : (
        // Desktop (lg+): the two conferences side by side.
        <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">
          {st.data.conferences.map((c) => (
            <section key={c.name} className="min-w-0">
              <h3 className="mb-2.5 font-mono text-meta uppercase tracking-kicker text-cat-hoops">{c.name}</h3>
              <div className="overflow-x-auto">
              <table className="w-full font-mono text-data tabular-nums lg:whitespace-nowrap">
                <thead>
                  <tr className="border-b border-rule/60 text-kicker uppercase tracking-kicker text-cream-dimmer">
                    <th className="w-7 pb-2 text-right font-normal">#</th>
                    <th className="pb-2 pl-2 text-left font-normal">Team</th>
                    {cols.map((h) => (
                      <th key={h} className="px-1.5 pb-2 text-right font-normal">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((r, i) => (
                    <tr
                      key={r.tri}
                      className={`border-b ${i === 5 || i === 9 ? "border-rule" : "border-rule/30"}`}
                    >
                      <td className="py-2 text-right text-cream-dimmer">{i + 1}</td>
                      <td className="whitespace-nowrap py-2 pl-2 text-left">
                        <Link href={`/hoops/scores/teams/${r.tri.toLowerCase()}`} className="group inline-flex items-center" data-kb-item>
                          <span
                            aria-hidden
                            className="hoops-team mr-1.5 inline-block h-2 w-2 shrink-0 rounded-full"
                            style={{ "--team": teamChartColor(r.tri), backgroundColor: "var(--team-c)" } as CSSProperties}
                          />
                          <span className="text-cream group-hover:text-cat-hoops">{r.tri}</span>
                          <span className="ml-1.5 font-display text-body text-cream-dim max-sm:hidden">
                            {r.name}
                          </span>
                        </Link>
                      </td>
                      <td className="px-1.5 py-2 text-right text-cream">{r.wins}</td>
                      <td className="px-1.5 py-2 text-right text-cream">{r.losses}</td>
                      <td className="px-1.5 py-2 text-right text-cream-dim">{r.pct}</td>
                      <td className="px-1.5 py-2 text-right text-cream-dim">{r.gb}</td>
                      <td className="px-1.5 py-2 text-right text-cream-dim">{r.l10}</td>
                      <td className="px-1.5 py-2 text-right text-cream-dim">{r.streak}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </section>
          ))}
        </div>
      )}
      {st.data && (
        <p className="mt-3 font-mono text-kicker text-cream-dimmer">
          Rules under 6th and 10th: 1–6 go straight to the playoffs, 7–10 to the play-in.
        </p>
      )}
      <SourceNote fetched={[sourceMeta(st)]} />
    </article>
  );
}
