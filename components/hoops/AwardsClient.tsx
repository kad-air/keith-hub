"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import NotesDrawer from "@/components/hoops/NotesDrawer";
import {
  ALL_NBA_MIN_GAMES,
  DEFAULT_AWARDS_VIEW,
  projectAllNba,
  projectAllStar,
} from "@/lib/hoops/awards";
import type { AwardPlayer, AwardsView, ConferenceAllStars } from "@/lib/hoops/awards";
import {
  DEFAULT_PLAYER_BASIS,
  replacementLevelsOf,
  seasonLabelFromStartYear,
} from "@/lib/hoops/playervalue";
import type { PlayerBasis } from "@/lib/hoops/playervalue";
import type { HoopsMeta } from "@/lib/hoops/queries";
import { fmtSigned } from "@/lib/hoops/rating";
import type { Conference, PlayerRow } from "@/lib/hoops/types";

interface Props {
  rows: PlayerRow[];
  teamConferences: Record<string, Conference>;
  meta: HoopsMeta;
  initialView?: AwardsView;
  initialBasis?: PlayerBasis;
}

function viewBlurb(view: AwardsView, basis: PlayerBasis): string {
  if (view === "all_nba") {
    return basis === "per_game"
      ? "Positionless First, Second, and Third Teams by per-game impact — holds aside the 65-game rule."
      : "Positionless First, Second, and Third Teams on season value above replacement (65-game rule applied).";
  }
  return basis === "per_game"
    ? "Positionless 12-man East and West rosters by per-game impact — holds aside missed games."
    : "Positionless 12-man East and West rosters (5 starters + 7 reserves) on season value above replacement.";
}

function fmtBoxSummary(ap: AwardPlayer): string {
  const p = ap.player;
  const bits: string[] = [];
  if (p.ppg != null && p.rpg != null && p.apg != null) {
    bits.push(`${p.ppg.toFixed(1)} / ${p.rpg.toFixed(1)} / ${p.apg.toFixed(1)}`);
  }
  if (p.tsPct != null) bits.push(`${p.tsPct.toFixed(1)}% TS`);
  if (p.mpg != null) bits.push(`${p.mpg.toFixed(1)} mpg`);
  return bits.join(" · ");
}

function gpLabel(ap: AwardPlayer): string {
  const p = ap.player;
  if (p.gp != null && p.teamGp != null) return `${p.gp}/${p.teamGp}`;
  if (p.gp != null) return `${p.gp}`;
  return "0";
}

export default function AwardsClient({
  rows,
  teamConferences,
  meta,
  initialView = DEFAULT_AWARDS_VIEW,
  initialBasis = DEFAULT_PLAYER_BASIS,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [view, setView] = useState<AwardsView>(initialView);
  const [basis, setBasis] = useState<PlayerBasis>(initialBasis);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");

  const hasMvpBundle = useMemo(() => rows.some((r) => r.mvp != null), [rows]);
  const activeBasis: PlayerBasis = hasMvpBundle ? basis : "season";
  const levels = useMemo(
    () => replacementLevelsOf(meta.replacementPer36, meta.replacementTiltPer36),
    [meta.replacementPer36, meta.replacementTiltPer36],
  );

  const allNba = useMemo(
    () => projectAllNba(rows, teamConferences, levels, activeBasis, meta.mvpMeta),
    [rows, teamConferences, levels, activeBasis, meta.mvpMeta],
  );
  const allStar = useMemo(
    () => projectAllStar(rows, teamConferences, levels, activeBasis, meta.mvpMeta),
    [rows, teamConferences, levels, activeBasis, meta.mvpMeta],
  );

  const syncUrl = useCallback(
    (next: { view?: AwardsView; basis?: PlayerBasis }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next.view !== undefined) {
        if (next.view === "all_star") params.set("view", "all_star");
        else params.delete("view");
      }
      if (next.basis !== undefined) {
        if (next.basis === "per_game") params.set("basis", "per_game");
        else params.delete("basis");
      }
      const qs = params.toString();
      router.replace(qs ? `/hoops/sim/awards?${qs}` : "/hoops/sim/awards", { scroll: false });
    },
    [router, searchParams],
  );

  const pickView = useCallback(
    (v: AwardsView) => {
      setView(v);
      syncUrl({ view: v });
      setStatusAnnouncement(v === "all_nba" ? "Showing All-NBA projections" : "Showing All-Star projections");
    },
    [syncUrl],
  );

  const pickBasis = useCallback(
    (b: PlayerBasis) => {
      setBasis(b);
      syncUrl({ basis: b });
      setStatusAnnouncement(
        b === "per_game"
          ? "Showing per-game projections, holding aside injuries"
          : "Showing season projections per team game",
      );
    },
    [syncUrl],
  );

  const mvpMeta = meta.mvpMeta;
  const seasonText = mvpMeta
    ? seasonLabelFromStartYear(mvpMeta.season_start_year)
    : meta.seasonStartYear
      ? seasonLabelFromStartYear(meta.seasonStartYear)
      : "Current";
  const asOfDate = (mvpMeta?.as_of ?? meta.valueAsOf).slice(0, 10);

  return (
    <>
      <p role="status" className="sr-only">
        {statusAnnouncement}
      </p>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
        <div className="flex flex-1 gap-2" role="group" aria-label="Awards view">
          {(
            [
              ["all_nba", "All-NBA"],
              ["all_star", "All-Star"],
            ] as const
          ).map(([v, label]) => {
            const selected = v === view;
            return (
              <button
                key={v}
                type="button"
                onClick={() => pickView(v)}
                aria-pressed={selected}
                className={`relative flex-1 whitespace-nowrap border px-3 py-2 font-mono text-kicker uppercase tracking-kicker transition-colors focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cat-hoops sm:text-meta ${
                  selected
                    ? "border-cat-hoops/80 bg-cat-hoops/10 text-cat-hoops after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-cat-hoops"
                    : "border-rule/60 text-cream-dim hover:border-cat-hoops/40 hover:text-cream"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {hasMvpBundle && (
          <div className="flex shrink-0" role="group" aria-label="Value scale">
            {(
              [
                ["season", "Season"],
                ["per_game", "Per game"],
              ] as const
            ).map(([b, label], idx) => {
              const selected = b === activeBasis;
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => pickBasis(b)}
                  aria-pressed={selected}
                  className={`relative flex-1 whitespace-nowrap border px-3 py-2 font-mono text-kicker uppercase tracking-kicker transition-colors focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cat-hoops sm:flex-initial sm:text-meta ${
                    idx > 0 ? "-ml-px" : ""
                  } ${
                    selected
                      ? "z-[1] border-cat-hoops/80 bg-cat-hoops/10 text-cat-hoops after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-cat-hoops"
                      : "border-rule/60 text-cream-dim hover:border-cat-hoops/40 hover:text-cream"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <p className="mt-3 border-l-2 border-cat-hoops/50 pl-3 text-body text-cream-dim">
        {viewBlurb(view, activeBasis)}
      </p>

      <NotesDrawer
        className="mt-2 border-l-2 border-rule/60 pl-3"
        label="Notes & rules"
        summaryMeta={`${seasonText} season as of ${asOfDate}`}
      >
        <p>
          Both lists come straight off the same {seasonText} value model on{" "}
          <Link href="/hoops/sim/players" className="underline hover:text-cream-dim">
            Players
          </Link>{" "}
          (no separate awards formula).
        </p>
        <p>
          <strong>All-NBA:</strong> Positionless First, Second, and Third Teams (15 total). Under
          the CBA {ALL_NBA_MIN_GAMES}-game minimum, players who have missed more than 17 games are
          excluded in Season mode; players near the line show their current 82-game pace.
        </p>
        <p>
          <strong>All-Star:</strong> Positionless 12-man East and West rosters (5 starters + 7
          reserves per conference). Switch to <strong>Per game</strong> to hold aside injuries and
          the 65-game rule.
        </p>
      </NotesDrawer>

      {view === "all_nba" ? (
        <div className="mt-6 space-y-8">
          <AllNbaSection
            title="First Team"
            players={allNba.firstTeam}
            startRank={1}
            basis={activeBasis}
          />
          <AllNbaSection
            title="Second Team"
            players={allNba.secondTeam}
            startRank={6}
            basis={activeBasis}
          />
          <AllNbaSection
            title="Third Team"
            players={allNba.thirdTeam}
            startRank={11}
            basis={activeBasis}
          />
          {allNba.bubble.length > 0 && (
            <AllNbaSection
              title="On the bubble"
              players={allNba.bubble}
              startRank={16}
              basis={activeBasis}
              muted
            />
          )}
          {allNba.injuryWatch.length > 0 && (
            <section>
              <h2 className="font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
                Injury watch · off 65-game pace
              </h2>
              <ol className="mt-2 border-t border-rule/60">
                {allNba.injuryWatch.map((ap) => {
                  const elig = ap.eligibility!;
                  const status = !elig.mathematicallyEligible
                    ? "out of 65g"
                    : `${elig.paceGp}g pace · ${elig.missesRemaining} left`;
                  return (
                    <li key={ap.player.athlete_id}>
                      <Link
                        href={`/hoops/sim/players/${ap.player.athlete_id}`}
                        data-kb-item
                        className="flex items-baseline gap-2 border-b border-rule/40 py-2.5 transition-colors hover:bg-ink-raised/60"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-display text-sm text-cream-dim sm:text-body">
                            {ap.player.name}
                          </span>{" "}
                          <span className="font-mono text-kicker uppercase tracking-kicker text-cat-hoops/80">
                            {ap.player.tri}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-kicker text-cream-dimmer">
                          {gpLabel(ap)}
                        </span>
                        <span className="shrink-0 font-mono text-kicker text-cream-dimmer max-sm:hidden">
                          {status}
                        </span>
                        <span className="w-20 shrink-0 text-right font-mono text-data text-cream-dim">
                          {ap.perGameOverall == null ? "—" : `${fmtSigned(ap.perGameOverall, 2)}/g`}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-6">
          <AllStarConferenceBlock title="Eastern Conference" conf={allStar.east} />
          <AllStarConferenceBlock title="Western Conference" conf={allStar.west} />
        </div>
      )}
    </>
  );
}

function AllNbaSection({
  title,
  players,
  startRank,
  basis,
  muted = false,
}: {
  title: string;
  players: AwardPlayer[];
  startRank: number;
  basis: PlayerBasis;
  muted?: boolean;
}) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-2">
        <h2
          className={`font-mono text-kicker uppercase tracking-kicker ${
            muted ? "text-cream-dimmer" : "text-cat-hoops"
          }`}
        >
          {title}
        </h2>
      </div>
      <ol className="mt-2">
        <li className="flex items-baseline gap-1.5 border-b border-rule/60 pb-1.5 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer sm:gap-2">
          <span className="w-6 shrink-0 text-right">#</span>
          <span className="flex-1">Player</span>
          <span className="w-14 text-right">GP</span>
          <span className="w-14 text-right max-sm:hidden">Off</span>
          <span className="w-14 text-right max-sm:hidden">Def</span>
          <span className="w-16 text-right text-cat-hoops">Overall</span>
          <span className="w-14 text-right max-sm:hidden" title="Season wins added so far">
            Wins
          </span>
        </li>
        {players.map((ap, i) => {
          const p = ap.player;
          const elig = ap.eligibility;
          const showPace =
            basis === "season" && elig != null && elig.paceGp < 68;
          const paceNote = showPace
            ? !elig.mathematicallyEligible
              ? "out of 65g"
              : `${elig.paceGp}g pace · ${elig.missesRemaining} ${
                  elig.missesRemaining === 1 ? "miss" : "misses"
                } left`
            : null;
          const boxLine = fmtBoxSummary(ap);

          return (
            <li key={p.athlete_id}>
              <Link
                href={`/hoops/sim/players/${p.athlete_id}`}
                data-kb-item
                className="block border-b border-rule/40 py-2.5 transition-colors hover:bg-ink-raised/60"
              >
                <span className="flex items-baseline gap-1.5 sm:gap-2">
                  <span className="w-6 shrink-0 text-right font-mono text-kicker text-cream-dimmer">
                    {startRank + i}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                    <span
                      className={`font-display text-sm leading-snug sm:text-body ${
                        muted ? "text-cream-dim" : "text-cream"
                      }`}
                    >
                      {p.name}
                    </span>
                    <span className="shrink-0 font-mono text-kicker uppercase tracking-kicker text-cat-hoops">
                      {p.tri}
                    </span>
                  </span>
                  <span className="w-14 shrink-0 text-right font-mono text-meta text-cream-dim">
                    {gpLabel(ap)}
                  </span>
                  <span className="w-14 shrink-0 text-right font-mono text-data text-cream-dim max-sm:hidden">
                    {p.off == null ? "—" : fmtSigned(p.off, 2)}
                  </span>
                  <span className="w-14 shrink-0 text-right font-mono text-data text-cream-dim max-sm:hidden">
                    {p.def == null ? "—" : fmtSigned(p.def, 2)}
                  </span>
                  <span
                    className={`w-16 shrink-0 text-right font-mono text-data ${
                      muted ? "text-cream-dim" : "font-medium text-cream"
                    }`}
                  >
                    {p.overall == null ? "—" : fmtSigned(p.overall, 2)}
                  </span>
                  <span className="w-14 shrink-0 text-right font-mono text-meta text-cream-dim max-sm:hidden">
                    {p.winsAdded == null ? "—" : `${fmtSigned(p.winsAdded, 1)}W`}
                  </span>
                </span>

                <span className="mt-0.5 block pl-7 font-mono text-kicker text-cream-dimmer sm:pl-8">
                  {p.off != null && p.def != null && (
                    <span className="block sm:hidden">
                      Off {fmtSigned(p.off, 2)} · Def {fmtSigned(p.def, 2)}
                      {p.winsAdded != null && ` · ${fmtSigned(p.winsAdded, 1)}W`}
                    </span>
                  )}
                  <span className="block">
                    {boxLine}
                    {paceNote && (
                      <span className="text-cream-dim">
                        {boxLine ? " · " : ""}
                        {paceNote}
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function AllStarConferenceBlock({
  title,
  conf,
}: {
  title: string;
  conf: ConferenceAllStars;
}) {
  return (
    <div className="space-y-6">
      <h2 className="border-b border-rule/60 pb-2 font-display text-lg text-cream">{title}</h2>
      <AllStarSubgroup title="Starters" players={conf.starters} startRank={1} />
      <AllStarSubgroup title="Reserves" players={conf.reserves} startRank={6} />
      {conf.bubble.length > 0 && (
        <AllStarSubgroup title="On the bubble" players={conf.bubble} startRank={13} muted />
      )}
    </div>
  );
}

function AllStarSubgroup({
  title,
  players,
  startRank,
  muted = false,
}: {
  title: string;
  players: AwardPlayer[];
  startRank: number;
  muted?: boolean;
}) {
  return (
    <section>
      <h3
        className={`font-mono text-kicker uppercase tracking-kicker ${
          muted ? "text-cream-dimmer" : "text-cat-hoops"
        }`}
      >
        {title}
      </h3>
      <ol className="mt-1.5 border-t border-rule/50">
        {players.map((ap, i) => {
          const p = ap.player;
          const boxLine = fmtBoxSummary(ap);
          return (
            <li key={p.athlete_id}>
              <Link
                href={`/hoops/sim/players/${p.athlete_id}`}
                data-kb-item
                className="block border-b border-rule/40 py-2 transition-colors hover:bg-ink-raised/60"
              >
                <span className="flex items-baseline gap-2">
                  <span className="w-6 shrink-0 text-right font-mono text-kicker text-cream-dimmer">
                    {startRank + i}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                    <span
                      className={`font-display text-sm leading-snug sm:text-body ${
                        muted ? "text-cream-dim" : "text-cream"
                      }`}
                    >
                      {p.name}
                    </span>
                    <span className="shrink-0 font-mono text-kicker uppercase tracking-kicker text-cat-hoops">
                      {p.tri}
                    </span>
                  </span>
                  <span className="w-12 shrink-0 text-right font-mono text-meta text-cream-dim">
                    {gpLabel(ap)}
                  </span>
                  <span
                    className={`w-14 shrink-0 text-right font-mono text-data ${
                      muted ? "text-cream-dim" : "font-medium text-cream"
                    }`}
                  >
                    {p.overall == null ? "—" : fmtSigned(p.overall, 2)}
                  </span>
                </span>
                <span className="mt-0.5 block pl-8 font-mono text-kicker text-cream-dimmer">
                  {p.off != null && p.def != null && (
                    <>
                      {fmtSigned(p.off, 2)} / {fmtSigned(p.def, 2)}
                      {boxLine ? " · " : ""}
                    </>
                  )}
                  {boxLine}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
