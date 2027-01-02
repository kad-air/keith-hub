#!/usr/bin/env node
//
// Snapshot the current All-Star projection into `hoops-data/awards_locks.json`.
//
// Usage:
//   npm run hoops:lock:allstar
//   npm run hoops:lock:allstar -- --db /path/to/the-feed.db
//   npm run hoops:lock:allstar -- --from-json /path/to/hoops_players.json [--teams-json /path/to/hoops_teams.json]
//   npm run hoops:lock:allstar -- --locked-at 2027-01-29 --season 2026 [--force]

import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildAllStarLockSnapshot } from "../lib/hoops/awards.ts";
import type { AwardsLocksFile } from "../lib/hoops/awards.ts";
import { playerRowsFromBundle, replacementLevelsOf } from "../lib/hoops/playervalue.ts";
import type {
  Conference,
  PlayerRow,
  RawMvpMeta,
  RawPlayerExplain,
  RawPlayerGameRates,
  RawPlayerMvp,
  RawPlayerPer36,
  RawPlayersFile,
  RawTeamsFile,
} from "../lib/hoops/types.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCKS_PATH = path.join(ROOT, "hoops-data", "awards_locks.json");
const DEFAULT_DB_PATH = path.join(ROOT, "data", "the-feed.db");
const DEFAULT_TEAMS_JSON = path.join(ROOT, "hoops-data", "hoops_teams.json");

interface CliArgs {
  dbPath: string | null;
  fromJson: string | null;
  teamsJson: string | null;
  seasonOverride: number | null;
  lockedAt: string;
  force: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  let dbPath: string | null = null;
  let fromJson: string | null = null;
  let teamsJson: string | null = null;
  let seasonOverride: number | null = null;
  let lockedAt = new Date().toISOString().slice(0, 10);
  let force = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--db" && argv[i + 1]) {
      dbPath = argv[++i];
    } else if (arg === "--from-json" && argv[i + 1]) {
      fromJson = argv[++i];
    } else if (arg === "--teams-json" && argv[i + 1]) {
      teamsJson = argv[++i];
    } else if (arg === "--season" && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 2000) {
        throw new Error(`Invalid --season value: ${argv[i]}`);
      }
      seasonOverride = n;
    } else if (arg === "--locked-at" && argv[i + 1]) {
      lockedAt = argv[++i].slice(0, 10);
    } else if (arg === "--force") {
      force = true;
    } else {
      throw new Error(`Unknown or incomplete flag: ${arg}`);
    }
  }

  return { dbPath, fromJson, teamsJson, seasonOverride, lockedAt, force };
}

interface SnapshotInputs {
  rows: PlayerRow[];
  teamConferences: Record<string, Conference>;
  replacementPer36: number;
  replacementTiltPer36: number | null;
  mvpMeta: RawMvpMeta | null;
  asOf: string;
  seasonStartYear: number;
  sourceLabel: string;
}

function loadFromJson(playersPath: string, teamsPathArg: string | null): SnapshotInputs {
  const absPlayers = path.resolve(playersPath);
  const siblingTeams = path.join(path.dirname(absPlayers), "hoops_teams.json");
  const absTeams = path.resolve(
    teamsPathArg ?? (fs.existsSync(siblingTeams) ? siblingTeams : DEFAULT_TEAMS_JSON),
  );
  if (!fs.existsSync(absPlayers)) throw new Error(`Players JSON not found: ${absPlayers}`);
  if (!fs.existsSync(absTeams)) throw new Error(`Teams JSON not found: ${absTeams}`);

  const playersFile = JSON.parse(fs.readFileSync(absPlayers, "utf-8")) as RawPlayersFile;
  const teamsFile = JSON.parse(fs.readFileSync(absTeams, "utf-8")) as RawTeamsFile;

  const teamConferences: Record<string, Conference> = {};
  for (const [tri, t] of Object.entries(teamsFile.teams)) teamConferences[tri] = t.conference;

  const mvpMeta = playersFile.mvp_meta ?? null;
  const asOf = (mvpMeta?.as_of ?? playersFile.value_as_of).slice(0, 10);
  const seasonStartYear = mvpMeta?.season_start_year ?? playersFile.season_start_year;

  return {
    rows: playerRowsFromBundle(playersFile),
    teamConferences,
    replacementPer36: playersFile.replacement_per36,
    replacementTiltPer36: playersFile.replacement_tilt_per36 ?? null,
    mvpMeta,
    asOf,
    seasonStartYear,
    sourceLabel: absPlayers,
  };
}

interface DbPlayerRow {
  athlete_id: number;
  nba_player_id: number | null;
  tri: string;
  name: string;
  minutes: number;
  value_per36: number | null;
  value_off_per36: number | null;
  value_def_per36: number | null;
  game_rates: string | null;
  per36: string | null;
  stack_net_per36: number | null;
  stack_off_per36: number | null;
  stack_def_per36: number | null;
  expected_minutes: number | null;
  value_pg: number | null;
  evidence: string | null;
  value_per36_above_replacement?: number | null;
  value_per_game_above_replacement?: number | null;
  explain_json?: string | null;
  mvp_json?: string | null;
}

function loadFromDb(dbPath: string): SnapshotInputs {
  const absDb = path.resolve(dbPath);
  if (!fs.existsSync(absDb)) throw new Error(`SQLite DB not found: ${absDb}`);
  const db = new Database(absDb, { readonly: true });
  try {
    const paramRow = db
      .prepare(
        `SELECT replacement_per36, replacement_tilt_per36, value_as_of,
                schedule_season_start_year, mvp_meta_json
         FROM hoops_params WHERE id = 1`,
      )
      .get() as
      | {
          replacement_per36: number;
          replacement_tilt_per36: number | null;
          value_as_of: string;
          schedule_season_start_year: number | null;
          mvp_meta_json: string | null;
        }
      | undefined;
    if (!paramRow) throw new Error(`hoops_params is empty in ${absDb}`);

    const teamRows = db.prepare(`SELECT tri, conference FROM hoops_teams`).all() as Array<{
      tri: string;
      conference: Conference;
    }>;
    const teamConferences: Record<string, Conference> = {};
    for (const t of teamRows) teamConferences[t.tri] = t.conference;

    const playerRows = db
      .prepare(`SELECT * FROM hoops_players ORDER BY name ASC`)
      .all() as DbPlayerRow[];
    const rows: PlayerRow[] = playerRows.map((r) => ({
      athlete_id: r.athlete_id,
      nba_player_id: r.nba_player_id,
      tri: r.tri,
      name: r.name,
      minutes: r.minutes,
      value_per36: r.value_per36,
      value_off_per36: r.value_off_per36 ?? null,
      value_def_per36: r.value_def_per36 ?? null,
      game_rates: r.game_rates ? (JSON.parse(r.game_rates) as RawPlayerGameRates) : null,
      per36: r.per36 ? (JSON.parse(r.per36) as RawPlayerPer36) : null,
      stack_net_per36: r.stack_net_per36 ?? null,
      stack_off_per36: r.stack_off_per36 ?? null,
      stack_def_per36: r.stack_def_per36 ?? null,
      expected_minutes: r.expected_minutes ?? null,
      value_pg: r.value_pg ?? null,
      evidence: r.evidence ?? null,
      value_per36_above_replacement: r.value_per36_above_replacement ?? null,
      value_per_game_above_replacement: r.value_per_game_above_replacement ?? null,
      explain: r.explain_json ? (JSON.parse(r.explain_json) as RawPlayerExplain) : null,
      mvp: r.mvp_json ? (JSON.parse(r.mvp_json) as RawPlayerMvp) : null,
    }));

    const mvpMeta = paramRow.mvp_meta_json ? (JSON.parse(paramRow.mvp_meta_json) as RawMvpMeta) : null;
    const asOf = (mvpMeta?.as_of ?? paramRow.value_as_of).slice(0, 10);
    const seasonStartYear = mvpMeta?.season_start_year ?? paramRow.schedule_season_start_year;
    if (seasonStartYear == null) {
      throw new Error(`Could not determine season_start_year from ${absDb}; pass --season <year>.`);
    }

    return {
      rows,
      teamConferences,
      replacementPer36: paramRow.replacement_per36,
      replacementTiltPer36: paramRow.replacement_tilt_per36 ?? null,
      mvpMeta,
      asOf,
      seasonStartYear,
      sourceLabel: absDb,
    };
  } finally {
    db.close();
  }
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const inputs = args.fromJson
    ? loadFromJson(args.fromJson, args.teamsJson)
    : loadFromDb(args.dbPath ?? DEFAULT_DB_PATH);

  const seasonYear = args.seasonOverride ?? inputs.seasonStartYear;
  const levels = replacementLevelsOf(inputs.replacementPer36, inputs.replacementTiltPer36);
  const snapshot = buildAllStarLockSnapshot(
    inputs.rows,
    inputs.teamConferences,
    levels,
    inputs.mvpMeta,
    inputs.asOf,
    args.lockedAt,
  );

  let existing: AwardsLocksFile = { seasons: {} };
  if (fs.existsSync(LOCKS_PATH)) {
    const parsed = JSON.parse(fs.readFileSync(LOCKS_PATH, "utf-8")) as Partial<AwardsLocksFile>;
    if (parsed && typeof parsed === "object" && parsed.seasons && typeof parsed.seasons === "object") {
      existing = { seasons: parsed.seasons };
    }
  }

  const key = String(seasonYear);
  const prevLock = existing.seasons[key]?.all_star ?? null;
  if (prevLock?.actual && !args.force) {
    snapshot.actual = prevLock.actual;
  }

  existing.seasons[key] = {
    ...(existing.seasons[key] ?? {}),
    all_star: snapshot,
  };

  fs.mkdirSync(path.dirname(LOCKS_PATH), { recursive: true });
  fs.writeFileSync(LOCKS_PATH, `${JSON.stringify(existing, null, 2)}\n`, "utf-8");

  console.log(`Locked All-Star snapshot for season ${key} (as of ${inputs.asOf}, locked ${args.lockedAt})`);
  console.log(`Source: ${inputs.sourceLabel}`);
  console.log(`Output: ${LOCKS_PATH}`);
  if (prevLock?.actual && !args.force) {
    console.log("Note: preserved existing 'actual' selections (pass --force to clear).");
  }
  for (const [label, conf] of [
    ["East", snapshot.predicted.east],
    ["West", snapshot.predicted.west],
  ] as const) {
    console.log(`\n${label} Starters:`);
    for (const p of conf.starters) {
      const score = p.overall == null ? "—" : p.overall.toFixed(2);
      console.log(`  ${String(p.conf_rank).padStart(2)}. ${p.name} (${p.tri})  ${score}`);
    }
    console.log(`${label} Reserves:`);
    for (const p of conf.reserves) {
      const score = p.overall == null ? "—" : p.overall.toFixed(2);
      console.log(`  ${String(p.conf_rank).padStart(2)}. ${p.name} (${p.tri})  ${score}`);
    }
  }
}

main();
