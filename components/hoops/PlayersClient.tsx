"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import NotesDrawer from "@/components/hoops/NotesDrawer";
import {
  DEFAULT_PLAYER_BASIS,
  PLAYER_SORTS,
  SORT_COPY,
  filterPlayers,
  rankPlayers,
  replacementLevelsOf,
  seasonLabelFromStartYear,
  sortBlurb,
  valueCoverage,
} from "@/lib/hoops/playervalue";
import type { PlayerBasis, PlayerSort, RankedPlayer } from "@/lib/hoops/playervalue";
import type { HoopsMeta } from "@/lib/hoops/queries";
import { fmtSigned, teamName } from "@/lib/hoops/rating";
import type { PlayerRow } from "@/lib/hoops/types";

interface Props {
  rows: PlayerRow[];
  tris: string[];
  meta: HoopsMeta;
  initialSort: PlayerSort;
  initialTeam: string | null;
  initialBasis?: PlayerBasis;
}

export default function PlayersClient({
  rows,
  tris,
  meta,
  initialSort,
  initialTeam,
  initialBasis = DEFAULT_PLAYER_BASIS,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [sort, setSort] = useState<PlayerSort>(initialSort);
  const [basis, setBasis] = useState<PlayerBasis>(initialBasis);
  const [team, setTeam] = useState<string | null>(initialTeam);
  const [rotationOnly, setRotationOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);

  const floor = meta.rotationFloorMinutes;
  const hasMvpBundle = useMemo(() => rows.some((r) => r.mvp != null), [rows]);
  const activeBasis: PlayerBasis = hasMvpBundle ? basis : "season";
  const hasSplit = useMemo(
    () =>
      hasMvpBundle ||
      rows.some(
        (r) =>
          (r.stack_off_per36 != null && r.stack_def_per36 != null) ||
          (r.value_off_per36 != null && r.value_def_per36 != null),
      ),
    [hasMvpBundle, rows],
  );
  const levels = useMemo(
    () => replacementLevelsOf(meta.replacementPer36, meta.replacementTiltPer36),
    [meta.replacementPer36, meta.replacementTiltPer36],
  );
  const hasReplacementScale = levels != null;
  const sorts = PLAYER_SORTS.filter((s) => (s === "off" || s === "def" ? hasSplit : true));
  const activeSort: PlayerSort = sorts.includes(sort) ? sort : "overall";

  const ranked = useMemo(
    () => rankPlayers(rows, activeSort, floor, levels, activeBasis, meta.mvpMeta),
    [rows, activeSort, floor, levels, activeBasis, meta.mvpMeta],
  );
  const shown = useMemo(() => {
    const base = filterPlayers(ranked, { team, rotationOnly });
    const q = query.trim().toLowerCase();
    if (!q) return base;
    const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return base.filter((p) => fold(p.name).includes(fold(q)));
  }, [ranked, team, rotationOnly, query]);
  const coverage = useMemo(() => valueCoverage(ranked), [ranked]);

  const syncUrl = useCallback(
    (next: { sort?: PlayerSort; team?: string | null; basis?: PlayerBasis }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next.sort) params.set("sort", next.sort);
      if (next.team !== undefined) {
        if (next.team) params.set("team", next.team);
        else params.delete("team");
      }
      if (next.basis !== undefined) {
        if (next.basis === "per_game") params.set("basis", "per_game");
        else params.delete("basis");
      }
      const qs = params.toString();
      router.replace(qs ? `/hoops/sim/players?${qs}` : "/hoops/sim/players", { scroll: false });
    },
    [router, searchParams],
  );

  const pickSort = useCallback(
    (s: PlayerSort) => {
      setSort(s);
      syncUrl({ sort: s });
      setStatusAnnouncement(`Sorted by ${SORT_COPY[s].label}, descending`);
    },
    [syncUrl],
  );

  const pickBasis = useCallback(
    (b: PlayerBasis) => {
      setBasis(b);
      syncUrl({ basis: b });
      setStatusAnnouncement(
        b === "per_game"
          ? "Showing per-game values, holding aside missed games"
          : "Showing season values per team game",
      );
    },
    [syncUrl],
  );

  const pickTeam = useCallback(
    (t: string) => {
      const next = t === "" ? null : t;
      setTeam(next);
      syncUrl({ team: next });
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
  const unrankedCount = coverage.total - coverage.valued;

  return (
    <>
      <p role="status" className="sr-only">
        {statusAnnouncement}
      </p>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
        <div className="flex flex-1 gap-2" role="group" aria-label="Sort players by">
          {sorts.map((s) => {
            const selected = s === activeSort;
            return (
              <button
                key={s}
                type="button"
                onClick={() => pickSort(s)}
                aria-pressed={selected}
                className={`relative flex-1 whitespace-nowrap border px-2.5 py-2 font-mono text-kicker uppercase tracking-kicker transition-colors sm:px-3 sm:text-meta ${
                  selected
                    ? "border-cat-hoops/80 bg-cat-hoops/10 text-cat-hoops after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-cat-hoops"
                    : "border-rule/60 text-cream-dim hover:border-cat-hoops/40 hover:text-cream"
                }`}
              >
                {SORT_COPY[s].label}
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
        {sortBlurb(activeSort, hasMvpBundle, hasReplacementScale, activeBasis)}
      </p>

      <NotesDrawer
        className="mt-2 border-l-2 border-rule/60 pl-3"
        label="Notes & method"
        summaryMeta={`${seasonText} season as of ${asOfDate}${
          unrankedCount > 0 ? ` · ${unrankedCount} with 0 GP` : ""
        }`}
      >
        {hasMvpBundle ? (
          <>
            <p>
              {seasonText} regular-season value from play-by-play stints shrunk toward box score
              and tracking priors. Preseason history fades linearly to 0% by{" "}
              <span className="font-mono text-cream-dim">
                {(mvpMeta?.ramp_possessions ?? 1750).toLocaleString()}
              </span>{" "}
              offensive possessions (~25 games), and go-to scoring creation is credited on Offense.
            </p>
            <p>
              Values are scaled by minutes played per team game above replacement (
              <span className="font-mono text-cream-dim">
                {fmtSigned(mvpMeta?.replacement_net_per36 ?? meta.replacementPer36, 2)}
              </span>
              /36: <span className="font-mono text-cream-dim">{fmtSigned(mvpMeta?.replacement_off_per36 ?? -1.03, 2)}</span>{" "}
              off, <span className="font-mono text-cream-dim">{fmtSigned(mvpMeta?.replacement_def_per36 ?? -0.86, 2)}</span>{" "}
              def), so missed games scale continuously and{" "}
              <span className="font-mono text-cream-dim">Offense + Defense = Overall</span>.
              Positive defense means points saved (unlike team ratings on{" "}
              <Link href="/hoops/sim/teams" className="underline hover:text-cream-dim">
                Teams
              </Link>
              , where positive defense means points allowed). Switch to Per game to hold aside
              missed games (keeping the same minutes per game and preseason ramp for low-minute
              players).
            </p>
          </>
        ) : (
          <p>
            Model estimates as of <span className="font-mono text-cream-dim">{asOfDate}</span>. 0 ={" "}
            {hasReplacementScale
              ? `replacement level (${meta.replacementPer36.toFixed(2)}/36)`
              : "league average"}
            . Positive defense means points saved, and Offense + Defense = Overall.
          </p>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-rule/50 pt-2 font-mono text-kicker text-cream-dimmer">
          <dt>As of</dt>
          <dd className="text-right text-cream-dim">{asOfDate}</dd>
          <dt>Fit</dt>
          <dd className="text-right text-cream-dim">{meta.paramVersion}</dd>
          <dt>Exported</dt>
          <dd className="text-right text-cream-dim">{meta.generatedAt.slice(0, 10)}</dd>
          <dt>Rostered</dt>
          <dd className="text-right text-cream-dim">
            {coverage.valued} ranked of {coverage.total}
          </dd>
        </dl>
      </NotesDrawer>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="team-filter">
          Filter by team
        </label>
        <select
          id="team-filter"
          style={{ maxWidth: "100%" }}
          value={team ?? ""}
          onChange={(e) => pickTeam(e.target.value)}
          className="border border-rule/60 bg-ink px-3 py-2 font-mono text-meta uppercase tracking-kicker text-cream-dim transition-colors hover:border-cat-hoops/40"
        >
          <option value="">All 30 teams</option>
          {tris.map((t) => (
            <option key={t} value={t}>
              {t} · {teamName(t)}
            </option>
          ))}
        </select>

        {floor != null && (
          <button
            type="button"
            onClick={() => setRotationOnly((v) => !v)}
            aria-pressed={rotationOnly}
            className={`border px-3 py-2 font-mono text-meta uppercase tracking-kicker transition-colors ${
              rotationOnly
                ? "border-cat-hoops/70 bg-cat-hoops/10 text-cat-hoops"
                : "border-rule/60 text-cream-dim hover:border-cat-hoops/40 hover:text-cream"
            }`}
          >
            Rotation only
          </button>
        )}

        <input
          ref={searchRef}
          data-kb-search
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a player"
          aria-label="Find a player by name"
          className="min-w-0 flex-1 border border-rule/60 bg-ink px-3 py-2 font-display text-body text-cream placeholder:text-cream-dimmer focus:border-cat-hoops focus:outline-none"
        />
        <span className="font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
          {shown.length} shown
        </span>
      </div>

      <p className="mt-1.5 hidden font-mono text-kicker uppercase tracking-kicker text-cream-dimmer sm:block">
        / to search
      </p>

      <ol className="mt-5">
        <li className="flex items-baseline gap-1.5 border-b border-rule/60 pb-2 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer sm:gap-2">
          <span className="w-7 shrink-0 text-right">#</span>
          <span className="flex-1">Player</span>
          <span className="w-14 text-right">GP</span>
          <span
            className={`w-14 text-right max-sm:hidden ${
              activeSort === "off" ? "text-cat-hoops" : ""
            }`}
          >
            Off
          </span>
          <span
            className={`w-14 text-right max-sm:hidden ${
              activeSort === "def" ? "text-cat-hoops" : ""
            }`}
          >
            Def
          </span>
          <span
            className={`w-16 text-right max-sm:hidden ${
              activeSort === "overall" ? "text-cat-hoops" : ""
            }`}
          >
            Overall
          </span>
          <span className="w-14 text-right max-sm:hidden" title="Season wins added so far">
            Wins
          </span>
          <span className="w-14 text-right text-cat-hoops sm:hidden">
            {SORT_COPY[activeSort].short}
          </span>
        </li>
        {shown.map((p) => (
          <PlayerLine key={p.athlete_id} p={p} sort={activeSort} />
        ))}
      </ol>

      {shown.length === 0 && (
        <p className="mt-6 text-body text-cream-dim">
          Nobody matches that. Clear the search or the rotation filter, or pick another team.
        </p>
      )}
    </>
  );
}

function PlayerLine({ p, sort }: { p: RankedPlayer; sort: PlayerSort }) {
  const primary = sort === "off" ? p.off : sort === "def" ? p.def : p.overall;
  const gpText =
    p.gp != null && p.teamGp != null
      ? `${p.gp}/${p.teamGp}`
      : p.gp != null
        ? `${p.gp}`
        : "0";
  const boxBits: string[] = [];
  if (p.ppg != null && p.rpg != null && p.apg != null) {
    boxBits.push(`${p.ppg.toFixed(1)} / ${p.rpg.toFixed(1)} / ${p.apg.toFixed(1)}`);
  }
  if (p.tsPct != null) {
    boxBits.push(`${p.tsPct.toFixed(1)}% TS`);
  }
  if (p.mpg != null) {
    boxBits.push(`${p.mpg.toFixed(1)} mpg`);
  }
  const boxSummary = boxBits.length > 0 ? boxBits.join(" · ") : "no games this season";

  const cellClass = (val: number | null, active: boolean): string => {
    if (val == null) return "text-cream-dimmer";
    if (active) return "text-cream font-medium";
    return val >= 0 ? "text-cream-dim" : "text-cream-dimmer";
  };

  return (
    <li>
      <Link
        href={`/hoops/sim/players/${p.athlete_id}`}
        data-kb-item
        className="block border-b border-rule/40 py-2.5 transition-colors hover:bg-ink-raised/60"
      >
        <span className="flex items-baseline gap-1.5 sm:gap-2">
          <span className="w-7 shrink-0 text-right font-mono text-kicker text-cream-dimmer">
            {p.rank === 0 ? "—" : p.rank}
          </span>

          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
            <span className="font-display text-sm leading-snug text-cream sm:text-body">
              {p.name}
            </span>
            <span className="shrink-0 font-mono text-kicker uppercase tracking-kicker text-cat-hoops">
              {p.tri}
            </span>
          </span>

          <span className="w-14 shrink-0 text-right font-mono text-meta text-cream-dim">
            {gpText}
          </span>

          {/* Desktop columns: Off | Def | Overall | Wins */}
          <span
            className={`w-14 shrink-0 text-right font-mono text-data max-sm:hidden ${cellClass(
              p.off,
              sort === "off",
            )}`}
          >
            {p.off == null ? "—" : fmtSigned(p.off, 2)}
          </span>
          <span
            className={`w-14 shrink-0 text-right font-mono text-data max-sm:hidden ${cellClass(
              p.def,
              sort === "def",
            )}`}
          >
            {p.def == null ? "—" : fmtSigned(p.def, 2)}
          </span>
          <span
            className={`w-16 shrink-0 text-right font-mono text-data max-sm:hidden ${cellClass(
              p.overall,
              sort === "overall",
            )}`}
          >
            {p.overall == null ? "—" : fmtSigned(p.overall, 2)}
          </span>
          <span className="w-14 shrink-0 text-right font-mono text-meta text-cream-dim max-sm:hidden">
            {p.winsAdded == null ? "—" : `${fmtSigned(p.winsAdded, 1)}W`}
          </span>

          {/* Phone primary value */}
          <span
            className={`w-14 shrink-0 text-right font-mono text-data sm:hidden ${
              primary == null ? "text-cream-dimmer" : primary >= 0 ? "text-cream" : "text-cream-dim"
            }`}
          >
            {primary == null ? "—" : fmtSigned(primary, 2)}
          </span>
        </span>

        {/* Phone detail lines: Off + Def + Wins, then counting line */}
        <span className="mt-0.5 block pl-9 font-mono text-kicker text-cream-dimmer sm:hidden">
          {p.off != null && p.def != null && (
            <span className="block">
              <span className={sort === "off" ? "text-cream-dim" : undefined}>
                Off {fmtSigned(p.off, 2)}
              </span>
              {" · "}
              <span className={sort === "def" ? "text-cream-dim" : undefined}>
                Def {fmtSigned(p.def, 2)}
              </span>
              {p.overall != null && sort !== "overall" && (
                <>
                  {" · "}
                  <span>Ovr {fmtSigned(p.overall, 2)}</span>
                </>
              )}
              {p.winsAdded != null && ` · ${fmtSigned(p.winsAdded, 1)}W`}
            </span>
          )}
          <span className="block">{boxSummary}</span>
        </span>

        {/* Desktop subline: PTS / REB / AST · TS% · MPG */}
        <span className="mt-0.5 hidden pl-9 font-mono text-kicker text-cream-dimmer sm:block">
          {boxSummary}
        </span>
      </Link>
    </li>
  );
}
