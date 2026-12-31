"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { gameSlug, tvLabel } from "@/lib/hoops/scores/parse";
import { periodLabels, statusLabel } from "@/lib/hoops/scores/format";
import { behindLabel, protectedStatus } from "@/lib/hoops/scores/spoiler";
import { teamChartColor } from "@/lib/hoops/teamColors";
import { useLiveGame, useSpoiler } from "./LiveProvider";
import { useViewerTz } from "./ViewerTz";
import SideBadge from "./SideBadge";
import SpoilerPanel from "./SpoilerPanel";
import { HoldBar, useLongPress } from "./useLongPress";
import type { Game, LiveGame, TeamLine } from "@/lib/hoops/scores/types";

/**
 * One game as an editorial scoreboard card: status line (tip time in the
 * viewer's zone, live clock, or Final) with the network on the right, then
 * away/home rows with a team-color bar, team name, tri/record, and large
 * tabular total score. On the daily slate (`variant="card"`), quarter columns
 * are omitted so names and scores stay spacious and legible; the whole card
 * links to the box score. On the game page (`variant="hero"`), the card is a
 * non-link scoreboard hero that includes the full quarter-by-quarter line score.
 *
 * Renders the server's Game until a LiveProvider tick carries a fresher copy
 * (clock, totals, state — see lib/hoops/scores/live.ts); a live game also
 * prints its last play. Without a provider it is just the server's card.
 *
 * Spoiler mode (`protect`: today's games, and last night's until 3 AM —
 * lib/hoops/scores/spoiler.ts, dates.ts isGuardedDate): a
 * started game is VEILED until the viewer says otherwise — teams, clock and
 * quarter only, no scores, quarters, records or last play. Hold the card
 * (the feed's Clear-Above gesture, same bar) to reveal it; tap it and the
 * options unfold INSIDE the card (SpoilerPanel) — hold-to-reveal again, or
 * "I'm at <quarter> <time>", after which the card shows the score as of that
 * moment and follows the play-by-play from there (`synced`). A synced card's
 * tap unfolds the same panel (which links the game page's box score and
 * play-by-play, both held to the same moment). Inside the card, not a sheet: at the bottom of a long list
 * the controls are found where the game is.
 */
export default function GameCard({
  game: initial,
  date,
  protect = false,
  variant = "card",
}: {
  game: Game;
  date: string;
  protect?: boolean;
  variant?: "card" | "hero";
}) {
  const live = useLiveGame(initial.id);
  const sp = useSpoiler();
  const [open, setOpen] = useState(false);
  const isHero = variant === "hero";

  const entry = protect ? sp.spoiler[initial.id] : undefined;
  const guarded = protect && initial.state !== "pre";
  // A synced view that has reached the final is the whole game — open it
  // (the provider promotes the entry to revealed on the same tick).
  const mode: "open" | "synced" | "veiled" = !guarded
    ? "open"
    : entry?.mode === "synced"
      ? live?.moment
        ? live.moment.final
          ? "open"
          : "synced"
        : "veiled"
      : entry?.mode === "revealed" && live && !live.veiled && (!live.moment || live.moment.final)
        ? "open"
        : "veiled";

  const game = live?.game ?? initial;
  const hold = useLongPress(() => sp.reveal(initial.id, date), mode === "veiled");
  const pad = isHero ? "p-4" : "px-3.5 py-3";

  if (mode === "open") {
    if (isHero) {
      return (
        <div className={`border border-rule/60 bg-ink-raised/25 ${pad}`}>
          <CardBody game={game} live={live} isHero />
        </div>
      );
    }
    return (
      <Link
        href={`/hoops/scores/${date}/${gameSlug(game)}`}
        className={`block border border-rule/60 bg-ink-raised/25 ${pad} transition-colors hover:border-cat-hoops/40 hover:bg-ink-raised/60`}
      >
        <CardBody game={game} live={live} />
      </Link>
    );
  }

  const offsetMs = entry?.mode === "synced" ? entry.offsetMs : 0;
  return (
    <div
      className={`relative border bg-ink-raised/25 ${pad} transition-colors ${open ? "border-cat-hoops/60" : "border-rule/60 hover:border-cat-hoops/40"}`}
      style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" }}
    >
      {mode === "veiled" && <HoldBar holding={hold.holding} />}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${game.away.tri} at ${game.home.tri}: ${mode === "veiled" ? "score hidden — hold to reveal, tap for options" : "synced view — tap for options"}`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
        {...hold.handlers}
        style={{ touchAction: "pan-y" }}
        className="cursor-pointer text-left focus:outline-none focus-visible:text-cream"
      >
        {mode === "veiled" ? (
          <VeiledBody
            game={game}
            isHero={isHero}
            hint={open ? "hold to reveal · tap to fold" : "hold to reveal · tap for options"}
          />
        ) : (
          <CardBody game={game} live={live} isHero={isHero} kicker={`synced · ${behindLabel(offsetMs)}`} />
        )}
      </div>
      {open && (
        <SpoilerPanel game={game} date={date} mode={mode} offsetMs={offsetMs} onDone={() => setOpen(false)} />
      )}
    </div>
  );
}

function teamBar(tri: string, faded: boolean) {
  return (
    <span
      aria-hidden
      className={`hoops-team h-8 w-[3px] shrink-0 rounded-full ${faded ? "opacity-40" : "opacity-90"}`}
      style={{ "--team": teamChartColor(tri), backgroundColor: "var(--team-c)" } as CSSProperties}
    />
  );
}

/** The ordinary card (or hero scoreboard on the game page). */
function CardBody({
  game,
  live,
  kicker,
  isHero = false,
}: {
  game: Game;
  live: LiveGame | null;
  kicker?: string;
  isHero?: boolean;
}) {
  const tz = useViewerTz();
  const n = Math.max(game.away.linescore.length, game.home.linescore.length);
  const started = game.state !== "pre" && n > 0;
  const labels = started ? periodLabels(n) : [];
  const inProgress = game.state === "in";
  const isFinal = game.state === "post";

  const teamRow = (t: TeamLine, side: "away" | "home") => {
    const won = isFinal && t.winner;
    const lost = isFinal && !t.winner;
    return (
      <div className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
        <div className="flex min-w-0 items-center gap-2.5">
          {teamBar(t.tri, lost)}
          <div className="min-w-0">
            <p
              className={`font-display leading-tight ${isHero ? "text-body sm:text-[1.05rem]" : "text-body"} ${
                lost ? "text-cream-dim" : "font-medium text-cream"
              }`}
            >
              {isHero ? (
                <>
                  <span className="max-sm:hidden">{t.name}</span>
                  <span className="sm:hidden">{t.nickname || t.name}</span>
                </>
              ) : (
                t.nickname || t.name
              )}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-kicker tabular-nums text-cream-dim">
              <SideBadge side={side} />
              <span>
                {t.tri}
                {t.record && <span className="text-cream-dimmer"> · {t.record}</span>}
              </span>
            </p>
          </div>
        </div>
        {t.score !== null && (
          <span
            className={`shrink-0 font-mono tabular-nums ${
              isHero ? "text-[1.75rem] leading-none sm:text-[2rem]" : "text-score"
            } ${won || !isFinal ? "font-medium text-cream" : "text-cream-dim"}`}
          >
            {t.score}
          </span>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="flex items-baseline justify-between gap-2 font-mono text-kicker uppercase tracking-kicker">
        <span className={inProgress ? "text-cat-hoops" : "text-cream-dim"}>
          {inProgress && <span aria-hidden>● </span>}
          {statusLabel(game, tz)}
          {kicker && <span className="text-cream-dim"> · {kicker}</span>}
        </span>
        <span className="min-w-0 text-right text-cream-dimmer">{tvLabel(game.tv)}</span>
      </div>
      {(game.note || game.series) && (
        <p className="mt-1 font-mono text-kicker text-cream-dim">
          {[game.note, game.series].filter(Boolean).join(" · ")}
        </p>
      )}
      <div className="mt-2.5 divide-y divide-rule/25">
        {teamRow(game.away, "away")}
        {teamRow(game.home, "home")}
      </div>
      {/* The play's text only: its clock is the clock in the status line
          above (the status and the last play come off the same read), and
          printing it twice read as two clocks. */}
      {inProgress && live?.lastPlay && (
        <p className="mt-2.5 line-clamp-2 border-t border-rule/40 pt-2 font-display text-meta leading-snug text-cream-dim">
          {live.lastPlay.text}
        </p>
      )}
      {isHero && started && (
        <div className="mt-3.5 overflow-x-auto border-t border-rule/50 pt-3">
          <table className="w-full whitespace-nowrap font-mono text-data tabular-nums">
            <thead>
              <tr className="text-kicker uppercase text-cream-dimmer">
                <th className="pb-1 text-left font-normal" />
                {labels.map((l) => (
                  <th key={l} className="px-2 pb-1 text-right font-normal">
                    {l}
                  </th>
                ))}
                <th className="pb-1 pl-3 text-right font-normal">T</th>
              </tr>
            </thead>
            <tbody>
              {([[game.away, "away"], [game.home, "home"]] as const).map(([t, side]) => {
                const won = isFinal && t.winner;
                return (
                  <tr key={t.tri} className={won ? "text-cream" : "text-cream-dim"}>
                    <td className="py-1 pr-3 text-left font-medium">
                      {t.tri}
                      <span
                        className={`ml-1.5 text-kicker font-normal uppercase tracking-kicker ${
                          side === "home" ? "text-cream-dim" : "text-cream-dimmer"
                        }`}
                      >
                        {side}
                      </span>
                    </td>
                    {labels.map((_, i) => (
                      <td key={i} className="px-2 py-1 text-right text-cream-dim">
                        {t.linescore[i] ?? ""}
                      </td>
                    ))}
                    <td className={`py-1 pl-3 text-right ${won ? "font-medium text-cream" : "text-cream-dim"}`}>
                      {t.score ?? ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** The veiled card: the clock and quarter, the two teams, and how to see
 *  more. Nothing that could spoil — no score, quarters, record or play. */
function VeiledBody({ game, hint, isHero = false }: { game: Game; hint: string; isHero?: boolean }) {
  const inProgress = game.state === "in";
  return (
    <>
      <div className="flex items-baseline justify-between gap-2 font-mono text-kicker uppercase tracking-kicker">
        <span className={inProgress ? "text-cat-hoops" : "text-cream-dim"}>
          {inProgress && <span aria-hidden>● </span>}
          {protectedStatus(game)}
        </span>
        <span className="min-w-0 text-right text-cream-dimmer">{tvLabel(game.tv)}</span>
      </div>
      {game.note && <p className="mt-1 font-mono text-kicker text-cream-dim">{game.note}</p>}
      <div className="mt-2.5 divide-y divide-rule/25">
        {([[game.away, "away"], [game.home, "home"]] as const).map(([t, side]) => (
          <div key={t.tri} className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
            <div className="flex min-w-0 items-center gap-2.5">
              {teamBar(t.tri, false)}
              <div className="min-w-0">
                <p className={`font-display leading-tight text-cream ${isHero ? "text-body sm:text-[1.05rem]" : "text-body"}`}>
                  {isHero ? (
                    <>
                      <span className="max-sm:hidden">{t.name}</span>
                      <span className="sm:hidden">{t.nickname || t.name}</span>
                    </>
                  ) : (
                    t.nickname || t.name
                  )}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-kicker tabular-nums text-cream-dim">
                  <SideBadge side={side} />
                  <span>{t.tri}</span>
                </p>
              </div>
            </div>
            <span className="shrink-0 font-mono text-score text-cream-dimmer" aria-hidden>
              ··
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2.5 border-t border-rule/40 pt-2 font-mono text-kicker uppercase tracking-kicker text-cream-dim">
        Score hidden · {hint}
      </p>
    </>
  );
}
