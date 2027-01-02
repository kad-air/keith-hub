"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import NotesDrawer from "@/components/hoops/NotesDrawer";
import {
  ALL_NBA_MIN_GAMES,
  compareAllStarLock,
  DEFAULT_AWARDS_VIEW,
  projectAllNba,
  projectAllStar,
} from "@/lib/hoops/awards";
import type {
  AwardPlayer,
  AwardsView,
  ComparedPredictedPlayer,
  ConferenceAllStarComparison,
  ConferenceAllStars,
  LockedAllStar,
  LockedAwardSnapshotPlayer,
} from "@/lib/hoops/awards";
import {
  DEFAULT_PLAYER_BASIS,
  replacementLevelsOf,
  seasonLabelFromStartYear,
} from "@/lib/hoops/playervalue";
import type { PlayerBasis } from "@/lib/hoops/playervalue";
import type { HoopsMeta } from "@/lib/hoops/queries";
import { fmtSigned } from "@/lib/hoops/rating";
import type { Conference, PlayerRow } from "@/lib/hoops/types";

type AllStarMode = "locked" | "live";

interface Props {
  rows: PlayerRow[];
  teamConferences: Record<string, Conference>;
  meta: HoopsMeta;
  initialView?: AwardsView;
  initialBasis?: PlayerBasis;
  lockedAllStar?: LockedAllStar | null;
  initialMode?: AllStarMode;
}

function viewBlurb(view: AwardsView, basis: PlayerBasis, isLocked: boolean): string {
  if (view === "all_nba") {
    return basis === "per_game"
      ? "Positionless First, Second, and Third Teams by per-game impact — holds aside the 65-game rule."
      : "Positionless First, Second, and Third Teams on season value above replacement (65-game rule applied).";
  }
  if (isLocked) {
    return "Frozen pre-announcement 12-man East and West projections compared against the official All-Star rosters.";
  }
  return basis === "per_game"
    ? "Positionless 12-man East and West rosters by per-game impact — holds aside missed games."
    : "Positionless 12-man East and West rosters (5 starters + 7 reserves) — lighter injury discount than All-NBA (min 35% of team games).";
}

function fmtIsoDate(iso: string): string {
  const clean = iso.slice(0, 10);
  const parts = clean.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return clean;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function fmtBoxNumbers(
  ppg: number | null,
  rpg: number | null,
  apg: number | null,
  tsPct: number | null,
  mpg: number | null,
): string {
  const bits: string[] = [];
  if (ppg != null && rpg != null && apg != null) {
    bits.push(`${ppg.toFixed(1)} / ${rpg.toFixed(1)} / ${apg.toFixed(1)}`);
  }
  if (tsPct != null) bits.push(`${tsPct.toFixed(1)}% TS`);
  if (mpg != null) bits.push(`${mpg.toFixed(1)} mpg`);
  return bits.join(" · ");
}

function fmtBoxSummary(ap: AwardPlayer): string {
  const p = ap.player;
  return fmtBoxNumbers(p.ppg, p.rpg, p.apg, p.tsPct, p.mpg);
}

function fmtGpPair(gp: number | null, teamGp: number | null): string {
  if (gp != null && teamGp != null) return `${gp}/${teamGp}`;
  if (gp != null) return `${gp}`;
  return "0";
}

function gpLabel(ap: AwardPlayer): string {
  return fmtGpPair(ap.player.gp, ap.player.teamGp);
}

export default function AwardsClient({
  rows,
  teamConferences,
  meta,
  initialView = DEFAULT_AWARDS_VIEW,
  initialBasis = DEFAULT_PLAYER_BASIS,
  lockedAllStar = null,
  initialMode = "live",
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [view, setView] = useState<AwardsView>(initialView);
  const [basis, setBasis] = useState<PlayerBasis>(initialBasis);
  const [mode, setMode] = useState<AllStarMode>(lockedAllStar ? initialMode : "live");
  const [statusAnnouncement, setStatusAnnouncement] = useState("");

  const hasMvpBundle = useMemo(() => rows.some((r) => r.mvp != null), [rows]);
  const activeBasis: PlayerBasis = hasMvpBundle ? basis : "season";
  const hasLock = lockedAllStar != null;
  const activeMode: AllStarMode = hasLock ? mode : "live";
  const isLockedAllStarView = view === "all_star" && hasLock && activeMode === "locked";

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
  const lockedComparison = useMemo(
    () => (lockedAllStar ? compareAllStarLock(lockedAllStar) : null),
    [lockedAllStar],
  );

  const syncUrl = useCallback(
    (next: { view?: AwardsView; basis?: PlayerBasis; mode?: AllStarMode }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next.view !== undefined) {
        if (next.view === "all_star") params.set("view", "all_star");
        else params.delete("view");
      }
      if (next.basis !== undefined) {
        if (next.basis === "per_game") params.set("basis", "per_game");
        else params.delete("basis");
      }
      if (next.mode !== undefined) {
        if (next.mode === "live" && hasLock) params.set("mode", "live");
        else params.delete("mode");
      }
      const qs = params.toString();
      router.replace(qs ? `/hoops/sim/awards?${qs}` : "/hoops/sim/awards", { scroll: false });
    },
    [hasLock, router, searchParams],
  );

  const pickView = useCallback(
    (v: AwardsView) => {
      setView(v);
      syncUrl({ view: v });
      setStatusAnnouncement(
        v === "all_nba"
          ? "Showing All-NBA projections"
          : hasLock && activeMode === "locked"
            ? "Showing locked All-Star prediction versus actual rosters"
            : "Showing All-Star projections",
      );
    },
    [activeMode, hasLock, syncUrl],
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

  const pickMode = useCallback(
    (m: AllStarMode) => {
      setMode(m);
      syncUrl({ mode: m });
      setStatusAnnouncement(
        m === "locked"
          ? "Showing locked All-Star prediction versus actual rosters"
          : "Showing live All-Star model projections",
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

        {view === "all_star" && hasLock && (
          <div className="flex shrink-0" role="group" aria-label="All-Star snapshot mode">
            {(
              [
                ["locked", "Locked"],
                ["live", "Live"],
              ] as const
            ).map(([m, label], idx) => {
              const selected = m === activeMode;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => pickMode(m)}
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

        {hasMvpBundle && !isLockedAllStarView && (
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
        {viewBlurb(view, activeBasis, isLockedAllStarView)}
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
          reserves per conference). There is no 65-game cutoff — All-Star uses a gentler
          square-root availability discount with a 35% team-games floor so short-term injuries
          don&apos;t erase stars. Switch to <strong>Per game</strong> to hold aside injuries
          entirely.
        </p>
        <p>
          Once All-Star locks, this tab freezes our pre-announcement 24-man projection alongside
          the official rosters so we can score predicted vs. actual picks directly.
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
      ) : isLockedAllStarView && lockedComparison ? (
        <div className="mt-6 space-y-6">
          <section className="border border-rule/70 bg-ink-raised/40 px-4 py-3">
            {lockedComparison.hasActual ? (
              <p className="font-mono text-meta text-cream">
                Locked {fmtIsoDate(lockedComparison.lockedAt)} (data through{" "}
                {fmtIsoDate(lockedComparison.asOf)}) ·{" "}
                <strong className="font-medium text-job-likely">
                  {lockedComparison.totalHits}/{lockedComparison.totalPredicted} matched
                </strong>{" "}
                · {lockedComparison.totalStarterHits}/10 starters
                {lockedComparison.totalRoleSwaps > 0 && (
                  <>
                    {" "}
                    · {lockedComparison.totalRoleSwaps}{" "}
                    {lockedComparison.totalRoleSwaps === 1 ? "role swap" : "role swaps"}
                  </>
                )}
              </p>
            ) : (
              <p className="font-mono text-meta text-cream-dim">
                Locked {fmtIsoDate(lockedComparison.lockedAt)} (data through{" "}
                {fmtIsoDate(lockedComparison.asOf)}) — awaiting official All-Star selections.
              </p>
            )}
          </section>

          <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
            <LockedConferenceBlock title="Eastern Conference" comp={lockedComparison.east} />
            <LockedConferenceBlock title="Western Conference" comp={lockedComparison.west} />
          </div>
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
          const showPace = basis === "season" && elig != null && elig.paceGp < 68;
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
          const displayScore = ap.allStarScore ?? p.overall;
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
                    {displayScore == null ? "—" : fmtSigned(displayScore, 2)}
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

function outcomeBadge(item: ComparedPredictedPlayer): {
  label: string;
  className: string;
} {
  switch (item.outcome) {
    case "exact":
      return {
        label: item.predictedRole === "starter" ? "✓ Starter" : "✓ Reserve",
        className: "border-job-likely/50 bg-job-likely/10 text-job-likely",
      };
    case "role_swap":
      return {
        label: item.actualRole === "starter" ? "Actual starter" : "Actual reserve",
        className: "border-job-possible/50 bg-job-possible/10 text-job-possible",
      };
    case "miss":
      return {
        label: "Missed",
        className: "border-rule/70 bg-ink-raised text-cream-dimmer",
      };
    case "pending":
      return {
        label: "Pending",
        className: "border-rule/50 text-cream-dimmer",
      };
  }
}

function LockedConferenceBlock({
  title,
  comp,
}: {
  title: string;
  comp: ConferenceAllStarComparison;
}) {
  const confShort = comp.conference === "east" ? "East" : "West";
  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between gap-2 border-b border-rule/60 pb-2">
        <h2 className="font-display text-lg text-cream">{title}</h2>
        {comp.hasActual && (
          <span className="font-mono text-meta text-cream-dim">
            {comp.hits}/{comp.predictedCount}
          </span>
        )}
      </div>

      <LockedAllStarSubgroup title="Starters" items={comp.starters} />
      <LockedAllStarSubgroup title="Reserves" items={comp.reserves} />

      {comp.missedActuals.length > 0 && (
        <section className="border-t border-rule/60 pt-4">
          <h3 className="font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
            Actual picks we missed
          </h3>
          <ul className="mt-2 space-y-2">
            {comp.missedActuals.map((m, idx) => {
              const roleLabel = m.actual.role === "starter" ? "Starter" : "Reserve";
              const rankText =
                m.predictedConfRank != null
                  ? `Our #${m.predictedConfRank} ${confShort}${
                      m.predictedOverall != null ? ` · ${fmtSigned(m.predictedOverall, 2)}` : ""
                    }${m.gp != null && m.team_gp != null ? ` · ${m.gp}/${m.team_gp} GP` : ""}`
                  : "Unranked at lock";
              const key = `${m.actual.athlete_id ?? m.actual.name}-${idx}`;
              const content = (
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 border border-rule/50 bg-ink-raised/30 px-3 py-2">
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <span className="font-display text-sm text-cream">{m.actual.name}</span>
                    <span className="font-mono text-kicker uppercase tracking-kicker text-cat-hoops">
                      {m.actual.tri}
                    </span>
                    <span className="border border-rule/60 px-1.5 py-0.5 font-mono text-kicker uppercase tracking-kicker text-cream-dim">
                      {roleLabel}
                      {m.actual.replacement ? " · Inj. repl." : ""}
                    </span>
                  </span>
                  <span className="font-mono text-kicker text-cream-dimmer">{rankText}</span>
                </div>
              );
              return (
                <li key={key}>
                  {m.actual.athlete_id != null ? (
                    <Link
                      href={`/hoops/sim/players/${m.actual.athlete_id}`}
                      data-kb-item
                      className="block transition-colors hover:bg-ink-raised/60"
                    >
                      {content}
                    </Link>
                  ) : (
                    content
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function LockedAllStarSubgroup({
  title,
  items,
}: {
  title: string;
  items: ComparedPredictedPlayer[];
}) {
  return (
    <section>
      <h3 className="font-mono text-kicker uppercase tracking-kicker text-cat-hoops">{title}</h3>
      <ol className="mt-1.5 border-t border-rule/50">
        {items.map((item) => {
          const p: LockedAwardSnapshotPlayer = item.player;
          const badge = outcomeBadge(item);
          const boxLine = fmtBoxNumbers(p.ppg, p.rpg, p.apg, p.ts_pct, p.mpg);
          const isMiss = item.outcome === "miss";
          return (
            <li key={p.athlete_id}>
              <Link
                href={`/hoops/sim/players/${p.athlete_id}`}
                data-kb-item
                className="block border-b border-rule/40 py-2 transition-colors hover:bg-ink-raised/60"
              >
                <span className="flex items-baseline gap-2">
                  <span className="w-6 shrink-0 text-right font-mono text-kicker text-cream-dimmer">
                    {p.conf_rank}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                    <span
                      className={`font-display text-sm leading-snug sm:text-body ${
                        isMiss ? "text-cream-dim" : "text-cream"
                      }`}
                    >
                      {p.name}
                    </span>
                    <span className="shrink-0 font-mono text-kicker uppercase tracking-kicker text-cat-hoops">
                      {p.tri}
                    </span>
                  </span>
                  <span className="w-12 shrink-0 text-right font-mono text-meta text-cream-dim">
                    {fmtGpPair(p.gp, p.team_gp)}
                  </span>
                  <span
                    className={`w-14 shrink-0 text-right font-mono text-data ${
                      isMiss ? "text-cream-dim" : "font-medium text-cream"
                    }`}
                  >
                    {p.overall == null ? "—" : fmtSigned(p.overall, 2)}
                  </span>
                </span>

                <span className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pl-8">
                  <span className="font-mono text-kicker text-cream-dimmer">
                    {p.off != null && p.def != null && (
                      <>
                        {fmtSigned(p.off, 2)} / {fmtSigned(p.def, 2)}
                        {boxLine ? " · " : ""}
                      </>
                    )}
                    {boxLine}
                  </span>
                  <span
                    className={`shrink-0 border px-1.5 py-0.5 font-mono text-kicker uppercase tracking-kicker ${badge.className}`}
                  >
                    {badge.label}
                    {item.replacement ? " · Inj. repl." : ""}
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
