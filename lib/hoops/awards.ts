// Pure All-NBA & All-Star projection helpers — no fs, no SQLite, no server-only imports.

import {
  DEFAULT_PLAYER_BASIS,
  rankPlayers,
} from "./playervalue.ts";
import type { PlayerBasis, RankedPlayer, ReplacementLevels } from "./playervalue.ts";
import type { Conference, PlayerRow, RawMvpMeta } from "./types.ts";

export const SEASON_GAMES = 82;
export const ALL_NBA_MIN_GAMES = 65;
export const ALL_NBA_MAX_MISSED = SEASON_GAMES - ALL_NBA_MIN_GAMES; // 17

/** Gentler injury rule for All-Star: no 65-game cutoff, 35% availability floor
 *  once a team has played at least 10 games, and a square-root availability
 *  discount instead of linear season availability. */
export const ALL_STAR_MIN_AVAIL = 0.35;
export const ALL_STAR_AVAIL_EXPONENT = 0.5;

export type AwardsView = "all_nba" | "all_star";

export const AWARDS_VIEWS: AwardsView[] = ["all_nba", "all_star"];
export const DEFAULT_AWARDS_VIEW: AwardsView = "all_nba";

export function normalizeAwardsView(v: string | null | undefined): AwardsView | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === "all_nba" || s === "all-nba" || s === "allnba") return "all_nba";
  if (s === "all_star" || s === "all-star" || s === "allstar") return "all_star";
  return null;
}

function round2(x: number): number {
  const r = Math.round(x * 100) / 100;
  return r === 0 ? 0 : r;
}

export interface AwardEligibility {
  missed: number;
  maxPossibleGp: number;
  paceGp: number;
  mathematicallyEligible: boolean;
  onPace: boolean;
  missesRemaining: number;
}

export function eligibilityOf(
  gp: number | null,
  teamGp: number | null,
): AwardEligibility | null {
  if (gp == null || teamGp == null || teamGp <= 0) return null;
  const missed = Math.max(0, teamGp - gp);
  const maxPossibleGp = Math.max(0, Math.min(SEASON_GAMES, SEASON_GAMES - missed));
  const paceGp = Math.max(0, Math.min(SEASON_GAMES, Math.round((gp / teamGp) * SEASON_GAMES)));
  return {
    missed,
    maxPossibleGp,
    paceGp,
    mathematicallyEligible: maxPossibleGp >= ALL_NBA_MIN_GAMES,
    onPace: paceGp >= ALL_NBA_MIN_GAMES,
    missesRemaining: Math.max(0, ALL_NBA_MAX_MISSED - missed),
  };
}

export function allStarEligible(gp: number | null, teamGp: number | null): boolean {
  if (gp == null || teamGp == null || teamGp <= 0) return true;
  if (teamGp < 10) return gp >= 1;
  return gp / teamGp >= ALL_STAR_MIN_AVAIL;
}

export interface AwardPlayer {
  player: RankedPlayer;
  conference: Conference | null;
  eligibility: AwardEligibility | null;
  perGameOverall: number | null;
  allStarScore?: number | null;
}

export function allStarScoreOf(
  ap: Pick<AwardPlayer, "player" | "perGameOverall">,
  basis: PlayerBasis,
): number | null {
  if (basis === "per_game") return ap.perGameOverall ?? ap.player.overall;
  if (
    ap.perGameOverall != null &&
    ap.player.gp != null &&
    ap.player.teamGp != null &&
    ap.player.teamGp > 0
  ) {
    const avail = Math.max(0, Math.min(1, ap.player.gp / ap.player.teamGp));
    return ap.perGameOverall > 0
      ? round2(ap.perGameOverall * Math.pow(avail, ALL_STAR_AVAIL_EXPONENT))
      : round2(ap.perGameOverall);
  }
  return ap.player.overall;
}

export interface AllNbaProjection {
  firstTeam: AwardPlayer[];
  secondTeam: AwardPlayer[];
  thirdTeam: AwardPlayer[];
  bubble: AwardPlayer[];
  injuryWatch: AwardPlayer[];
}

export interface ConferenceAllStars {
  starters: AwardPlayer[];
  reserves: AwardPlayer[];
  bubble: AwardPlayer[];
}

export interface AllStarProjection {
  east: ConferenceAllStars;
  west: ConferenceAllStars;
}

function toAwardPlayer(
  player: RankedPlayer,
  teamConferences: Record<string, Conference>,
  perGameById: Map<number, number | null>,
): AwardPlayer {
  return {
    player,
    conference: teamConferences[player.tri] ?? null,
    eligibility: eligibilityOf(player.gp, player.teamGp),
    perGameOverall: perGameById.get(player.athlete_id) ?? null,
  };
}

export function projectAllNba(
  rows: PlayerRow[],
  teamConferences: Record<string, Conference>,
  levels: ReplacementLevels | null,
  basis: PlayerBasis = DEFAULT_PLAYER_BASIS,
  mvpMeta: RawMvpMeta | null = null,
): AllNbaProjection {
  const hasMvpBundle = rows.some((r) => r.mvp != null);
  const ranked = rankPlayers(rows, "overall", null, levels, basis, mvpMeta).filter(
    (p) => p.rank > 0,
  );
  const pgRanked =
    basis === "per_game"
      ? ranked
      : rankPlayers(rows, "overall", null, levels, "per_game", mvpMeta).filter((p) => p.rank > 0);
  const perGameById = new Map<number, number | null>(
    pgRanked.map((p) => [p.athlete_id, p.overall]),
  );

  const wrapped = ranked.map((p) => toAwardPlayer(p, teamConferences, perGameById));
  const pool =
    basis === "season"
      ? wrapped.filter((ap) => ap.eligibility == null || ap.eligibility.mathematicallyEligible)
      : wrapped;

  const firstTeam = pool.slice(0, 5);
  const secondTeam = pool.slice(5, 10);
  const thirdTeam = pool.slice(10, 15);
  const bubble = pool.slice(15, 20);

  let injuryWatch: AwardPlayer[] = [];
  if (basis === "season" && hasMvpBundle) {
    const selectedIds = new Set(
      [...firstTeam, ...secondTeam, ...thirdTeam].map((ap) => ap.player.athlete_id),
    );
    const pgValues = pgRanked
      .map((p) => p.overall)
      .filter((v): v is number => v != null)
      .sort((a, b) => b - a);
    const cutoff = pgValues.length >= 15 ? pgValues[14] : -Infinity;

    injuryWatch = wrapped
      .filter(
        (ap) =>
          !selectedIds.has(ap.player.athlete_id) &&
          ap.eligibility != null &&
          !ap.eligibility.onPace &&
          ap.perGameOverall != null &&
          ap.perGameOverall >= cutoff,
      )
      .sort(
        (a, b) =>
          (b.perGameOverall as number) - (a.perGameOverall as number) ||
          b.player.minutes - a.player.minutes ||
          a.player.name.localeCompare(b.player.name),
      )
      .slice(0, 8);
  }

  return { firstTeam, secondTeam, thirdTeam, bubble, injuryWatch };
}

function sortAllStarPool(pool: AwardPlayer[]): AwardPlayer[] {
  return [...pool].sort((a, b) => {
    const sa = a.allStarScore ?? null;
    const sb = b.allStarScore ?? null;
    if (sa != null && sb != null && sb !== sa) return sb - sa;
    if (sa == null && sb != null) return 1;
    if (sa != null && sb == null) return -1;
    const pa = a.perGameOverall ?? null;
    const pb = b.perGameOverall ?? null;
    if (pa != null && pb != null && pb !== pa) return pb - pa;
    if (pa == null && pb != null) return 1;
    if (pa != null && pb == null) return -1;
    if (b.player.minutes !== a.player.minutes) return b.player.minutes - a.player.minutes;
    return a.player.name.localeCompare(b.player.name);
  });
}

function buildAllStarPools(
  rows: PlayerRow[],
  teamConferences: Record<string, Conference>,
  levels: ReplacementLevels | null,
  basis: PlayerBasis,
  mvpMeta: RawMvpMeta | null,
): { east: AwardPlayer[]; west: AwardPlayer[] } {
  const ranked = rankPlayers(rows, "overall", null, levels, basis, mvpMeta).filter(
    (p) => p.rank > 0,
  );
  const pgRanked =
    basis === "per_game"
      ? ranked
      : rankPlayers(rows, "overall", null, levels, "per_game", mvpMeta).filter((p) => p.rank > 0);
  const perGameById = new Map<number, number | null>(
    pgRanked.map((p) => [p.athlete_id, p.overall]),
  );

  const eastPool: AwardPlayer[] = [];
  const westPool: AwardPlayer[] = [];
  for (const p of ranked) {
    if (basis === "season" && !allStarEligible(p.gp, p.teamGp)) continue;
    const base = toAwardPlayer(p, teamConferences, perGameById);
    const ap: AwardPlayer = {
      ...base,
      allStarScore: allStarScoreOf(base, basis),
    };
    if (ap.conference === "East") eastPool.push(ap);
    else if (ap.conference === "West") westPool.push(ap);
  }

  if (basis === "season") {
    return {
      east: sortAllStarPool(eastPool),
      west: sortAllStarPool(westPool),
    };
  }
  return { east: eastPool, west: westPool };
}

export function projectAllStar(
  rows: PlayerRow[],
  teamConferences: Record<string, Conference>,
  levels: ReplacementLevels | null,
  basis: PlayerBasis = DEFAULT_PLAYER_BASIS,
  mvpMeta: RawMvpMeta | null = null,
): AllStarProjection {
  const { east, west } = buildAllStarPools(rows, teamConferences, levels, basis, mvpMeta);

  const sliceConf = (pool: AwardPlayer[]): ConferenceAllStars => ({
    starters: pool.slice(0, 5),
    reserves: pool.slice(5, 12),
    bubble: pool.slice(12, 15),
  });

  return { east: sliceConf(east), west: sliceConf(west) };
}

// ───────────────────────────────────────────────────────────────────────────
// ALL-STAR LOCK SNAPSHOT & PREDICTED VS. ACTUAL COMPARISON
// ───────────────────────────────────────────────────────────────────────────

export interface LockedAwardSnapshotPlayer {
  athlete_id: number;
  name: string;
  tri: string;
  gp: number | null;
  team_gp: number | null;
  /** The gentle All-Star score that ranked this player at lock time. */
  overall: number | null;
  per_game_overall: number | null;
  off: number | null;
  def: number | null;
  ppg: number | null;
  rpg: number | null;
  apg: number | null;
  ts_pct: number | null;
  mpg: number | null;
  /** 1-based conference rank at lock time. */
  conf_rank: number;
}

export interface LockedAllStarRankEntry {
  conf_rank: number;
  overall: number | null;
  gp: number | null;
  team_gp: number | null;
  tri: string;
  name: string;
}

export interface ActualAllStarEntry {
  athlete_id?: number | null;
  name: string;
  tri: string;
  role: "starter" | "reserve";
  replacement?: boolean;
}

export interface LockedAllStarConference {
  starters: LockedAwardSnapshotPlayer[];
  reserves: LockedAwardSnapshotPlayer[];
  bubble: LockedAwardSnapshotPlayer[];
}

export interface LockedAllStar {
  locked_at: string; // YYYY-MM-DD
  as_of: string; // YYYY-MM-DD
  predicted: {
    east: LockedAllStarConference;
    west: LockedAllStarConference;
    ranks?: {
      east?: Record<string, LockedAllStarRankEntry>;
      west?: Record<string, LockedAllStarRankEntry>;
    };
  };
  actual: {
    announced_at?: string | null;
    east: ActualAllStarEntry[];
    west: ActualAllStarEntry[];
  } | null;
}

export interface AwardsLocksFile {
  seasons: Record<string, { all_star?: LockedAllStar | null }>;
}

export type PredictedOutcome = "exact" | "role_swap" | "miss" | "pending";

export interface ComparedPredictedPlayer {
  player: LockedAwardSnapshotPlayer;
  predictedRole: "starter" | "reserve";
  outcome: PredictedOutcome;
  actualRole: "starter" | "reserve" | null;
  replacement?: boolean;
}

export interface MissedActualAllStar {
  actual: ActualAllStarEntry;
  predictedConfRank: number | null;
  predictedOverall: number | null;
  gp: number | null;
  team_gp: number | null;
}

export interface ConferenceAllStarComparison {
  conference: "east" | "west";
  hasActual: boolean;
  predictedCount: number;
  actualCount: number;
  hits: number;
  starterHits: number;
  roleSwaps: number;
  starters: ComparedPredictedPlayer[];
  reserves: ComparedPredictedPlayer[];
  missedActuals: MissedActualAllStar[];
}

export interface AllStarComparison {
  lockedAt: string;
  asOf: string;
  announcedAt: string | null;
  hasActual: boolean;
  totalPredicted: number;
  totalActual: number;
  totalHits: number;
  totalStarterHits: number;
  totalRoleSwaps: number;
  east: ConferenceAllStarComparison;
  west: ConferenceAllStarComparison;
}

/** Accent-fold, lowercase, strip punctuation, and collapse whitespace for resilient name matching. */
export function normalizePlayerMatchName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function toSnapshotPlayer(ap: AwardPlayer, confRank: number): LockedAwardSnapshotPlayer {
  const p = ap.player;
  return {
    athlete_id: p.athlete_id,
    name: p.name,
    tri: p.tri,
    gp: p.gp,
    team_gp: p.teamGp,
    overall: ap.allStarScore ?? p.overall,
    per_game_overall: ap.perGameOverall,
    off: p.off,
    def: p.def,
    ppg: p.ppg,
    rpg: p.rpg,
    apg: p.apg,
    ts_pct: p.tsPct,
    mpg: p.mpg,
    conf_rank: confRank,
  };
}

function toRankMap(pool: AwardPlayer[]): Record<string, LockedAllStarRankEntry> {
  const map: Record<string, LockedAllStarRankEntry> = {};
  pool.forEach((ap, i) => {
    const p = ap.player;
    map[String(p.athlete_id)] = {
      conf_rank: i + 1,
      overall: ap.allStarScore ?? p.overall,
      gp: p.gp,
      team_gp: p.teamGp,
      tri: p.tri,
      name: p.name,
    };
  });
  return map;
}

export function buildAllStarLockSnapshot(
  rows: PlayerRow[],
  teamConferences: Record<string, Conference>,
  levels: ReplacementLevels | null,
  mvpMeta: RawMvpMeta | null,
  asOf: string,
  lockedAt: string,
): LockedAllStar {
  const { east, west } = buildAllStarPools(rows, teamConferences, levels, "season", mvpMeta);

  const snapshotConf = (pool: AwardPlayer[]): LockedAllStarConference => ({
    starters: pool.slice(0, 5).map((ap, i) => toSnapshotPlayer(ap, i + 1)),
    reserves: pool.slice(5, 12).map((ap, i) => toSnapshotPlayer(ap, i + 6)),
    bubble: pool.slice(12, 15).map((ap, i) => toSnapshotPlayer(ap, i + 13)),
  });

  return {
    locked_at: lockedAt,
    as_of: asOf,
    predicted: {
      east: snapshotConf(east),
      west: snapshotConf(west),
      ranks: {
        east: toRankMap(east),
        west: toRankMap(west),
      },
    },
    actual: null,
  };
}

function findMatchingActualIndex(
  player: LockedAwardSnapshotPlayer,
  actualList: ActualAllStarEntry[],
  usedIndices: Set<number>,
): number {
  const idMatch = actualList.findIndex(
    (a, idx) => !usedIndices.has(idx) && a.athlete_id != null && a.athlete_id === player.athlete_id,
  );
  if (idMatch !== -1) return idMatch;

  const targetName = normalizePlayerMatchName(player.name);
  return actualList.findIndex(
    (a, idx) => !usedIndices.has(idx) && normalizePlayerMatchName(a.name) === targetName,
  );
}

function lookupLockedRank(
  entry: ActualAllStarEntry,
  bubble: LockedAwardSnapshotPlayer[],
  ranks: Record<string, LockedAllStarRankEntry> | undefined,
): { conf_rank: number | null; overall: number | null; gp: number | null; team_gp: number | null } {
  const targetName = normalizePlayerMatchName(entry.name);

  const bubbleHit = bubble.find(
    (b) =>
      (entry.athlete_id != null && b.athlete_id === entry.athlete_id) ||
      normalizePlayerMatchName(b.name) === targetName,
  );
  if (bubbleHit) {
    return {
      conf_rank: bubbleHit.conf_rank,
      overall: bubbleHit.overall,
      gp: bubbleHit.gp,
      team_gp: bubbleHit.team_gp,
    };
  }

  if (ranks) {
    if (entry.athlete_id != null && ranks[String(entry.athlete_id)]) {
      const r = ranks[String(entry.athlete_id)];
      return {
        conf_rank: r.conf_rank,
        overall: r.overall,
        gp: r.gp,
        team_gp: r.team_gp,
      };
    }
    for (const r of Object.values(ranks)) {
      if (normalizePlayerMatchName(r.name) === targetName) {
        return {
          conf_rank: r.conf_rank,
          overall: r.overall,
          gp: r.gp,
          team_gp: r.team_gp,
        };
      }
    }
  }

  return { conf_rank: null, overall: null, gp: null, team_gp: null };
}

function compareConference(
  conference: "east" | "west",
  predicted: LockedAllStarConference,
  ranks: Record<string, LockedAllStarRankEntry> | undefined,
  actualList: ActualAllStarEntry[],
): ConferenceAllStarComparison {
  const hasActual = actualList.length > 0;
  const hasStartersAnnounced = actualList.some((a) => a.role === "starter");
  const hasReservesAnnounced =
    actualList.some((a) => a.role === "reserve") || actualList.length > 5;

  const usedIndices = new Set<number>();

  const scorePlayer = (
    player: LockedAwardSnapshotPlayer,
    predictedRole: "starter" | "reserve",
  ): ComparedPredictedPlayer => {
    const matchIdx = findMatchingActualIndex(player, actualList, usedIndices);
    if (matchIdx !== -1) {
      usedIndices.add(matchIdx);
      const matched = actualList[matchIdx];
      return {
        player,
        predictedRole,
        outcome: matched.role === predictedRole ? "exact" : "role_swap",
        actualRole: matched.role,
        replacement: matched.replacement,
      };
    }

    let outcome: PredictedOutcome = "pending";
    if (hasActual) {
      if (predictedRole === "starter") {
        outcome = hasStartersAnnounced ? "miss" : "pending";
      } else {
        outcome = hasReservesAnnounced ? "miss" : "pending";
      }
    }
    return {
      player,
      predictedRole,
      outcome,
      actualRole: null,
    };
  };

  const starters = predicted.starters.map((p) => scorePlayer(p, "starter"));
  const reserves = predicted.reserves.map((p) => scorePlayer(p, "reserve"));
  const allPredicted = [...starters, ...reserves];

  const hits = allPredicted.filter(
    (c) => c.outcome === "exact" || c.outcome === "role_swap",
  ).length;
  const starterHits = starters.filter((c) => c.outcome === "exact").length;
  const roleSwaps = allPredicted.filter((c) => c.outcome === "role_swap").length;

  const missedActuals: MissedActualAllStar[] = [];
  actualList.forEach((actual, idx) => {
    if (usedIndices.has(idx)) return;
    const found = lookupLockedRank(actual, predicted.bubble, ranks);
    missedActuals.push({
      actual,
      predictedConfRank: found.conf_rank,
      predictedOverall: found.overall,
      gp: found.gp,
      team_gp: found.team_gp,
    });
  });

  return {
    conference,
    hasActual,
    predictedCount: allPredicted.length,
    actualCount: actualList.length,
    hits,
    starterHits,
    roleSwaps,
    starters,
    reserves,
    missedActuals,
  };
}

export function compareAllStarLock(lock: LockedAllStar): AllStarComparison {
  const eastActual = lock.actual?.east ?? [];
  const westActual = lock.actual?.west ?? [];
  const east = compareConference("east", lock.predicted.east, lock.predicted.ranks?.east, eastActual);
  const west = compareConference("west", lock.predicted.west, lock.predicted.ranks?.west, westActual);

  return {
    lockedAt: lock.locked_at,
    asOf: lock.as_of,
    announcedAt: lock.actual?.announced_at ?? null,
    hasActual: east.hasActual || west.hasActual,
    totalPredicted: east.predictedCount + west.predictedCount,
    totalActual: east.actualCount + west.actualCount,
    totalHits: east.hits + west.hits,
    totalStarterHits: east.starterHits + west.starterHits,
    totalRoleSwaps: east.roleSwaps + west.roleSwaps,
    east,
    west,
  };
}
