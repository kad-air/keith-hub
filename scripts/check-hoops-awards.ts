#!/usr/bin/env node
//
// The awards-projections gate. Runs as `prebuild` so `npm run build` also
// verifies /hoops/sim/awards.
//
//   npm run check:hoops:awards

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  ALL_NBA_MAX_MISSED,
  ALL_NBA_MIN_GAMES,
  eligibilityOf,
  normalizeAwardsView,
  projectAllNba,
  projectAllStar,
} from "../lib/hoops/awards.ts";
import { playerRowsFromBundle } from "../lib/hoops/playervalue.ts";
import type { Conference, PlayerRow, RawPlayersFile, RawTeamsFile } from "../lib/hoops/types.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "hoops-data");

const problems: string[] = [];
const notes: string[] = [];
const check = (cond: boolean, msg: string): void => {
  if (!cond) problems.push(msg);
};

// 1. View normalizer
check(
  normalizeAwardsView("all_nba") === "all_nba" &&
    normalizeAwardsView("all-nba") === "all_nba" &&
    normalizeAwardsView("allnba") === "all_nba" &&
    normalizeAwardsView("all_star") === "all_star" &&
    normalizeAwardsView("all-star") === "all_star" &&
    normalizeAwardsView("allstar") === "all_star" &&
    normalizeAwardsView("mvp") === null &&
    normalizeAwardsView("") === null,
  "normalizeAwardsView failed to normalize valid views or reject unknown strings",
);

// 2. Eligibility arithmetic (65-game / 17-miss rule)
check(ALL_NBA_MIN_GAMES === 65 && ALL_NBA_MAX_MISSED === 17, "65-game rule constants drifted");
const eOnPace = eligibilityOf(27, 34);
check(
  eOnPace != null &&
    eOnPace.missed === 7 &&
    eOnPace.maxPossibleGp === 75 &&
    eOnPace.paceGp === 65 &&
    eOnPace.mathematicallyEligible &&
    eOnPace.onPace &&
    eOnPace.missesRemaining === 10,
  `eligibilityOf(27, 34) mismatch: ${JSON.stringify(eOnPace)}`,
);
const eElim = eligibilityOf(15, 33);
check(
  eElim != null &&
    eElim.missed === 18 &&
    eElim.maxPossibleGp === 64 &&
    !eElim.mathematicallyEligible &&
    !eElim.onPace &&
    eElim.missesRemaining === 0,
  `eligibilityOf(15, 33) mismatch: ${JSON.stringify(eElim)}`,
);
const eBubble = eligibilityOf(19, 34);
check(
  eBubble != null &&
    eBubble.missed === 15 &&
    eBubble.maxPossibleGp === 67 &&
    eBubble.mathematicallyEligible &&
    !eBubble.onPace &&
    eBubble.missesRemaining === 2,
  `eligibilityOf(19, 34) mismatch: ${JSON.stringify(eBubble)}`,
);
notes.push("eligibility: 27/34 (pace 65, eligible), 19/34 (max 67, off pace), 15/33 (eliminated) ok");

// 3. Synthetic 34-player MVP fixture (17 East + 17 West)
function makePlayer(
  id: number,
  name: string,
  tri: string,
  off: number,
  def: number,
  gp: number,
  teamGp: number,
): PlayerRow {
  const overall = Math.round((off + def) * 100) / 100;
  return {
    athlete_id: id,
    nba_player_id: id,
    tri,
    name,
    minutes: 32,
    value_per36: null,
    value_off_per36: null,
    value_def_per36: null,
    game_rates: null,
    per36: null,
    stack_net_per36: null,
    stack_off_per36: null,
    stack_def_per36: null,
    expected_minutes: null,
    value_pg: null,
    evidence: null,
    value_per36_above_replacement: null,
    value_per_game_above_replacement: null,
    explain: null,
    mvp: {
      off,
      def,
      overall,
      wins_added: Math.round(overall * 0.9 * 10) / 10,
      gp,
      team_gp: teamGp,
      mpg: 32,
      ppg: 22,
      rpg: 6,
      apg: 5,
      ts_pct: 60,
      n_poss: gp * 65,
      preseason_wt: 0,
      goto_off: 0.2,
      off_per36: off,
      def_per36: def,
      team_w: 20,
      team_l: teamGp - 20,
    },
  };
}

const synConfs: Record<string, Conference> = { BOS: "East", LAL: "West" };
const synRows: PlayerRow[] = [];
for (let i = 0; i < 16; i++) {
  synRows.push(makePlayer(100 + i, `East ${i + 1}`, "BOS", 4.0 - i * 0.2, 1.5 - i * 0.05, 32, 33));
  synRows.push(makePlayer(200 + i, `West ${i + 1}`, "LAL", 4.1 - i * 0.2, 1.4 - i * 0.05, 31, 33));
}
// Elite injured star (3/33 -> season overall 0.90, per-game ~9.90!)
synRows.push(makePlayer(901, "Injured Superstar", "BOS", 0.6, 0.3, 3, 33));
// Eliminated star (15/33 -> 18 missed games, high season overall 4.80)
synRows.push(makePlayer(902, "Eliminated Star", "LAL", 3.6, 1.2, 15, 33));

const nbaSeason = projectAllNba(synRows, synConfs, null, "season");
check(
  nbaSeason.firstTeam.length === 5 &&
    nbaSeason.secondTeam.length === 5 &&
    nbaSeason.thirdTeam.length === 5 &&
    nbaSeason.bubble.length === 5,
  "projectAllNba(season): expected 5/5/5/5 slices",
);
const allSeason15 = [...nbaSeason.firstTeam, ...nbaSeason.secondTeam, ...nbaSeason.thirdTeam];
check(
  allSeason15.every((ap) => ap.eligibility == null || ap.eligibility.mathematicallyEligible),
  "projectAllNba(season): mathematically eliminated (>17 missed) player made All-NBA",
);
check(
  !allSeason15.some((ap) => ap.player.name === "Eliminated Star"),
  "projectAllNba(season): Eliminated Star should be excluded from All-NBA 15",
);
check(
  allSeason15.every(
    (ap, i) => i === 0 || (allSeason15[i - 1].player.overall as number) >= (ap.player.overall as number),
  ),
  "projectAllNba(season): All-NBA 15 not in descending overall order",
);
check(
  nbaSeason.injuryWatch.some((ap) => ap.player.name === "Injured Superstar") &&
    nbaSeason.injuryWatch.some((ap) => ap.player.name === "Eliminated Star"),
  "projectAllNba(season): expected Injured Superstar & Eliminated Star in injuryWatch",
);

const nbaPg = projectAllNba(synRows, synConfs, null, "per_game");
check(
  nbaPg.firstTeam.some((ap) => ap.player.name === "Injured Superstar") &&
    nbaPg.firstTeam.some((ap) => ap.player.name === "Eliminated Star"),
  "projectAllNba(per_game): injured & eliminated stars should make First Team when healthy",
);

const asSeason = projectAllStar(synRows, synConfs, null, "season");
check(
  asSeason.east.starters.length === 5 &&
    asSeason.east.reserves.length === 7 &&
    asSeason.east.bubble.length === 3 &&
    asSeason.west.starters.length === 5 &&
    asSeason.west.reserves.length === 7 &&
    asSeason.west.bubble.length === 3,
  "projectAllStar(season): expected 5/7/3 rosters in both conferences",
);
check(
  [...asSeason.east.starters, ...asSeason.east.reserves, ...asSeason.east.bubble].every(
    (ap) => ap.conference === "East",
  ),
  "projectAllStar(season): non-East player leaked into East roster",
);
check(
  [...asSeason.west.starters, ...asSeason.west.reserves, ...asSeason.west.bubble].every(
    (ap) => ap.conference === "West",
  ),
  "projectAllStar(season): non-West player leaked into West roster",
);
for (const [label, conf] of [
  ["East", asSeason.east],
  ["West", asSeason.west],
] as const) {
  const flat = [...conf.starters, ...conf.reserves, ...conf.bubble];
  check(
    flat.every((ap, i) => i === 0 || (flat[i - 1].player.overall as number) >= (ap.player.overall as number)),
    `projectAllStar(${label}): not in descending overall order`,
  );
}
notes.push("synthetic 34-player fixture: All-NBA 5/5/5/5, 65g rule, injuryWatch, per-game override, All-Star 5/7/3 ok");

// 4. Committed seed bundle smoke test (legacy non-MVP fallback)
const playersFile = JSON.parse(fs.readFileSync(path.join(DATA, "hoops_players.json"), "utf-8")) as RawPlayersFile;
const teamsFile = JSON.parse(fs.readFileSync(path.join(DATA, "hoops_teams.json"), "utf-8")) as RawTeamsFile;
const confs: Record<string, Conference> = {};
for (const [tri, t] of Object.entries(teamsFile.teams)) confs[tri] = t.conference;
const rows = playerRowsFromBundle(playersFile);
const seedNba = projectAllNba(rows, confs, null, "season");
const seedAs = projectAllStar(rows, confs, null, "season");
check(
  seedNba.firstTeam.length === 5 &&
    seedNba.secondTeam.length === 5 &&
    seedNba.thirdTeam.length === 5,
  "seed bundle: projectAllNba did not produce 5/5/5 teams",
);
check(
  seedAs.east.starters.length === 5 &&
    seedAs.east.reserves.length === 7 &&
    seedAs.west.starters.length === 5 &&
    seedAs.west.reserves.length === 7,
  "seed bundle: projectAllStar did not produce 5+7 East and 5+7 West",
);
notes.push(
  `seed bundle: All-NBA #1 ${seedNba.firstTeam[0]?.player.name}; East #1 ${seedAs.east.starters[0]?.player.name}; West #1 ${seedAs.west.starters[0]?.player.name}`,
);

for (const n of notes) console.log(`  · ${n}`);
if (problems.length > 0) {
  console.error(`\nHOOPS AWARDS CHECK FAILED — ${problems.length} problem(s):\n`);
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}
console.log("hoops awards check: PASS");
