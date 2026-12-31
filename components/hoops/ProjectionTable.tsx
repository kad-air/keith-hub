import Link from "next/link";
import { FRANCHISES } from "@/lib/hoops/nba-franchises";
import {
  conferencePaceTable,
  conferenceTable,
  fmtPaceDelta,
  fmtPaceRecord,
  fmtPct,
  fmtProjRecord,
  fmtWinPct,
  fmtWinRange,
  paceProjection,
  simVsPace,
} from "@/lib/hoops/projections";
import type { ProjectionModel } from "@/lib/hoops/projections";
import type { RawProjectionTeam } from "@/lib/hoops/types";

/**
 * One conference of the rest-of-season projection, in the order
 * lib/hoops/projections.ts decides (projected wins descending for Sim; raw win
 * pace descending for Record pace — the gate asserts the same functions, so the
 * page and the check cannot disagree).
 * Dense monospace, the /hoops/scores/standings shape, so the two tables read as a
 * pair one tab apart. Below `sm` the three deep-playoff columns fold away:
 * short columns fit a 280px cover screen, ten do not.
 */
export default function ProjectionTable({
  conference,
  rows,
  model = "sim",
}: {
  conference: "East" | "West";
  rows: readonly RawProjectionTeam[];
  model?: ProjectionModel;
}) {
  const table = model === "pace" ? conferencePaceTable(rows, conference) : conferenceTable(rows, conference);
  return (
    <section>
      <h3 className="mb-2.5 font-mono text-meta uppercase tracking-kicker text-cat-hoops">{conference}</h3>
      <div className="overflow-x-auto">
        {model === "pace" ? (
          <table className="w-full font-mono text-data tabular-nums 2xl:whitespace-nowrap">
            <thead>
              <tr className="border-b border-rule/60 text-kicker uppercase tracking-kicker text-cream-dimmer">
                <th className="w-7 pb-2 text-right font-normal">#</th>
                <th className="pb-2 pl-2 text-left font-normal">Team</th>
                <th className="px-1.5 pb-2 text-right font-normal">W-L</th>
                <th className="px-1.5 pb-2 text-right font-normal">Win%</th>
                <th className="px-1.5 pb-2 text-right font-normal">Pace</th>
                <th className="px-1.5 pb-2 text-right font-normal">Sim</th>
                <th className="px-1.5 pb-2 text-right font-normal">vs Pace</th>
              </tr>
            </thead>
            <tbody>
              {table.map((r, i) => {
                const pace = paceProjection(r);
                const gap = simVsPace(r);
                return (
                  <tr
                    key={r.team}
                    className={`border-b ${i === 5 || i === 9 ? "border-rule" : "border-rule/30"}`}
                  >
                    <td className="py-2 text-right text-cream-dimmer">{i + 1}</td>
                    <td className="whitespace-nowrap py-2 pl-2 text-left">
                      <Link href={`/hoops/sim/teams/${r.team}`} className="text-cream hover:text-cat-hoops">
                        {r.team}
                      </Link>
                      <span className="ml-1.5 font-display text-body text-cream-dim max-sm:hidden">
                        {FRANCHISES[r.team]?.name ?? ""}
                      </span>
                    </td>
                    <td className="px-1.5 py-2 text-right text-cream-dim">
                      {r.wins}-{r.losses}
                    </td>
                    <td className="px-1.5 py-2 text-right text-cream-dim">{fmtWinPct(pace?.winPct ?? null)}</td>
                    <td className="px-1.5 py-2 text-right text-cream">{fmtPaceRecord(r)}</td>
                    <td className="px-1.5 py-2 text-right text-cream-dim">{fmtProjRecord(r)}</td>
                    <td
                      className={`px-1.5 py-2 text-right ${
                        gap != null && Math.abs(gap) >= 5 ? "text-cat-hoops" : "text-cream-dimmer"
                      }`}
                    >
                      {fmtPaceDelta(gap)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full font-mono text-data tabular-nums 2xl:whitespace-nowrap">
            <thead>
              <tr className="border-b border-rule/60 text-kicker uppercase tracking-kicker text-cream-dimmer">
                <th className="w-7 pb-2 text-right font-normal">#</th>
                <th className="pb-2 pl-2 text-left font-normal">Team</th>
                <th className="px-1.5 pb-2 text-right font-normal">W-L</th>
                <th className="px-1.5 pb-2 text-right font-normal">Proj</th>
                <th className="px-1.5 pb-2 text-right font-normal max-sm:hidden">vs Pace</th>
                <th className="px-1.5 pb-2 text-right font-normal">80%</th>
                <th className="px-1.5 pb-2 text-right font-normal">Playoffs</th>
                <th className="px-1.5 pb-2 text-right font-normal max-sm:hidden">Play-in</th>
                <th className="px-1.5 pb-2 text-right font-normal max-sm:hidden">Conf F</th>
                <th className="px-1.5 pb-2 text-right font-normal max-sm:hidden">Finals</th>
                <th className="px-1.5 pb-2 text-right font-normal">Title</th>
              </tr>
            </thead>
            <tbody>
              {table.map((r, i) => {
                const gap = simVsPace(r);
                return (
                  <tr
                    key={r.team}
                    className={`border-b ${i === 5 || i === 9 ? "border-rule" : "border-rule/30"}`}
                  >
                    <td className="py-2 text-right text-cream-dimmer">{i + 1}</td>
                    <td className="whitespace-nowrap py-2 pl-2 text-left">
                      <Link href={`/hoops/sim/teams/${r.team}`} className="text-cream hover:text-cat-hoops">
                        {r.team}
                      </Link>
                      <span className="ml-1.5 font-display text-body text-cream-dim max-sm:hidden">
                        {FRANCHISES[r.team]?.name ?? ""}
                      </span>
                    </td>
                    <td className="px-1.5 py-2 text-right text-cream-dim">
                      {r.wins}-{r.losses}
                    </td>
                    <td className="px-1.5 py-2 text-right text-cream">{fmtProjRecord(r)}</td>
                    <td
                      className={`px-1.5 py-2 text-right max-sm:hidden ${
                        gap != null && Math.abs(gap) >= 5 ? "text-cat-hoops" : "text-cream-dimmer"
                      }`}
                    >
                      {fmtPaceDelta(gap)}
                    </td>
                    <td className="px-1.5 py-2 text-right text-cream-dim">{fmtWinRange(r)}</td>
                    <td className="px-1.5 py-2 text-right text-cream">{fmtPct(r.playoff_pct)}</td>
                    <td className="px-1.5 py-2 text-right text-cream-dim max-sm:hidden">{fmtPct(r.playin_pct)}</td>
                    <td className="px-1.5 py-2 text-right text-cream-dim max-sm:hidden">{fmtPct(r.conf_finals_pct)}</td>
                    <td className="px-1.5 py-2 text-right text-cream-dim max-sm:hidden">{fmtPct(r.finals_pct)}</td>
                    <td className={`px-1.5 py-2 text-right ${r.title_pct >= 0.1 ? "text-cat-hoops" : "text-cream-dim"}`}>
                      {fmtPct(r.title_pct)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
