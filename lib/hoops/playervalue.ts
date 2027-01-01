// Pure player-value helpers — no fs, no SQLite, no server-only imports.
//
// Separate from queries.ts for the same reason rating.ts is: /hoops/sim/players
// re-sorts and re-filters every rostered player (~540) on the client without a
// server round trip.
//
// ───────────────────────────────────────────────────────────────────────────
// 🔴 PLAYER SIGN CONVENTION (opposite of rating.ts team ratings):
//
//   TEAMS   (rating.ts `netOf`):  net = off − def  (positive def = points allowed)
//   PLAYERS (`netOf` below):      net = off + def  (positive def = points saved)
//
// On both the single-season MVP ladder (`mvp.off + mvp.def === mvp.overall`,
// exact to 2 decimals) and the multi-year predictive rating (`value_off_per36 +
// value_def_per36 === value_per36`), a player's offense and defense ADD.
// scripts/check-hoops-players.ts verifies the additive identity and falsifies
// the minus form on every build.
// ───────────────────────────────────────────────────────────────────────────

import type { PlayerRow, RawMvpMeta, RawPlayer, RawPlayerMvp, RawPlayersFile } from "./types.ts";

export type PlayerSort = "overall" | "off" | "def";

export const PLAYER_SORTS: PlayerSort[] = ["overall", "off", "def"];

export const DEFAULT_PLAYER_SORT: PlayerSort = "overall";

export type PlayerBasis = "season" | "per_game";

export const PLAYER_BASES: PlayerBasis[] = ["season", "per_game"];

export const DEFAULT_PLAYER_BASIS: PlayerBasis = "season";

export function normalizePlayerBasis(v: string | null | undefined): PlayerBasis | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === "season") return "season";
  if (s === "per_game" || s === "per-game" || s === "pg") return "per_game";
  return null;
}

function round2(x: number): number {
  const r = Math.round(x * 100) / 100;
  return r === 0 ? 0 : r;
}

export function isPlayerSort(v: string | null | undefined): v is PlayerSort {
  return !!v && (PLAYER_SORTS as string[]).includes(v);
}

/**
 * Normalize `?sort=` query parameters, accepting legacy `value` and `net`
 * bookmarks as aliases for `overall`.
 */
export function normalizePlayerSort(v: string | null | undefined): PlayerSort | null {
  if (!v) return null;
  if (v === "overall" || v === "value" || v === "net") return "overall";
  if (v === "off" || v === "def") return v;
  return null;
}

export function defaultSortFor(_rows: PlayerRow[]): PlayerSort {
  return DEFAULT_PLAYER_SORT;
}

/** A player's net value = his offense plus his defense. */
export function netOf(off: number, def: number): number {
  return off + def;
}

// ───────────────────────────────────────────────────────────────────────────
// REPLACEMENT-ZERO SCALE (multi-year predictive `/36` display helper)
// ───────────────────────────────────────────────────────────────────────────

export interface ReplacementLevels {
  net: number;
  off: number;
  def: number;
}

/**
 * Per-side replacement levels (`off + def === net`) from the bundle's
 * `replacement_per36` and `replacement_tilt_per36`, or null on an older bundle
 * that predates `replacement_tilt_per36`.
 */
export function replacementLevelsOf(
  replacementPer36: number,
  replacementTiltPer36: number | null,
): ReplacementLevels | null {
  if (replacementTiltPer36 == null) return null;
  return {
    net: replacementPer36,
    off: (replacementPer36 + replacementTiltPer36) / 2,
    def: (replacementPer36 - replacementTiltPer36) / 2,
  };
}

/**
 * Shift a per-36 LEVEL onto the `0 = replacement player` scale. Levels only,
 * never deltas (see `lib/hoops/compare.ts` `shiftExplainToReplacement`).
 */
export function toReplacementScale(
  side: "off" | "def" | "net",
  value: number,
  levels: ReplacementLevels,
): number {
  return value - levels[side];
}

export interface StackDisplay {
  net: number | null;
  off: number | null;
  def: number | null;
  valuePg: number | null;
}

/**
 * Multi-year predictive rating headline (Rate/36, Off/Def, Value/game when
 * active) for one player row, shared by `/hoops/sim/players/[athleteId]` and
 * `/hoops/sim/players/compare`.
 */
export function stackDisplay(
  r: Pick<
    PlayerRow,
    | "stack_net_per36"
    | "stack_off_per36"
    | "stack_def_per36"
    | "value_per36"
    | "value_pg"
    | "expected_minutes"
    | "minutes"
  >,
  levels: ReplacementLevels | null,
): StackDisplay {
  const netRaw = r.stack_net_per36 ?? r.value_per36;
  const net = netRaw != null && levels != null ? toReplacementScale("net", netRaw, levels) : netRaw;
  const off =
    r.stack_off_per36 != null && levels != null
      ? toReplacementScale("off", r.stack_off_per36, levels)
      : r.stack_off_per36;
  const def =
    r.stack_def_per36 != null && levels != null
      ? toReplacementScale("def", r.stack_def_per36, levels)
      : r.stack_def_per36;
  const minutesBasis = r.expected_minutes ?? r.minutes;
  const valuePg = levels == null ? r.value_pg : net != null ? (net * minutesBasis) / 36 : null;
  return { net, off, def, valuePg };
}

export interface RankedPlayer {
  athlete_id: number;
  tri: string;
  name: string;
  minutes: number;
  /** Unified season MVP values (Points Added per Team Game above replacement,
   *  where `overall === off + def` to 2 decimals). Falls back to predictive
   *  values only on legacy bundles that carry no `mvp` block at all. */
  overall: number | null;
  off: number | null;
  def: number | null;
  winsAdded: number | null;
  hasMvp: boolean;
  mvp: RawPlayerMvp | null;
  /** Current-season games & counting stats. */
  gp: number | null;
  teamGp: number | null;
  teamW: number | null;
  teamL: number | null;
  mpg: number | null;
  ppg: number | null;
  rpg: number | null;
  apg: number | null;
  tsPct: number | null;
  /** Multi-year predictive per-36 rates & active-game value (shifted onto
   *  replacement scale when `levels` is supplied). */
  net: number | null;
  rateOff: number | null;
  rateDef: number | null;
  valuePg: number | null;
  expectedMinutes: number | null;
  evidence: string | null;
  stackNet: number | null;
  stackOff: number | null;
  stackDef: number | null;
  /** 1-based league rank under the active sort; 0 = unranked. */
  rank: number;
  /** Below the bundle's rotation floor (`absorption_rotation_floor_minutes`). */
  thinMinutes: boolean;
}

function sortKey(p: RankedPlayer, sort: PlayerSort): number | null {
  if (sort === "off") return p.off;
  if (sort === "def") return p.def;
  return p.overall;
}

function buildRankedPlayer(
  r: PlayerRow,
  hasMvpBundle: boolean,
  rotationFloorMinutes: number | null,
  levels: ReplacementLevels | null,
  basis: PlayerBasis = DEFAULT_PLAYER_BASIS,
  mvpMeta: RawMvpMeta | null = null,
): RankedPlayer {
  const shift = (side: "off" | "def" | "net", v: number | null): number | null =>
    v == null || levels == null ? v : toReplacementScale(side, v, levels);

  const stackNet = shift("net", r.stack_net_per36);
  const stackOff = shift("off", r.stack_off_per36);
  const stackDef = shift("def", r.stack_def_per36);
  const rateNet = shift("net", r.value_per36);
  const rateOff = shift("off", r.value_off_per36);
  const rateDef = shift("def", r.value_def_per36);
  const valuePg =
    levels == null
      ? r.value_pg
      : stackNet != null && r.expected_minutes != null
        ? (stackNet * r.expected_minutes) / 36
        : null;

  const m = r.mvp;
  let overall: number | null;
  let off: number | null;
  let def: number | null;

  if (hasMvpBundle) {
    if (m == null) {
      overall = null;
      off = null;
      def = null;
    } else if (basis === "per_game") {
      const avail = m.team_gp > 0 ? Math.min(m.gp / m.team_gp, 1) : 0;
      if (m.gp > 0 && avail > 0) {
        const rawOff =
          mvpMeta != null
            ? (m.off_per36 - mvpMeta.replacement_off_per36) * (m.mpg / 36) + m.goto_off / avail
            : m.off / avail;
        const rawDef =
          mvpMeta != null
            ? (m.def_per36 - mvpMeta.replacement_def_per36) * (m.mpg / 36)
            : m.def / avail;
        off = round2(rawOff);
        def = round2(rawDef);
        overall = round2(off + def);
      } else {
        off = null;
        def = null;
        overall = null;
      }
    } else {
      overall = m.overall;
      off = m.off;
      def = m.def;
    }
  } else {
    overall = valuePg ?? stackNet ?? rateNet;
    off = stackOff ?? rateOff;
    def = stackDef ?? rateDef;
  }

  return {
    athlete_id: r.athlete_id,
    tri: r.tri,
    name: r.name,
    minutes: r.minutes,
    overall,
    off,
    def,
    winsAdded: m ? m.wins_added : null,
    hasMvp: m != null,
    mvp: m,
    gp: m ? m.gp : (r.game_rates?.gp ?? null),
    teamGp: m ? m.team_gp : null,
    teamW: m ? m.team_w : null,
    teamL: m ? m.team_l : null,
    mpg: m ? m.mpg : null,
    ppg: m ? m.ppg : (r.game_rates?.pts ?? null),
    rpg: m ? m.rpg : (r.game_rates?.reb ?? null),
    apg: m ? m.apg : (r.game_rates?.ast ?? null),
    tsPct: m ? m.ts_pct : null,
    net: rateNet,
    rateOff,
    rateDef,
    valuePg,
    expectedMinutes: r.expected_minutes,
    evidence: r.evidence,
    stackNet,
    stackOff,
    stackDef,
    rank: 0,
    thinMinutes: rotationFloorMinutes != null && r.minutes < rotationFloorMinutes,
  };
}

/**
 * Rank every rostered player under one of the three unified sorts
 * (`overall | off | def`).
 *
 * When the bundle carries `mvp` blocks, all three tabs rank on the current
 * season's unified MVP model (Points Added per Team Game above replacement,
 * `overall === off + def` to 2 decimals); players with 0 GP this season carry
 * `mvp: null` and sit unranked (`rank = 0`) at the tail. On legacy bundles
 * without `mvp`, falls back seamlessly to replacement-shifted predictive values.
 */
export function rankPlayers(
  rows: PlayerRow[],
  sort: PlayerSort,
  rotationFloorMinutes: number | null,
  levels: ReplacementLevels | null = null,
  basis: PlayerBasis = DEFAULT_PLAYER_BASIS,
  mvpMeta: RawMvpMeta | null = null,
): RankedPlayer[] {
  const hasMvpBundle = rows.some((r) => r.mvp != null);
  const all = rows.map((r) =>
    buildRankedPlayer(r, hasMvpBundle, rotationFloorMinutes, levels, basis, mvpMeta),
  );

  const rankable = all.filter((p) => sortKey(p, sort) != null);
  const unrankable = all.filter((p) => sortKey(p, sort) == null);

  rankable.sort((a, b) => {
    const d = (sortKey(b, sort) as number) - (sortKey(a, sort) as number);
    if (d !== 0) return d;
    if ((b.winsAdded ?? -Infinity) !== (a.winsAdded ?? -Infinity)) {
      return (b.winsAdded ?? -Infinity) - (a.winsAdded ?? -Infinity);
    }
    if (b.minutes !== a.minutes) return b.minutes - a.minutes;
    return a.name.localeCompare(b.name);
  });
  rankable.forEach((p, i) => {
    p.rank = i + 1;
  });

  unrankable.sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));

  return [...rankable, ...unrankable];
}

/**
 * Order a team's expected active roster by multi-year predictive `valuePg`
 * (points per game when active above replacement), used on `/hoops/sim/teams/[tri]`.
 */
export function rankRosterByPredictive(
  rows: PlayerRow[],
  rotationFloorMinutes: number | null,
  levels: ReplacementLevels | null = null,
): RankedPlayer[] {
  const hasMvpBundle = rows.some((r) => r.mvp != null);
  const all = rows.map((r) => buildRankedPlayer(r, hasMvpBundle, rotationFloorMinutes, levels));
  const priced = all.filter((p) => p.valuePg != null);
  const unpriced = all.filter((p) => p.valuePg == null);

  priced.sort((a, b) => {
    const d = (b.valuePg as number) - (a.valuePg as number);
    if (d !== 0) return d;
    if (b.minutes !== a.minutes) return b.minutes - a.minutes;
    return a.name.localeCompare(b.name);
  });
  priced.forEach((p, i) => {
    p.rank = i + 1;
  });
  unpriced.sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
  return [...priced, ...unpriced];
}

export interface PlayerFilter {
  /** A tri code, or null for the whole league. */
  team?: string | null;
  /** Drop anyone below the bundle's rotation floor. */
  rotationOnly?: boolean;
}

/** Narrow a ranked list without renumbering league ranks. */
export function filterPlayers(ranked: RankedPlayer[], filter: PlayerFilter): RankedPlayer[] {
  const team = filter.team ? filter.team.toUpperCase() : null;
  return ranked.filter((p) => {
    if (team && p.tri !== team) return false;
    if (filter.rotationOnly && p.thinMinutes) return false;
    return true;
  });
}

export function playerRowsFromBundle(file: RawPlayersFile): PlayerRow[] {
  return file.players.map(playerRowOf);
}

export function playerRowOf(p: RawPlayer): PlayerRow {
  return {
    athlete_id: p.athlete_id,
    nba_player_id: p.nba_player_id ?? null,
    tri: p.team,
    name: p.name,
    minutes: p.minutes,
    value_per36: p.value_per36 ?? null,
    value_off_per36: p.value_off_per36 ?? null,
    value_def_per36: p.value_def_per36 ?? null,
    game_rates: p.game_rates ?? null,
    per36: p.per36 ?? null,
    stack_net_per36: p.stack_net_per36 ?? null,
    stack_off_per36: p.stack_off_per36 ?? null,
    stack_def_per36: p.stack_def_per36 ?? null,
    expected_minutes: p.expected_minutes ?? null,
    value_pg: p.value_pg ?? null,
    evidence: p.evidence ?? null,
    value_per36_above_replacement: p.value_per36_above_replacement ?? null,
    value_per_game_above_replacement: p.value_per_game_above_replacement ?? null,
    explain: p.explain ?? null,
    mvp: p.mvp ?? null,
  };
}

export interface ValueCoverage {
  total: number;
  valued: number;
  mvp: number;
  split: number;
  thin: number;
  valuePg: number;
}

export function valueCoverage(ranked: RankedPlayer[]): ValueCoverage {
  return {
    total: ranked.length,
    valued: ranked.filter((p) => p.overall != null).length,
    mvp: ranked.filter((p) => p.hasMvp).length,
    split: ranked.filter((p) => p.off != null && p.def != null).length,
    thin: ranked.filter((p) => p.thinMinutes).length,
    valuePg: ranked.filter((p) => p.valuePg != null).length,
  };
}

/** "2026" -> "2026-27". */
export function seasonLabelFromStartYear(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

export const SORT_LABELS: Record<PlayerSort, { label: string; short: string }> = {
  overall: { label: "Overall", short: "Overall" },
  off: { label: "Offense", short: "Off" },
  def: { label: "Defense", short: "Def" },
};

export const SORT_COPY: Record<PlayerSort, { label: string; short: string; blurb: string }> = {
  overall: {
    ...SORT_LABELS.overall,
    blurb: "Points added per team game above replacement this season (Offense + Defense).",
  },
  off: {
    ...SORT_LABELS.off,
    blurb: "Offensive points added per team game above replacement this season.",
  },
  def: {
    ...SORT_LABELS.def,
    blurb: "Defensive points saved per team game above replacement this season — positive is better.",
  },
};

/**
 * Single-line summary shown under the active sort tab.
 */
export function sortBlurb(
  sort: PlayerSort,
  hasMvpBundle: boolean,
  hasReplacementScale = true,
  basis: PlayerBasis = DEFAULT_PLAYER_BASIS,
): string {
  if (hasMvpBundle) {
    if (basis === "per_game") {
      switch (sort) {
        case "overall":
          return "Points added per game played above replacement this season (Offense + Defense) — holds aside missed games.";
        case "off":
          return "Offensive points added per game played above replacement this season — holds aside missed games.";
        case "def":
          return "Defensive points saved per game played above replacement this season — positive is better, holds aside missed games.";
      }
    }
    return SORT_COPY[sort].blurb;
  }
  const baseline = hasReplacementScale ? "above replacement" : "vs. league average";
  switch (sort) {
    case "overall":
      return `Points per game ${baseline} (rate × expected minutes / 36).`;
    case "off":
      return `Offensive impact per 36 minutes ${baseline}.`;
    case "def":
      return `Defensive impact per 36 minutes ${baseline} — positive is better.`;
  }
}
