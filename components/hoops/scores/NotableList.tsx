import Link from "next/link";
import { NOTABLE_RULES } from "@/lib/hoops/scores/notable";
import type { NotableLine } from "@/lib/hoops/scores/types";

/** Standout lines from the day's finished games, best first. Finite: it is
 *  one day's games, so it ends. */
export default function NotableList({
  lines,
  missing,
  title = "Notable",
}: {
  lines: NotableLine[];
  missing: number;
  title?: string;
}) {
  return (
    <section className="mt-8">
      <h3 className="font-mono text-meta uppercase tracking-kicker text-cat-hoops">{title}</h3>
      {lines.length === 0 ? (
        <p className="mt-2 font-display text-body text-cream-dim">Nothing over the bar.</p>
      ) : (
        <ol className="mt-3 grid gap-2.5 lg:grid-cols-2">
          {lines.map((n) => {
            const p = n.line;
            return (
              <li
                key={`${n.gameId}-${n.playerId}`}
                className="border border-rule/50 bg-ink-raised/20 transition-colors hover:border-cat-hoops/40 hover:bg-ink-raised/60"
              >
                <Link href={n.href} className="block px-3.5 py-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span className="min-w-0 font-display text-body font-medium text-cream">
                      {n.name}{" "}
                      <span className="font-mono text-kicker font-normal text-cream-dim">
                        {n.tri} {n.home ? "vs" : "@"} {n.opp}
                      </span>
                    </span>
                    <span className="font-mono text-kicker uppercase tracking-kicker text-cat-hoops">
                      {n.reasons.join(" · ")}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-data font-medium tabular-nums text-cream">
                    {p.pts} pts · {p.reb} reb · {p.ast} ast
                    {p.stl >= 3 ? ` · ${p.stl} stl` : ""}
                    {p.blk >= 3 ? ` · ${p.blk} blk` : ""}
                  </p>
                  <p className="mt-0.5 font-mono text-kicker tabular-nums text-cream-dim">
                    {p.stl} stl · {p.blk} blk · {p.fgm}-{p.fga} fg · {p.tpm}-{p.tpa} 3p · {p.min} min
                  </p>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-3 font-mono text-kicker text-cream-dimmer">
        The bar: {NOTABLE_RULES.join(", ")}. Finished games only.
        {missing > 0 && ` ${missing} box score${missing === 1 ? "" : "s"} couldn't be loaded.`}
      </p>
    </section>
  );
}
