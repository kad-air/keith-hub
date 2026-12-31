import Link from "next/link";
import type { CSSProperties } from "react";
import { teamChartColor } from "@/lib/hoops/teamColors";
import SideBadge from "./SideBadge";
import type { PlayerBoxLine, TeamBoxScore, TeamTotals } from "@/lib/hoops/scores/types";

/**
 * A REAL box score — one team's full lines off the upstream, starters first.
 * Same visual language as BoxScoreTable.tsx (the simulated one), but its own
 * component: the sim's table is shaped around expected/sampled lines and must
 * stay untouched.
 *
 * Every column is kept at every width and the table scrolls sideways on a
 * phone, with the name column pinned — a real box score is read across, and
 * dropping FT or +/- would lose the line. Names go first-initial below `sm`.
 *
 * `held` (spoiler mode, a synced game): the lines were rebuilt from the
 * play-by-play up to the viewer's moment (lib/hoops/scores/boxAt.ts), which
 * settles every counting stat but not minutes or plus-minus — so those two
 * columns are dropped rather than shown live, and the not-yet-played list
 * reads "Not in yet" rather than DNP.
 */
function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;
  return `${[...parts[0]][0]}. ${parts.slice(1).join(" ")}`;
}

const pm = (v: number | null) => (v == null ? "" : v > 0 ? `+${v}` : String(v));

const HEAD = ["MIN", "PTS", "REB", "AST", "STL", "BLK", "TO", "FG", "3P", "FT", "+/-"];

const HELD_HEAD = HEAD.filter((h) => h !== "MIN" && h !== "+/-");

function cells(p: TeamTotals & { min?: number; plusMinus?: number | null }, held = false): string[] {
  const all = [
    p.min == null ? "" : String(p.min),
    String(p.pts),
    String(p.reb),
    String(p.ast),
    String(p.stl),
    String(p.blk),
    String(p.to),
    `${p.fgm}-${p.fga}`,
    `${p.tpm}-${p.tpa}`,
    `${p.ftm}-${p.fta}`,
    p.plusMinus === undefined ? "" : pm(p.plusMinus),
  ];
  return held ? all.slice(1, -1) : all;
}

const pct = (m: number, a: number) => (a ? `${((m / a) * 100).toFixed(1)}%` : "–");

export default function RealBoxTable({ team, held = false }: { team: TeamBoxScore; held?: boolean }) {
  const head = held ? HELD_HEAD : HEAD;
  const ptsCol = head.indexOf("PTS");
  const played = team.players.filter((p) => !p.dnp);
  const dnp = team.players.filter((p) => p.dnp);
  const firstBench = played.findIndex((p) => !p.starter);

  const row = (p: PlayerBoxLine, i: number) => (
    <tr
      key={p.id || p.name}
      className={`border-b border-rule/40 ${i === firstBench && i > 0 ? "border-t border-t-rule" : ""}`}
    >
      <td className="sticky left-0 whitespace-nowrap bg-ink py-2 pr-3 text-left font-display text-body text-cream">
        {/* The real player page (bio, game log) — same upstream, same guard. */}
        {p.id ? (
          <Link href={`/hoops/scores/players/${p.id}`} className="hover:text-cat-hoops">
            <span className="sm:hidden">{shortName(p.name)}</span>
            <span className="max-sm:hidden">{p.name}</span>
          </Link>
        ) : (
          <>
            <span className="sm:hidden">{shortName(p.name)}</span>
            <span className="max-sm:hidden">{p.name}</span>
          </>
        )}
        {p.starter && <span className="ml-1.5 font-mono text-kicker text-cream-dimmer">S</span>}
        {p.ejected && <span className="ml-1.5 font-mono text-kicker text-cat-hoops">EJ</span>}
      </td>
      {cells(p, held).map((c, j) => (
        <td
          key={j}
          className={`px-2 py-2 text-right font-mono text-data ${j === ptsCol ? "font-medium text-cream" : "text-cream-dim"}`}
        >
          {c}
        </td>
      ))}
    </tr>
  );

  return (
    <section className="mt-7">
      <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-xl text-cream">
        <span
          aria-hidden
          className="hoops-team h-4 w-[3px] shrink-0 rounded-full"
          style={{ "--team": teamChartColor(team.tri), backgroundColor: "var(--team-c)" } as CSSProperties}
        />
        <Link href={`/hoops/scores/teams/${team.tri.toLowerCase()}`} className="hover:text-cat-hoops">
          <span className="font-mono text-meta text-cat-hoops">{team.tri}</span> {team.name}
        </Link>
        <SideBadge side={team.homeAway} />
      </h3>
      <div className="mt-2.5 overflow-x-auto">
        <table className="w-full whitespace-nowrap font-mono tabular-nums">
          <thead>
            <tr className="border-b border-rule/60 text-kicker uppercase tracking-kicker text-cream-dimmer">
              <th className="sticky left-0 bg-ink pb-2 pr-3 text-left font-normal">Player</th>
              {head.map((h) => (
                <th key={h} className="px-2 pb-2 text-right font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {played.map(row)}
            <tr className="border-b-2 border-rule">
              <td className="sticky left-0 bg-ink py-2 pr-3 text-left text-kicker uppercase tracking-kicker text-cream-dim">
                Team
              </td>
              {cells({ ...team.totals, min: undefined, plusMinus: undefined }, held).map((c, j) => (
                <td key={j} className="px-2 py-2 text-right text-data font-medium text-cream">
                  {c}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 font-mono text-meta text-cream-dim">
        FG {pct(team.totals.fgm, team.totals.fga)} · 3P {pct(team.totals.tpm, team.totals.tpa)} · FT{" "}
        {pct(team.totals.ftm, team.totals.fta)} · {team.totals.oreb} off reb · {team.totals.pf} fouls
      </p>
      {dnp.length > 0 && (
        <p className="mt-1 font-mono text-kicker text-cream-dim">
          {held ? "Not in yet" : "DNP"}: {dnp.map((p) => (p.dnpReason ? `${p.name} (${p.dnpReason.toLowerCase()})` : p.name)).join(", ")}
        </p>
      )}
    </section>
  );
}
