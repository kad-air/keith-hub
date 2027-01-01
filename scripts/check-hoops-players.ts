#!/usr/bin/env node
//
// The player-rankings gate. Runs as `prebuild`, so `npm run build` is also the
// gate for /hoops/sim/players.
//
//   npm run check:hoops:players   (standalone)
//   npm run build                 (runs this first via prebuild)

import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import {
  PLAYER_SORTS,
  defaultSortFor,
  filterPlayers,
  normalizePlayerBasis,
  normalizePlayerSort,
  playerRowsFromBundle,
  rankPlayers,
  rankRosterByPredictive,
  replacementLevelsOf,
} from "../lib/hoops/playervalue.ts";
import type { RankedPlayer, ReplacementLevels } from "../lib/hoops/playervalue.ts";
import type { PlayerRow, RawPlayersFile } from "../lib/hoops/types.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "hoops-data");

const problems: string[] = [];
const notes: string[] = [];

function fail(msg: string): void {
  problems.push(msg);
}
function check(cond: boolean, msg: string): void {
  if (!cond) fail(msg);
}

const ROUNDING_TOL = 1e-3;

function foldName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const players = ((): RawPlayersFile | null => {
  const p = path.join(DATA, "hoops_players.json");
  if (!fs.existsSync(p)) {
    fail(`hoops_players.json: missing. Run \`uv run hoops export-hub ${DATA}\` from ~/Code/hoops-sim.`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(p, "utf-8")) as RawPlayersFile;
  } catch (err) {
    fail(`hoops_players.json: not valid JSON — ${(err as Error).message}`);
    return null;
  }
})();

const paramsConstants = ((): Record<string, number> | null => {
  const p = path.join(DATA, "hoops_params.json");
  if (!fs.existsSync(p)) return null;
  try {
    return (JSON.parse(fs.readFileSync(p, "utf-8")) as { constants?: Record<string, number> })
      .constants ?? null;
  } catch {
    return null;
  }
})();

// ──────────────────────────────────────────────── 1. the sign convention ──

function checkSplitIdentity(rows: ReturnType<typeof playerRowsFromBundle>): void {
  const split = rows.filter((r) => r.value_off_per36 != null && r.value_def_per36 != null);
  check(
    split.length > 0,
    "hoops_players.json: not one player carries value_off_per36/value_def_per36 — " +
      "/hoops/sim/players has nothing to render. Re-export from hoops-sim.",
  );
  if (split.length === 0) return;

  const half = rows.filter(
    (r) => (r.value_off_per36 == null) !== (r.value_def_per36 == null),
  );
  check(
    half.length === 0,
    `hoops_players.json: ${half.length} player(s) carry exactly one half of the off/def split ` +
      `(e.g. ${half[0]?.name}) — it must be both or neither`,
  );

  const orphan = split.filter((r) => r.value_per36 == null);
  check(
    orphan.length === 0,
    `hoops_players.json: ${orphan.length} player(s) have an off/def split but no value_per36 ` +
      `(e.g. ${orphan[0]?.name})`,
  );

  const reconciles = split.filter(
    (r) =>
      r.value_per36 != null &&
      Math.abs(r.value_off_per36! + r.value_def_per36! - r.value_per36) <= ROUNDING_TOL,
  );
  check(
    reconciles.length === split.length,
    `off + def must equal value_per36: it does for only ${reconciles.length} of ${split.length} ` +
      `players. A player's value splits ADDITIVELY.`,
  );

  const minusForm = split.filter(
    (r) =>
      r.value_per36 != null &&
      Math.abs(r.value_off_per36! - r.value_def_per36! - r.value_per36) <= ROUNDING_TOL,
  );
  check(
    minusForm.length < split.length * 0.1,
    `off − def reconciles to value_per36 for ${minusForm.length} of ${split.length} players. ` +
      `That is the TEAM convention, not the player one — the defense sign looks inverted.`,
  );
  notes.push(
    `split: off + def reconciles for ${reconciles.length}/${split.length}; ` +
      `off − def for ${minusForm.length} (the minus form must stay rare)`,
  );

  // Unified single-season MVP exact 2-decimal display additivity:
  const mvpRows = rows.filter((r) => r.mvp != null);
  if (mvpRows.length > 0) {
    check(
      players?.mvp_meta != null,
      "hoops_players.json: players carry mvp blocks without a top-level mvp_meta block",
    );
    check(
      mvpRows.length >= 400,
      `hoops_players.json: expected >= 400 rostered players with season mvp blocks, got ${mvpRows.length}`,
    );
    const badMvpAdd = mvpRows.filter(
      (r) => Math.round((r.mvp!.off + r.mvp!.def) * 100) / 100 !== r.mvp!.overall,
    );
    check(
      badMvpAdd.length === 0,
      `mvp: ${badMvpAdd.length} player(s) violate exact rounded Off + Def === Overall (e.g. ${badMvpAdd[0]?.name})`,
    );
    const zeroGpMvp = mvpRows.filter((r) => r.mvp!.gp <= 0);
    check(
      zeroGpMvp.length === 0,
      `mvp: ${zeroGpMvp.length} player(s) carry an mvp block with gp <= 0`,
    );
    notes.push(
      `mvp: ${mvpRows.length}/${rows.length} players carry season MVP values with exact 2-decimal Off + Def === Overall`,
    );
  }
}

// ──────────────────────────────────────── 2. external basketball anchors ──

const DEFENCE_FIRST = [
  "Rudy Gobert",
  "Victor Wembanyama",
  "Dyson Daniels",
  "Clint Capela",
];
const OFFENCE_FIRST = [
  "Stephen Curry",
  "Trae Young",
  "Luka Doncic",
  "Nikola Jokic",
];
const MIN_ANCHORS_PER_GROUP = 3;

function checkExternalAnchors(rows: ReturnType<typeof playerRowsFromBundle>): void {
  const byName = new Map(rows.map((r) => [foldName(r.name), r]));

  const run = (names: string[], want: "def" | "off", label: string): void => {
    const found = names
      .map((n) => ({ n, row: byName.get(foldName(n)) }))
      .filter((x) => x.row && x.row.value_off_per36 != null && x.row.value_def_per36 != null);
    check(
      found.length >= MIN_ANCHORS_PER_GROUP,
      `only ${found.length} of ${names.length} ${label} anchors are in this bundle with a split ` +
        `(need ${MIN_ANCHORS_PER_GROUP}).`,
    );
    for (const { n, row } of found) {
      const off = row!.value_off_per36!;
      const def = row!.value_def_per36!;
      const ok = want === "def" ? def > off : off > def;
      check(
        ok,
        `${n} reads off ${off.toFixed(2)} / def ${def.toFixed(2)} — contradicts real NBA ${label} profile.`,
      );
    }
    notes.push(`${label} anchors: ${found.length} checked, all ${want} > ${want === "def" ? "off" : "def"}`);
  };

  run(DEFENCE_FIRST, "def", "defense-first");
  run(OFFENCE_FIRST, "off", "offense-first");
}

// ──────────────────────────────── 3. the split survives the trip to SQLite ──

const STACK_COLS = [
  "stack_net_per36",
  "stack_off_per36",
  "stack_def_per36",
  "expected_minutes",
  "value_pg",
  "evidence",
] as const;

const REPLACEMENT_COLS = ["value_per36_above_replacement", "value_per_game_above_replacement"] as const;

async function checkReadModelRoundTrip(
  rows: ReturnType<typeof playerRowsFromBundle>,
  syntheticStackRows: PlayerRow[],
): Promise<void> {
  const problemsAtEntry = problems.length;

  const importSrc = fs.readFileSync(path.join(ROOT, "lib/hoops/import.ts"), "utf-8");
  const m = importSrc.match(
    /INSERT INTO hoops_players\s*\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)/,
  );
  if (!m) {
    fail("lib/hoops/import.ts: could not find the hoops_players INSERT — has it been rewritten?");
    return;
  }
  const cols = m[1].split(",").map((c) => c.trim()).filter(Boolean);
  const placeholders = m[2].split(",").map((c) => c.trim()).filter(Boolean);
  check(
    cols.length === placeholders.length,
    `lib/hoops/import.ts: the hoops_players INSERT names ${cols.length} columns but binds ` +
      `${placeholders.length} placeholders`,
  );
  for (const c of [
    "value_off_per36",
    "value_def_per36",
    ...STACK_COLS,
    ...REPLACEMENT_COLS,
    "mvp_json",
  ]) {
    check(
      cols.includes(c),
      `lib/hoops/import.ts: the hoops_players INSERT does not write ${c}`,
    );
  }
  const mp = importSrc.match(/INSERT INTO hoops_params\s*\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)/);
  check(
    !!mp && mp[1].includes("mvp_meta_json"),
    "lib/hoops/import.ts: hoops_params INSERT does not write mvp_meta_json",
  );

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hoops-players-check-"));
  const cwd = process.cwd();
  let db: import("better-sqlite3").Database | null = null;
  try {
    process.chdir(tmp);
    const { getDb } = await import(path.join(ROOT, "lib/db.ts"));
    db = getDb() as import("better-sqlite3").Database;

    const schemaCols = (
      db.prepare(`PRAGMA table_info(hoops_players)`).all() as Array<{ name: string }>
    ).map((c) => c.name);
    const paramSchemaCols = (
      db.prepare(`PRAGMA table_info(hoops_params)`).all() as Array<{ name: string }>
    ).map((c) => c.name);
    for (const c of [
      "value_off_per36",
      "value_def_per36",
      ...STACK_COLS,
      ...REPLACEMENT_COLS,
      "mvp_json",
    ]) {
      check(
        schemaCols.includes(c),
        `lib/db.ts: hoops_players has no ${c} column`,
      );
    }
    check(paramSchemaCols.includes("mvp_meta_json"), "lib/db.ts: hoops_params has no mvp_meta_json column");

    const unknown = cols.filter((c) => !schemaCols.includes(c));
    check(
      unknown.length === 0,
      `lib/hoops/import.ts writes column(s) lib/db.ts does not declare: ${unknown.join(", ")}`,
    );

    if (problems.length > problemsAtEntry) return;

    const ins = db.prepare(
      `INSERT INTO hoops_players (${cols.join(", ")}) VALUES (${placeholders.join(", ")})`,
    );
    const bindValues = (p: PlayerRow): unknown[] =>
      cols.map((c) => {
        if (c === "tri") return p.tri;
        if (c === "game_rates") return p.game_rates ? JSON.stringify(p.game_rates) : null;
        if (c === "per36") return p.per36 ? JSON.stringify(p.per36) : null;
        if (c === "explain_json") return p.explain ? JSON.stringify(p.explain) : null;
        if (c === "mvp_json") return p.mvp ? JSON.stringify(p.mvp) : null;
        return (p as unknown as Record<string, unknown>)[c] ?? null;
      });

    const sample = rows
      .filter((r) => r.value_off_per36 != null && r.value_def_per36 != null)
      .slice(0, 25);
    for (const p of sample) ins.run(...bindValues(p));

    const back = db
      .prepare(
        `SELECT athlete_id, value_per36, value_off_per36, value_def_per36, mvp_json FROM hoops_players`,
      )
      .all() as Array<{
      athlete_id: number;
      value_per36: number | null;
      value_off_per36: number | null;
      value_def_per36: number | null;
      mvp_json: string | null;
    }>;
    check(
      back.length === sample.length,
      `read-model round trip: wrote ${sample.length} players, read back ${back.length}`,
    );
    const byId = new Map(back.map((r) => [r.athlete_id, r]));
    let mismatched = 0;
    for (const p of sample) {
      const r = byId.get(p.athlete_id);
      const expectedMvp = p.mvp ? JSON.stringify(p.mvp) : null;
      if (
        !r ||
        r.value_off_per36 !== p.value_off_per36 ||
        r.value_def_per36 !== p.value_def_per36 ||
        r.value_per36 !== p.value_per36 ||
        r.mvp_json !== expectedMvp
      ) {
        mismatched += 1;
      }
    }
    check(
      mismatched === 0,
      `read-model round trip: ${mismatched} of ${sample.length} players came back with a ` +
        `different value/mvp than went in`,
    );
    notes.push(
      `read model: ${cols.length}-column INSERT agrees with the real DDL; ` +
        `${sample.length} players round-tripped split + mvp_json intact`,
    );

    check(syntheticStackRows.length > 0, "checkReadModelRoundTrip: no synthetic stack rows supplied");
    for (const p of syntheticStackRows) ins.run(...bindValues(p));
    const ALL_STACK_COLS = [...STACK_COLS, ...REPLACEMENT_COLS] as const;
    const stackBack = db
      .prepare(
        `SELECT athlete_id, ${ALL_STACK_COLS.join(", ")} FROM hoops_players ` +
          `WHERE athlete_id >= 900000000`,
      )
      .all() as Array<
      { athlete_id: number } & Record<(typeof ALL_STACK_COLS)[number], number | string | null>
    >;
    check(
      stackBack.length === syntheticStackRows.length,
      `stack round trip: wrote ${syntheticStackRows.length} synthetic players, read back ` +
        `${stackBack.length}`,
    );
    const stackById = new Map(stackBack.map((r) => [r.athlete_id, r]));
    let stackMismatched = 0;
    for (const p of syntheticStackRows) {
      const r = stackById.get(p.athlete_id);
      if (!r || ALL_STACK_COLS.some((c) => r[c] !== (p as unknown as Record<string, unknown>)[c])) {
        stackMismatched += 1;
      }
    }
    check(
      stackMismatched === 0,
      `stack round trip: ${stackMismatched} of ${syntheticStackRows.length} synthetic players ` +
        `came back with a different stack field than went in`,
    );
    notes.push(
      `stack round trip: ${syntheticStackRows.length} synthetic players round-tripped all ` +
        `${ALL_STACK_COLS.length} stack + replacement-level fields intact`,
    );
  } finally {
    try {
      db?.close();
    } catch {
      /* ignore */
    }
    process.chdir(cwd);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ────────────────────────────────────────────── 4. the ranking the page uses ──

function checkRanking(rows: ReturnType<typeof playerRowsFromBundle>): void {
  const floor = paramsConstants?.absorption_rotation_floor_minutes ?? null;
  check(
    floor != null,
    "hoops_params.json: no absorption_rotation_floor_minutes constant",
  );
  check(
    PLAYER_SORTS.join(",") === "overall,off,def",
    `PLAYER_SORTS expected "overall,off,def", got "${PLAYER_SORTS.join(",")}"`,
  );
  check(
    normalizePlayerSort("value") === "overall" &&
      normalizePlayerSort("net") === "overall" &&
      normalizePlayerSort("overall") === "overall" &&
      normalizePlayerSort("off") === "off" &&
      normalizePlayerSort("def") === "def",
    "normalizePlayerSort must map legacy value/net deep links cleanly to overall",
  );
  check(
    normalizePlayerBasis("season") === "season" &&
      normalizePlayerBasis("per_game") === "per_game" &&
      normalizePlayerBasis("per-game") === "per_game" &&
      normalizePlayerBasis("pg") === "per_game" &&
      normalizePlayerBasis("bogus") === null,
    "normalizePlayerBasis must normalize valid bases and reject unknown strings",
  );

  const ranked = rankPlayers(rows, "overall", floor);
  check(ranked.length === rows.length, "rankPlayers dropped players — every roster spot must survive");

  const rankable = ranked.filter((p) => p.rank > 0);
  const unranked = ranked.filter((p) => p.rank === 0);

  const bad = rankable.findIndex((p, i) => p.rank !== i + 1);
  check(bad === -1, `rankPlayers: rank ${rankable[bad]?.rank} at position ${bad + 1} — ranks must be dense 1..n`);

  const descending = rankable.every(
    (p, i) => i === 0 || (rankable[i - 1].overall as number) >= (p.overall as number),
  );
  check(descending, "rankPlayers: the overall sort is not in descending order");

  const firstUnranked = ranked.findIndex((p) => p.rank === 0);
  check(
    firstUnranked === -1 || firstUnranked === rankable.length,
    "rankPlayers: an unranked player is interleaved among the ranked ones",
  );
  check(
    unranked.every((p) => p.overall == null),
    "rankPlayers: a player with an overall value came back unranked",
  );

  const top = rankable[0];
  const maxOverall = Math.max(...rankable.map((p) => p.overall as number));
  check(
    top != null && Math.abs((top.overall as number) - maxOverall) < 1e-12,
    "rankPlayers: #1 is not the highest-valued player",
  );

  const tri = top!.tri;
  const teamView = filterPlayers(ranked, { team: tri });
  const leagueRanks = new Map(ranked.map((p) => [p.athlete_id, p.rank]));
  const renumbered = teamView.filter((p) => leagueRanks.get(p.athlete_id) !== p.rank);
  check(
    renumbered.length === 0,
    `filterPlayers renumbered ${renumbered.length} ${tri} players`,
  );
  check(
    teamView.length > 0 && teamView.every((p) => p.tri === tri),
    `filterPlayers: the ${tri} filter let another team through`,
  );

  if (floor != null) {
    const rotation = filterPlayers(ranked, { rotationOnly: true });
    const expected = ranked.filter((p) => p.minutes >= floor);
    check(
      rotation.length === expected.length,
      `filterPlayers(rotationOnly): kept ${rotation.length}, expected ${expected.length}`,
    );
    check(
      rotation.every((p) => p.minutes >= floor),
      "filterPlayers(rotationOnly): kept a player below the rotation floor",
    );
    notes.push(
      `rotation lens: ${expected.length} of ${ranked.length} players clear the ${floor}-minute floor`,
    );
  }

  const topN = (sort: "off" | "def"): Set<number> =>
    new Set(
      rankPlayers(rows, sort, floor)
        .filter((p) => p.rank > 0 && p.rank <= 20)
        .map((p) => p.athlete_id),
    );
  const offTop = topN("off");
  const defTop = topN("def");
  const overlap = [...offTop].filter((id) => defTop.has(id)).length;
  check(
    offTop.size === 20 && defTop.size === 20,
    "rankPlayers: fewer than 20 rankable players under an off/def sort",
  );
  check(
    overlap <= 8,
    `the off and def top-20s share ${overlap} of 20 players`,
  );
  notes.push(`sort liveness: off and def top-20s share ${overlap} of 20 players`);

  const named = (p: RankedPlayer | undefined): string =>
    p ? `${p.name} (${p.tri}) ${(p.overall as number).toFixed(2)}` : "—";
  notes.push(`overall #1 ${named(rankable[0])} · #2 ${named(rankable[1])} · #3 ${named(rankable[2])}`);

  if (rows.some((r) => r.mvp != null)) {
    const pgRanked = rankPlayers(rows, "overall", floor, null, "per_game", players?.mvp_meta ?? null);
    const pgRankable = pgRanked.filter((p) => p.rank > 0);
    const pgUnranked = pgRanked.filter((p) => p.rank === 0);
    check(
      pgRankable.findIndex((p, i) => p.rank !== i + 1) === -1,
      "rankPlayers(per_game): ranks must be dense 1..n",
    );
    check(
      pgRankable.every((p, i) => i === 0 || (pgRankable[i - 1].overall as number) >= (p.overall as number)),
      "rankPlayers(per_game): not in descending overall order",
    );
    check(
      pgRankable.every((p) => Math.round(((p.off as number) + (p.def as number)) * 100) / 100 === p.overall),
      "rankPlayers(per_game): off + def must equal overall to 2 decimals",
    );
    const seasonUnrankedIds = unranked.map((p) => p.athlete_id).sort((a, b) => a - b).join(",");
    const pgUnrankedIds = pgUnranked.map((p) => p.athlete_id).sort((a, b) => a - b).join(",");
    check(
      seasonUnrankedIds === pgUnrankedIds,
      "rankPlayers(per_game): unranked set must match season mode",
    );
    const seasonById = new Map(rankable.map((p) => [p.athlete_id, p]));
    let bigJumper = false;
    for (const p of pgRankable) {
      const s = seasonById.get(p.athlete_id);
      if (!s || !p.mvp) continue;
      if (p.mvp.gp === p.mvp.team_gp) {
        check(
          Math.abs((p.overall as number) - (s.overall as number)) <= 0.02,
          `rankPlayers(per_game): full-availability ${p.name} (${p.overall}) drifted from season (${s.overall})`,
        );
      } else if (p.mvp.gp < p.mvp.team_gp && (s.overall as number) > 0) {
        check(
          (p.overall as number) >= (s.overall as number) - 0.02,
          `rankPlayers(per_game): missed-game positive ${p.name} (${p.overall}) fell below season (${s.overall})`,
        );
        if ((p.overall as number) - (s.overall as number) > 0.5) bigJumper = true;
      }
    }
    check(bigJumper, "rankPlayers(per_game): expected at least one injured positive player to jump > 0.5 pts");
    notes.push(`per-game #1 ${named(pgRankable[0])} · #2 ${named(pgRankable[1])} · #3 ${named(pgRankable[2])}`);
  }
}

// ─────────────────────────────────────── 5. absence tolerance (committed) ──

function checkAbsenceTolerance(rows: ReturnType<typeof playerRowsFromBundle>): void {
  const carriers = rows.filter((r) => r.value_pg != null);
  const floor = paramsConstants?.absorption_rotation_floor_minutes ?? null;

  const stripped = rows.map((r) => ({
    ...r,
    stack_net_per36: null,
    stack_off_per36: null,
    stack_def_per36: null,
    expected_minutes: null,
    value_pg: null,
    evidence: null,
    mvp: null,
  }));
  const fallback = defaultSortFor(stripped);
  check(
    fallback === "overall",
    `defaultSortFor: expected "overall", got "${fallback}"`,
  );
  check(
    rankPlayers(stripped, fallback, floor).every(
      (p) => !p.hasMvp && p.valuePg == null && p.expectedMinutes == null && p.evidence == null,
    ),
    "rankPlayers: a player came back with a non-null mvp/stack field from a stripped bundle",
  );

  if (carriers.length === 0) {
    notes.push("stack fields: committed bundle carries none — covered by synthetic fixture");
    return;
  }
  const badArithmetic = carriers.filter((r) => {
    if (r.stack_net_per36 == null || r.expected_minutes == null) return true;
    return Math.abs(r.value_pg! - (r.stack_net_per36 * r.expected_minutes) / 36) > 5e-4;
  });
  check(
    badArithmetic.length === 0,
    `stack fields: ${badArithmetic.length} player(s) whose value_pg != stack_net_per36 * expected_minutes / 36`,
  );
  check(
    carriers.every((r) => (r.evidence ?? "").length > 0),
    "stack fields: a player carries a rating with no evidence note",
  );
  notes.push(
    `stack fields: ${carriers.length} of ${rows.length} players carry a stack rating with exact value_pg arithmetic`,
  );
}

// ──────────────────────────────────── 6. the synthetic stack & mvp fixture ──

const SYN_REPLACEMENT_PER36 = -1.18;

function buildSyntheticStackRows(base: PlayerRow): PlayerRow[] {
  const row = (over: Partial<PlayerRow>): PlayerRow => ({ ...base, ...over });
  return [
    row({
      athlete_id: 900000001,
      nba_player_id: null,
      tri: "ATL",
      name: "Synthetic Stack Alpha",
      minutes: 30.0,
      stack_net_per36: 6.0,
      stack_off_per36: 4.5,
      stack_def_per36: 1.5,
      expected_minutes: 30.0,
      value_pg: (6.0 * 30.0) / 36,
      evidence: "27719 poss",
      value_per36_above_replacement: 6.0 - SYN_REPLACEMENT_PER36,
      value_per_game_above_replacement: ((6.0 - SYN_REPLACEMENT_PER36) * 30.0) / 36,
      mvp: {
        off: 3.5,
        def: 1.5,
        overall: 5.0,
        wins_added: 6.4,
        gp: 30,
        team_gp: 32,
        mpg: 32.0,
        ppg: 28.0,
        rpg: 8.0,
        apg: 6.0,
        ts_pct: 61.5,
        n_poss: 2100,
        preseason_wt: 0.0,
        goto_off: 1.1,
        off_per36: 2.9,
        def_per36: 0.9,
        team_w: 22,
        team_l: 10,
      },
    }),
    row({
      athlete_id: 900000002,
      nba_player_id: null,
      tri: "ATL",
      name: "Synthetic Stack Bravo",
      minutes: 18.0,
      stack_net_per36: 2.0,
      stack_off_per36: -1.0,
      stack_def_per36: 3.0,
      expected_minutes: 18.0,
      value_pg: (2.0 * 18.0) / 36,
      evidence: "prior only",
      value_per36_above_replacement: 2.0 - SYN_REPLACEMENT_PER36,
      value_per_game_above_replacement: ((2.0 - SYN_REPLACEMENT_PER36) * 18.0) / 36,
      mvp: {
        off: -0.2,
        def: 1.8,
        overall: 1.6,
        wins_added: 2.1,
        gp: 28,
        team_gp: 32,
        mpg: 20.0,
        ppg: 9.0,
        rpg: 7.0,
        apg: 2.0,
        ts_pct: 58.0,
        n_poss: 1100,
        preseason_wt: 0.3714,
        goto_off: 0.0,
        off_per36: -1.4,
        def_per36: 2.7,
        team_w: 22,
        team_l: 10,
      },
    }),
    row({
      athlete_id: 900000003,
      nba_player_id: null,
      tri: "ATL",
      name: "Synthetic Stack Charlie",
      minutes: 12.0,
      stack_net_per36: -4.0,
      stack_off_per36: -3.0,
      stack_def_per36: -1.0,
      expected_minutes: 12.0,
      value_pg: (-4.0 * 12.0) / 36,
      evidence: "prior only",
      value_per36_above_replacement: -4.0 - SYN_REPLACEMENT_PER36,
      value_per_game_above_replacement: ((-4.0 - SYN_REPLACEMENT_PER36) * 12.0) / 36,
      mvp: {
        off: -0.6,
        def: -0.2,
        overall: -0.8,
        wins_added: -1.0,
        gp: 20,
        team_gp: 32,
        mpg: 12.0,
        ppg: 5.0,
        rpg: 2.0,
        apg: 1.0,
        ts_pct: 50.0,
        n_poss: 500,
        preseason_wt: 0.7143,
        goto_off: 0.0,
        off_per36: -2.5,
        def_per36: -1.1,
        team_w: 22,
        team_l: 10,
      },
    }),
    row({
      athlete_id: 900000004,
      nba_player_id: null,
      tri: "ATL",
      name: "Synthetic No Stack",
      minutes: 8.0,
      stack_net_per36: null,
      stack_off_per36: null,
      stack_def_per36: null,
      expected_minutes: null,
      value_pg: null,
      value_per36_above_replacement: null,
      value_per_game_above_replacement: null,
      evidence: null,
      mvp: null,
    }),
  ];
}

function checkStackFieldsSynthetic(fixture: PlayerRow[]): void {
  const withInputs = fixture.filter(
    (r) => r.stack_net_per36 != null && r.expected_minutes != null && r.value_pg != null,
  );
  check(
    withInputs.length >= 3,
    `synthetic stack fixture: expected at least 3 fully-populated rows, got ${withInputs.length}`,
  );
  for (const r of withInputs) {
    const expected = ((r.stack_net_per36 as number) * (r.expected_minutes as number)) / 36;
    check(
      Math.abs(expected - (r.value_pg as number)) <= 1e-6,
      `${r.name}: value_pg ${r.value_pg} != stack_net_per36 * expected_minutes / 36 (${expected})`,
    );
  }

  // Season MVP ranking ("overall" | "def")
  const mvpRanked = rankPlayers(fixture, "overall", null);
  const mvpRankable = mvpRanked.filter((p) => p.rank > 0);
  const mvpUnranked = mvpRanked.filter((p) => p.rank === 0);
  check(mvpRankable.length === 3, `rankPlayers("overall"): expected 3 rankable, got ${mvpRankable.length}`);
  check(mvpRankable[0]?.name === "Synthetic Stack Alpha", "rankPlayers(overall): expected Alpha #1");
  check(mvpUnranked.length === 1 && mvpUnranked[0]?.name === "Synthetic No Stack", "rankPlayers(overall): expected 0-GP No Stack unranked");

  const defRanked = rankPlayers(fixture, "def", null);
  check(defRanked[0]?.name === "Synthetic Stack Bravo", "rankPlayers(def): expected Bravo #1 on defense (1.8 > 1.5)");

  // Per-game fallback mode (without mvpMeta): Alpha (30/32, 3.5 + 1.5 = 5.0) -> 3.73 + 1.60 = 5.33
  const pgRanked = rankPlayers(fixture, "overall", null, null, "per_game");
  const pgAlpha = pgRanked.find((p) => p.name === "Synthetic Stack Alpha");
  const pgUnranked = pgRanked.filter((p) => p.rank === 0);
  check(
    pgAlpha != null && pgAlpha.off === 3.73 && pgAlpha.def === 1.6 && pgAlpha.overall === 5.33,
    `rankPlayers(per_game fallback): expected Alpha 3.73 + 1.60 = 5.33, got ${pgAlpha?.off} + ${pgAlpha?.def} = ${pgAlpha?.overall}`,
  );
  check(
    pgUnranked.length === 1 && pgUnranked[0]?.name === "Synthetic No Stack",
    "rankPlayers(per_game fallback): expected 0-GP No Stack unranked",
  );
  check(
    pgRanked
      .filter((p) => p.rank > 0)
      .every((p) => Math.round(((p.off as number) + (p.def as number)) * 100) / 100 === p.overall),
    "rankPlayers(per_game fallback): off + def must equal overall to 2 decimals",
  );

  // Predictive roster ranking (`rankRosterByPredictive`)
  const ranked = rankRosterByPredictive(fixture, null);
  const rankable = ranked.filter((p) => p.rank > 0);
  const unranked = ranked.filter((p) => p.rank === 0);
  check(rankable.length === withInputs.length, "rankRosterByPredictive: rankable count mismatch");
  check(
    rankable.every((p, i) => i === 0 || (rankable[i - 1].valuePg as number) >= (p.valuePg as number)),
    "rankRosterByPredictive: not in descending value_pg order",
  );
  check(unranked.every((p) => p.valuePg == null), "rankRosterByPredictive: unranked has non-null value_pg");

  const syntheticLevels: ReplacementLevels = { net: SYN_REPLACEMENT_PER36, off: -0.6, def: -0.58 };
  const rankedAbove = rankRosterByPredictive(fixture, null, syntheticLevels);
  const rankableAbove = rankedAbove.filter((p) => p.rank > 0);
  const byName = new Map(rankable.map((p) => [p.name, p]));
  let shiftChecked = 0;
  for (const p of rankableAbove) {
    const before = byName.get(p.name);
    if (!before || before.stackNet == null || p.stackNet == null) continue;
    check(
      Math.abs(p.stackNet - (before.stackNet - syntheticLevels.net)) <= 1e-9,
      `${p.name}: shifted stackNet mismatch`,
    );
    check(
      Math.abs((p.valuePg as number) - (p.stackNet * (p.expectedMinutes as number)) / 36) <= 1e-9,
      `${p.name}: shifted valuePg mismatch`,
    );
    shiftChecked += 1;
  }
  check(shiftChecked >= 3, `only ${shiftChecked} synthetic carriers had their shift re-verified`);
  notes.push(`synthetic fixture: unified 3-tab MVP sort + predictive roster shift verified`);
}

// ─────────────────────────────────── 7. replacement-zero (issue #70 F5 R2) ──

function checkReplacementLevels(rows: ReturnType<typeof playerRowsFromBundle>): void {
  if (players?.replacement_tilt_per36 == null) {
    notes.push("replacement-zero: bundle carries no replacement_tilt_per36");
    return;
  }
  const levels = replacementLevelsOf(players.replacement_per36, players.replacement_tilt_per36);
  check(levels != null, "replacementLevelsOf returned null despite a non-null replacement_tilt_per36");
  if (!levels) return;

  check(
    Math.abs(levels.off + levels.def - levels.net) <= 1e-9,
    `off_repl (${levels.off}) + def_repl (${levels.def}) != replacement_per36 (${levels.net})`,
  );

  // On legacy non-MVP rows, per-36 rate sorts ("off", "def") are order-invariant under replacement shift:
  const floor = paramsConstants?.absorption_rotation_floor_minutes ?? null;
  const rateFallbackRows = rows.map((r) => ({ ...r, mvp: null }));
  for (const sort of ["off", "def"] as const) {
    const unshifted = rankPlayers(rateFallbackRows, sort, floor).filter((p) => p.rank > 0);
    const shifted = rankPlayers(rateFallbackRows, sort, floor, levels).filter((p) => p.rank > 0);
    check(
      shifted.map((p) => p.athlete_id).join(",") === unshifted.map((p) => p.athlete_id).join(","),
      `rankPlayers(rateFallbackRows, "${sort}", floor, levels): shifting reordered rankable players`,
    );
  }
  notes.push(
    `replacement-zero: off_repl ${levels.off.toFixed(4)} + def_repl ${levels.def.toFixed(4)} == ` +
      `replacement_per36 ${levels.net.toFixed(4)}`,
  );
}

// ────────────────────────────────────────────────── 8. the scope boundary ──

function checkScopeBoundary(): void {
  const boxSrc = fs.readFileSync(path.join(ROOT, "lib/hoops/boxscore.ts"), "utf-8");
  for (const field of ["value_off_per36", "value_def_per36"]) {
    check(
      !boxSrc.includes(field),
      `lib/hoops/boxscore.ts reads ${field}`,
    );
  }
  notes.push(`scope: boxscore.ts still prices off the net`);
}

// ─────────────────────────────────────────────────────────────────── run ──

async function main(): Promise<void> {
  if (players) {
    const rows = playerRowsFromBundle(players);
    checkSplitIdentity(rows);
    checkExternalAnchors(rows);
    checkAbsenceTolerance(rows);
    const syntheticStackRows = buildSyntheticStackRows(rows[0]);
    checkStackFieldsSynthetic(syntheticStackRows);
    await checkReadModelRoundTrip(rows, syntheticStackRows);
    checkRanking(rows);
    checkReplacementLevels(rows);
  }
  checkScopeBoundary();

  for (const n of notes) console.log(`  · ${n}`);

  if (problems.length > 0) {
    console.error(`\nHOOPS PLAYER-RANKINGS CHECK FAILED — ${problems.length} problem(s):\n`);
    for (const p of problems) console.error(`  ✗ ${p}`);
    console.error("");
    process.exit(1);
  }

  console.log(`hoops player-rankings check: PASS (${players?.players.length ?? 0} players)`);
}

await main();
