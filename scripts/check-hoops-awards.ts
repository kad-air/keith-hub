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
  ALL_STAR_MIN_AVAIL,
  allStarEligible,
  buildAllStarLockSnapshot,
  compareAllStarLock,
  eligibilityOf,
  normalizeAwardsView,
  normalizePlayerMatchName,
  projectAllNba,
  projectAllStar,
} from "../lib/hoops/awards.ts";
import type { ActualAllStarEntry, AwardsLocksFile, LockedAllStar } from "../lib/hoops/awards.ts";
import { playerRowsFromBundle } from "../lib/hoops/playervalue.ts";
import type { Conference, PlayerRow, RawPlayersFile, RawTeamsFile } from "../lib/hoops/types.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "hoops-data");

const problems: string[] = [];
const notes: string[] = [];
const check = (cond: boolean, msg: string): void => {
  if (!cond) problems.push(msg);
};

// 1. View normalizer & name normalizer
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
check(
  normalizePlayerMatchName("Luka Dončić") === "luka doncic" &&
    normalizePlayerMatchName("Nikola Jokić") === "nikola jokic" &&
    normalizePlayerMatchName("P.J. Washington") === "pj washington",
  "normalizePlayerMatchName failed accent-folding or punctuation stripping",
);

// 2. Eligibility arithmetic (All-NBA 65-game / 17-miss rule & All-Star 35% floor)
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
check(
  ALL_STAR_MIN_AVAIL === 0.35 &&
    allStarEligible(12, 33) &&
    !allStarEligible(5, 33) &&
    allStarEligible(1, 5) &&
    !allStarEligible(0, 5),
  "allStarEligible floor check failed",
);
notes.push("eligibility: 27/34 (pace 65, eligible), 19/34 (max 67, off pace), 15/33 (eliminated), All-Star 35% floor ok");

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
// Elite injured star (3/33 -> 9.1%, below 35% All-Star floor)
synRows.push(makePlayer(901, "Injured Superstar", "BOS", 0.6, 0.3, 3, 33));
// Eliminated from All-NBA (15/33 -> 18 missed games, 45.5% avail >= 35% All-Star floor)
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
    flat.every(
      (ap, i) =>
        i === 0 || (flat[i - 1].allStarScore as number) >= (ap.allStarScore as number),
    ),
    `projectAllStar(${label}): not in descending allStarScore order`,
  );
}
check(
  !asSeason.east.starters.some((ap) => ap.player.name === "Injured Superstar") &&
    !asSeason.east.reserves.some((ap) => ap.player.name === "Injured Superstar") &&
    !asSeason.east.bubble.some((ap) => ap.player.name === "Injured Superstar"),
  "projectAllStar(season): 3/33 player should be excluded by 35% availability floor",
);
check(
  asSeason.west.starters.some((ap) => ap.player.name === "Eliminated Star"),
  "projectAllStar(season): 15/33 star should still make West starters under gentle sqrt discount",
);

// 4. Dedicated gentle-injury curve test:
//    +7.0/g star with 20/33 GP (60.6%) -> 7.0 * sqrt(20/33) = 5.45
//    +4.8/g player with 33/33 GP (100%) -> 4.8 * sqrt(1) = 4.80
//    Linear season values: 4.24 vs 4.80 (full-season player wins linearly),
//    gentle sqrt All-Star score: 5.45 vs 4.80 (star wins).
//    Also verify 5/33 player is excluded in season mode and included in per_game mode.
const gentleRows: PlayerRow[] = [
  makePlayer(301, "Star Missing Time", "BOS", 2.94, 1.30, 20, 33), // 4.24 / (20/33) = 7.00/g
  makePlayer(302, "Ironman Role Star", "BOS", 3.40, 1.40, 33, 33), // 4.80/g
  makePlayer(303, "Luka Dončić", "LAL", 4.00, 1.00, 30, 33),
  makePlayer(304, "Deep Bench Out", "BOS", 0.90, 0.50, 5, 33), // 15% avail, ~9.24/g
];
const gentleSeason = projectAllStar(gentleRows, synConfs, null, "season");
check(
  gentleSeason.east.starters[0]?.player.name === "Star Missing Time" &&
    gentleSeason.east.starters[1]?.player.name === "Ironman Role Star",
  `gentle All-Star curve failed: expected Star Missing Time > Ironman Role Star, got ${gentleSeason.east.starters.map((a) => `${a.player.name}(${a.allStarScore})`).join(", ")}`,
);
check(
  !gentleSeason.east.starters.some((a) => a.player.name === "Deep Bench Out"),
  "gentle All-Star season mode failed to exclude 5/33 player (15% < 35%)",
);
const gentlePg = projectAllStar(gentleRows, synConfs, null, "per_game");
check(
  gentlePg.east.starters[0]?.player.name === "Deep Bench Out",
  "All-Star per_game mode should include 5/33 player with no availability floor",
);
notes.push("gentle All-Star injury curve: sqrt discount promotes 20/33 star over 33/33 player; 35% floor drops 5/33 ok");

// 5. All-Star lock snapshot & Predicted vs. Actual comparison
const lockFixtureRows = [...synRows];
lockFixtureRows[0] = makePlayer(100, "East 1", "BOS", 4.0, 1.5, 32, 33);
lockFixtureRows[1] = makePlayer(101, "Luka Dončić", "LAL", 4.5, 1.1, 30, 33);

const snapshot = buildAllStarLockSnapshot(
  lockFixtureRows,
  synConfs,
  null,
  null,
  "2027-01-28",
  "2027-01-29",
);
check(
  snapshot.locked_at === "2027-01-29" &&
    snapshot.as_of === "2027-01-28" &&
    snapshot.actual === null &&
    snapshot.predicted.east.starters.length === 5 &&
    snapshot.predicted.east.reserves.length === 7 &&
    snapshot.predicted.east.bubble.length === 3 &&
    snapshot.predicted.west.starters.length === 5 &&
    snapshot.predicted.west.reserves.length === 7 &&
    snapshot.predicted.west.bubble.length === 3 &&
    snapshot.predicted.ranks?.east != null &&
    Object.keys(snapshot.predicted.ranks.east).length >= 15 &&
    snapshot.predicted.ranks?.west != null &&
    Object.keys(snapshot.predicted.ranks.west).length >= 15,
  "buildAllStarLockSnapshot did not produce 5/7/3 rosters and full rank maps",
);

// 5a. Pending state (actual: null)
const cmpPending = compareAllStarLock(snapshot);
check(
  !cmpPending.hasActual &&
    cmpPending.totalHits === 0 &&
    cmpPending.totalStarterHits === 0 &&
    cmpPending.east.starters.every((c) => c.outcome === "pending") &&
    cmpPending.east.reserves.every((c) => c.outcome === "pending"),
  "compareAllStarLock(pending) mismatch",
);

// 5b. Starters-only partial announcement
const partialLock: LockedAllStar = {
  ...snapshot,
  actual: {
    announced_at: "2027-01-23",
    east: [
      ...snapshot.predicted.east.starters.slice(0, 4).map((p) => ({
        athlete_id: p.athlete_id,
        name: p.name,
        tri: p.tri,
        role: "starter" as const,
      })),
      {
        // Promote predicted reserve #6 to actual starter -> role_swap!
        athlete_id: snapshot.predicted.east.reserves[0].athlete_id,
        name: snapshot.predicted.east.reserves[0].name,
        tri: snapshot.predicted.east.reserves[0].tri,
        role: "starter",
      },
    ],
    west: snapshot.predicted.west.starters.map((p) => ({
      athlete_id: p.athlete_id,
      name: p.name,
      tri: p.tri,
      role: "starter" as const,
    })),
  },
};
const cmpPartial = compareAllStarLock(partialLock);
check(
  cmpPartial.hasActual &&
    cmpPartial.east.starterHits === 4 &&
    cmpPartial.east.roleSwaps === 1 &&
    cmpPartial.east.starters[4].outcome === "miss" &&
    cmpPartial.east.reserves[0].outcome === "role_swap" &&
    cmpPartial.east.reserves[1].outcome === "pending" &&
    cmpPartial.west.starterHits === 5 &&
    cmpPartial.west.reserves.every((c) => c.outcome === "pending"),
  `compareAllStarLock(partial starters) mismatch: east=${JSON.stringify({ starterHits: cmpPartial.east.starterHits, roleSwaps: cmpPartial.east.roleSwaps, r1: cmpPartial.east.reserves[1].outcome })}`,
);

// 5c. Full 24-man actual with accent-folded name match, role swap, bubble miss (#13), and deep rank miss (#16+)
const eastDeepPickId = snapshot.predicted.ranks?.east
  ? Number(
      Object.entries(snapshot.predicted.ranks.east).find(([, r]) => r.conf_rank === 16)?.[0],
    )
  : null;
const eastDeepPick =
  eastDeepPickId != null && snapshot.predicted.ranks?.east
    ? snapshot.predicted.ranks.east[String(eastDeepPickId)]
    : null;
const eastActual: ActualAllStarEntry[] = [
  ...snapshot.predicted.east.starters.slice(0, 4).map((p) => ({
    athlete_id: p.athlete_id,
    name: p.name,
    tri: p.tri,
    role: "starter" as const,
  })),
  // Predicted reserve #6 promoted to starter
  {
    athlete_id: snapshot.predicted.east.reserves[0].athlete_id,
    name: snapshot.predicted.east.reserves[0].name,
    tri: snapshot.predicted.east.reserves[0].tri,
    role: "starter",
  },
  // Predicted starter #5 demoted to reserve
  {
    athlete_id: snapshot.predicted.east.starters[4].athlete_id,
    name: snapshot.predicted.east.starters[4].name,
    tri: snapshot.predicted.east.starters[4].tri,
    role: "reserve",
  },
  // Predicted reserves #7..#10 (4 players)
  ...snapshot.predicted.east.reserves.slice(1, 5).map((p) => ({
    athlete_id: p.athlete_id,
    name: p.name,
    tri: p.tri,
    role: "reserve" as const,
  })),
  // Bubble pick (#13)
  {
    athlete_id: snapshot.predicted.east.bubble[0].athlete_id,
    name: snapshot.predicted.east.bubble[0].name,
    tri: snapshot.predicted.east.bubble[0].tri,
    role: "reserve",
  },
  // Deep pick (#16 from ranks map)
  {
    athlete_id: eastDeepPickId,
    name: eastDeepPick?.name ?? "East Deep Surprise",
    tri: eastDeepPick?.tri ?? "BOS",
    role: "reserve",
    replacement: true,
  },
];

const westActual: ActualAllStarEntry[] = [
  ...snapshot.predicted.west.starters.map((p) => ({
    // Test accent-folded name match WITHOUT athlete_id
    athlete_id: p.name === "Luka Dončić" ? null : p.athlete_id,
    name: p.name === "Luka Dončić" ? "Luka Doncic" : p.name,
    tri: p.tri,
    role: "starter" as const,
  })),
  ...snapshot.predicted.west.reserves.map((p) => ({
    athlete_id: p.athlete_id,
    name: p.name,
    tri: p.tri,
    role: "reserve" as const,
  })),
];

const cmpFull = compareAllStarLock({
  ...snapshot,
  actual: {
    announced_at: "2027-01-30",
    east: eastActual,
    west: westActual,
  },
});
check(
  cmpFull.totalHits === 22 &&
    cmpFull.totalStarterHits === 9 &&
    cmpFull.totalRoleSwaps === 2 &&
    cmpFull.east.hits === 10 &&
    cmpFull.east.missedActuals.length === 2 &&
    cmpFull.east.missedActuals[0].predictedConfRank === 13 &&
    cmpFull.east.missedActuals[1].predictedConfRank === 16 &&
    cmpFull.east.missedActuals[1].actual.replacement === true &&
    cmpFull.west.hits === 12 &&
    cmpFull.west.starterHits === 5,
  `compareAllStarLock(full) mismatch: hits=${cmpFull.totalHits} starters=${cmpFull.totalStarterHits} swaps=${cmpFull.totalRoleSwaps} eastMissed=${JSON.stringify(cmpFull.east.missedActuals.map((m) => m.predictedConfRank))}`,
);
notes.push("All-Star lock & compare: pending, starters-only, full 24-man w/ accent-fold, swaps, bubble #13 & rank #16 ok");

// 6. Committed awards_locks.json registry check
const locksPath = path.join(DATA, "awards_locks.json");
check(fs.existsSync(locksPath), "hoops-data/awards_locks.json is missing");
if (fs.existsSync(locksPath)) {
  const locks = JSON.parse(fs.readFileSync(locksPath, "utf-8")) as AwardsLocksFile;
  check(
    locks != null && typeof locks === "object" && locks.seasons != null && typeof locks.seasons === "object",
    "hoops-data/awards_locks.json must contain a top-level 'seasons' object",
  );
  notes.push(`awards_locks.json valid (${Object.keys(locks.seasons ?? {}).length} locked season(s))`);
}

// 7. Committed seed bundle smoke test (legacy non-MVP fallback)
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
