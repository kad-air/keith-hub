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

export interface AwardPlayer {
  player: RankedPlayer;
  conference: Conference | null;
  eligibility: AwardEligibility | null;
  perGameOverall: number | null;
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

export function projectAllStar(
  rows: PlayerRow[],
  teamConferences: Record<string, Conference>,
  levels: ReplacementLevels | null,
  basis: PlayerBasis = DEFAULT_PLAYER_BASIS,
  mvpMeta: RawMvpMeta | null = null,
): AllStarProjection {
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
    const ap = toAwardPlayer(p, teamConferences, perGameById);
    if (ap.conference === "East") eastPool.push(ap);
    else if (ap.conference === "West") westPool.push(ap);
  }

  const sliceConf = (pool: AwardPlayer[]): ConferenceAllStars => ({
    starters: pool.slice(0, 5),
    reserves: pool.slice(5, 12),
    bubble: pool.slice(12, 15),
  });

  return { east: sliceConf(eastPool), west: sliceConf(westPool) };
}
