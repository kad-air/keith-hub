#!/usr/bin/env node
//
// Engine & PRNG verification (Wave 5): drops brittle NumPy 2.5.1 C-RNG bit-parity
// in favor of CRN determinism, structural invariants, and statistical parity
// against Python's recorded means in hoops-data/hoops_realblob_cases.json.

import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { decodeParams } from "../lib/hoops/params.ts";
import { digestHex, normal, stream, uniform } from "../lib/hoops/rng.ts";
import { simulateGame } from "../lib/hoops/engine.ts";
import type { RawParamsFile } from "../lib/hoops/types.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PARAMS_PATH = path.join(ROOT, "hoops-data", "hoops_params.json");
const CASES_PATH = path.join(ROOT, "hoops-data", "hoops_realblob_cases.json");

const problems: string[] = [];
const pass: string[] = [];

function check(cond: boolean, label: string, detail?: string): void {
  if (cond) pass.push(label);
  else problems.push(detail ? `${label}: ${detail}` : label);
}

// ── 1. CRN determinism & length-prefixed hash safety ─────────────────────
check(
  digestHex(8, ["ab", "c"]) !== digestHex(8, ["a", "bc"]),
  "rng length-prefix prevents ('ab','c') == ('a','bc') collision",
);
const uA = uniform(64, "run-1", "test", "LAL");
const uB = uniform(64, "run-1", "test", "LAL");
const uC = uniform(64, "run-1", "test", "BOS");
check(
  JSON.stringify(Array.from(uA)) === JSON.stringify(Array.from(uB)),
  "uniform stream deterministic for identical coordinates",
);
check(
  JSON.stringify(Array.from(uA)) !== JSON.stringify(Array.from(uC)),
  "uniform stream independent across different coordinates",
);

// ── 2. Uniform & normal moments ──────────────────────────────────────────
const nStat = 20_000;
const us = uniform(nStat, "moment-check", "u");
let uSum = 0;
let uOutOfRange = 0;
for (let i = 0; i < nStat; i++) {
  uSum += us[i];
  if (us[i] < 0 || us[i] >= 1) uOutOfRange++;
}
const uMean = uSum / nStat;
check(uOutOfRange === 0 && Math.abs(uMean - 0.5) < 0.02, "uniform bounds & mean ~0.5", `mean=${uMean.toFixed(4)} oor=${uOutOfRange}`);

const zs = normal(nStat, "moment-check", "z");
let zSum = 0;
let zSq = 0;
for (let i = 0; i < nStat; i++) {
  zSum += zs[i];
  zSq += zs[i] * zs[i];
}
const zMean = zSum / nStat;
const zSd = Math.sqrt(zSq / nStat - zMean * zMean);
check(Math.abs(zMean) < 0.04 && Math.abs(zSd - 1) < 0.04, "normal mean ~0 & sd ~1", `mean=${zMean.toFixed(4)} sd=${zSd.toFixed(4)}`);

// ── 3. Engine structural invariants on the real blob ─────────────────────
const paramsBytes = fs.readFileSync(PARAMS_PATH);
const cases = JSON.parse(fs.readFileSync(CASES_PATH, "utf-8"));
const paramsHash = createHash("sha256").update(paramsBytes).digest("hex");
check(paramsHash === cases.params_sha256, "hoops_realblob_cases.json matches hoops_params.json sha256");

const realParams = decodeParams(JSON.parse(paramsBytes.toString("utf-8")) as RawParamsFile);

// HCA halving vs neutral site
const homeRes = simulateGame({
  params: realParams,
  runId: "inv-hca",
  gameId: "g1",
  homeTeam: "AAA",
  awayTeam: "BBB",
  homeOff: 0,
  homeDef: 0,
  awayOff: 0,
  awayDef: 0,
  hcaPts: 2.0,
  nSims: 2000,
  neutralSite: false,
});
const neutRes = simulateGame({
  params: realParams,
  runId: "inv-hca",
  gameId: "g1",
  homeTeam: "AAA",
  awayTeam: "BBB",
  homeOff: 0,
  homeDef: 0,
  awayOff: 0,
  awayDef: 0,
  hcaPts: 2.0,
  nSims: 2000,
  neutralSite: true,
});
check(
  homeRes.meanMargin > neutRes.meanMargin + 0.8 && homeRes.meanMargin < neutRes.meanMargin + 3.0,
  "HCA shifts mean margin in expected band (not doubled or dropped)",
  `home=${homeRes.meanMargin.toFixed(2)} neut=${neutRes.meanMargin.toFixed(2)}`,
);

// Overtime occurs in real-blob even matchup
let otCount = 0;
for (let i = 0; i < neutRes.nOtPeriods.length; i++) if (neutRes.nOtPeriods[i] > 0) otCount++;
check(otCount > 20, "overtime periods occur in even 2000-game sample", `otCount=${otCount}`);

// Pace duration + rating divisor invariant
const fastRes = simulateGame({
  params: realParams,
  runId: "inv-pace",
  gameId: "g2",
  homeTeam: "AAA",
  awayTeam: "BBB",
  homeOff: 4,
  homeDef: -2,
  awayOff: -1,
  awayDef: 1,
  hcaPts: 2.0,
  nSims: 2000,
  expectedPossPerTeam: realParams.avgPossPerTeamGame * 1.05,
});
const baseRes = simulateGame({
  params: realParams,
  runId: "inv-pace",
  gameId: "g2",
  homeTeam: "AAA",
  awayTeam: "BBB",
  homeOff: 4,
  homeDef: -2,
  awayOff: -1,
  awayDef: 1,
  hcaPts: 2.0,
  nSims: 2000,
});
const possBase = Array.from(baseRes.possCountHome).reduce((a, b) => a + b, 0) / baseRes.nSims;
const possFast = Array.from(fastRes.possCountHome).reduce((a, b) => a + b, 0) / fastRes.nSims;
const possGain = possFast / possBase - 1;
check(
  possGain > 0.025 && possGain < 0.075 && fastRes.meanTotal > baseRes.meanTotal + 4,
  "pace +5% raises possessions and total",
  `possGain=${(possGain * 100).toFixed(1)}% totalDelta=${(fastRes.meanTotal - baseRes.meanTotal).toFixed(2)}`,
);
check(
  Math.abs(fastRes.meanMargin - baseRes.meanMargin) < 1.5,
  "pace rating divisor keeps margin stable in faster games",
  `marginDelta=${(fastRes.meanMargin - baseRes.meanMargin).toFixed(2)}`,
);

// ── 4. Statistical parity vs Python's hoops_realblob_cases.json ──────────
const nParity = 2000;
for (const c of cases.cases) {
  const r = simulateGame({
    params: realParams,
    runId: `parity-${c.home}-${c.away}`,
    gameId: `xc-${c.home}-${c.away}`,
    homeTeam: c.home,
    awayTeam: c.away,
    homeOff: c.home_off,
    homeDef: c.home_def,
    awayOff: c.away_off,
    awayDef: c.away_def,
    hcaPts: cases.hca_pts,
    nSims: nParity,
    neutralSite: c.neutral_site,
  });
  const pyHome = c.final_home_score as number[];
  const pyAway = c.final_away_score as number[];
  const pyN = pyHome.length;
  let pyMarginSum = 0;
  let pyTotalSum = 0;
  let pyHomeWins = 0;
  for (let i = 0; i < pyN; i++) {
    const m = pyHome[i] - pyAway[i];
    pyMarginSum += m;
    pyTotalSum += pyHome[i] + pyAway[i];
    if (m > 0) pyHomeWins += 1;
  }
  const pyMargin = pyMarginSum / pyN;
  const pyTotal = pyTotalSum / pyN;
  const pyWinPct = pyHomeWins / pyN;
  // Compare generous SE-aware tolerance since Python cases may have modest n
  const marginTol = Math.max(1.5, 3.5 * 14 / Math.sqrt(Math.min(pyN, nParity)));
  const totalTol = Math.max(2.0, 3.5 * 20 / Math.sqrt(Math.min(pyN, nParity)));
  const winTol = Math.max(0.04, 3.5 * 0.5 / Math.sqrt(Math.min(pyN, nParity)));
  check(
    Math.abs(r.meanMargin - pyMargin) <= marginTol,
    `parity margin ${c.home} vs ${c.away}`,
    `ts=${r.meanMargin.toFixed(2)} py=${pyMargin.toFixed(2)} (tol ${marginTol.toFixed(2)}, pyN=${pyN})`,
  );
  check(
    Math.abs(r.meanTotal - pyTotal) <= totalTol,
    `parity total ${c.home} vs ${c.away}`,
    `ts=${r.meanTotal.toFixed(2)} py=${pyTotal.toFixed(2)} (tol ${totalTol.toFixed(2)}, pyN=${pyN})`,
  );
  check(
    Math.abs(r.homeWinProb - pyWinPct) <= winTol,
    `parity homeWinProb ${c.home} vs ${c.away}`,
    `ts=${r.homeWinProb.toFixed(3)} py=${pyWinPct.toFixed(3)} (tol ${winTol.toFixed(3)}, pyN=${pyN})`,
  );
}

// Keep stream export referenced
check(stream("x", "y").random(1).length === 1, "stream factory returns generator");

if (problems.length > 0) {
  console.error(`\nHOOPS ENGINE CHECK FAILED (${problems.length} failure(s)):\n  - ${problems.join("\n  - ")}\n`);
  process.exit(1);
}
console.log(`hoops engine & PRNG check ok — ${pass.length}/${pass.length} checks passed (CRN, moments, invariants, statistical parity vs ${cases.cases.length} real-blob cases)`);
