#!/usr/bin/env node
//
// Offline build gate for the Money section (runs via `npm run prebuild`).
//
// Exercises the real exported modules in lib/money/ against synthetic
// money-fixture/dashboard.json — zero network, zero real personal data:
//   1. Synthetic fixture passes validateMoneyModel.
//   2. Account-number leak rejections + ISO date allowance.
//   3. Raw Monarch id rejections + 64-hex id_hash allowance.
//   4. Arithmetic tampering (today.debt mismatch) rejected.
//   5. Quote parsers (Yahoo + Stooq incl. Warsaw DST) + rejection cases.
//   6. liveMerge math (hashed id join, `later` installment subtraction, clamp, sync precedence).
//   7. monarchPure guards (mcp:read only, tool allowlist, JSON/SSE response parsing).
//   8. Temp SQLite round-trip (save, no-op on same hash, stale replay rejection, update).
//   9. Fail-closed import bearer auth (unset/empty/wrong/wrong-length/exact).

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { isImportAuthorized } from "../lib/money/auth.ts";
import {
  buildLiveOverlay,
  computeLiveDebtTotal,
  hashAccountId,
  normalizeMonarchTimestamp,
} from "../lib/money/liveMerge.ts";
import {
  MCP_URL,
  assertReadOnlyScope,
  assertReadOnlyTool,
  parseMcpHttpResponse,
  unwrapToolResult,
  validateMonarchTokenPayload,
} from "../lib/money/monarchPure.ts";
import { parseStooq, parseYahoo } from "../lib/money/quote.ts";
import {
  MONEY_MODEL_DDL,
  StaleMoneyReplayError,
  readMoneyModel,
  saveMoneyModel,
} from "../lib/money/store.ts";
import type { MoneyReadModel, MoneyStockBlock } from "../lib/money/types.ts";
import { computeContentHash, leakProblems, validateMoneyModel } from "../lib/money/validate.ts";
import {
  buildMoneySeries,
  buildStockSteps,
  goalAt,
  interpolateStockRun,
  monthHealth,
} from "../lib/money/view.ts";

const fixturePath = path.join(process.cwd(), "money-fixture", "dashboard.json");
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8")) as MoneyReadModel;

// 1. Synthetic fixture passes validation cleanly
assert.deepEqual(validateMoneyModel(fixture), [], "synthetic fixture must pass validateMoneyModel");

// 2. Account-number leak rejections + ISO dates allowed
const fakeMask = "12" + "34";
for (const badText of [
  `MORTGAGE (...${fakeMask})`,
  "card " + "*****" + fakeMask,
  `acct -${fakeMask}`,
]) {
  const tampered = { ...fixture, notes: [badText] };
  assert.ok(leakProblems(tampered).length > 0, `must reject leak: ${badText}`);
  assert.ok(validateMoneyModel(tampered).length > 0, `validateMoneyModel must reject: ${badText}`);
}
assert.deepEqual(leakProblems({ ...fixture, notes: ["2026-12-31T06:15:00-07:00"] }), []);

// 3. Raw Monarch id rejections + valid 64-hex id_hash allowed
const fakeId = "12345" + "67890" + "1234";
assert.ok(
  leakProblems({
    ...fixture,
    debts: [{ ...fixture.debts[0], id: fakeId }, ...fixture.debts.slice(1)],
  }).length > 0,
  "must reject raw debts[].id",
);
assert.ok(
  leakProblems({ ...fixture, notes: [`ref ${fakeId}`] }).length > 0,
  "must reject 9+ digit run in notes",
);
assert.ok(
  leakProblems({
    ...fixture,
    checking: { ...fixture.checking!, id_hash: "not-a-sha256" },
  }).length > 0,
  "must reject non-64-hex id_hash",
);

// 4. Arithmetic tampering rejected
assert.ok(
  validateMoneyModel({
    ...fixture,
    today: { ...fixture.today, debt: fixture.today.debt + 500 },
  }).some((p) => p.includes("!= today.debt")),
  "must reject mismatched today.debt",
);

// 5. Quote parsers (Yahoo + Stooq incl. Warsaw DST)
const fetched = new Date("2026-07-15T18:00:00.000Z");
const yq = parseYahoo(
  {
    chart: {
      result: [
        {
          meta: {
            symbol: "NTRA",
            currency: "USD",
            regularMarketPrice: 285.5,
            regularMarketTime: 1784138400,
          },
        },
      ],
    },
  },
  fetched,
);
assert.ok(typeof yq !== "string" && yq.price === 285.5 && yq.source === "Yahoo Finance");
assert.equal(typeof parseYahoo({ chart: { result: [{ meta: { symbol: "AAPL", regularMarketPrice: 1, regularMarketTime: 1 } }] } }, fetched), "string");
assert.equal(typeof parseYahoo({ chart: { result: [{ meta: { symbol: "NTRA", regularMarketPrice: 0, regularMarketTime: 1 } }] } }, fetched), "string");

// Warsaw is UTC+2 in summer (CEST) and UTC+1 in winter (CET)
const sqSummer = parseStooq("Symbol,Date,Time,Close\nNTRA.US,2026-07-15,20:00:00,284.25\n", fetched);
assert.ok(typeof sqSummer !== "string" && sqSummer.at === "2026-07-15T18:00:00.000Z", "Warsaw summer DST mismatch");
const sqWinter = parseStooq("Symbol,Date,Time,Close\nNTRA.US,2026-12-15,20:00:00,280.00\n", fetched);
assert.ok(typeof sqWinter !== "string" && sqWinter.at === "2026-12-15T19:00:00.000Z", "Warsaw winter CET mismatch");
assert.equal(typeof parseStooq("Symbol,Date,Time,Close\nWRONG.US,2026-12-15,20:00:00,280\n", fetched), "string");

// 6. liveMerge math (hashed id join, `later` installment subtraction, clamp >= 0, sync precedence)
const rawCk = "raw-checking-" + fakeId;
const rawA = "raw-card-a-" + fakeId;
const rawB = "raw-card-b-" + fakeId;
const mergeModel: MoneyReadModel = {
  ...fixture,
  checking: { ...fixture.checking!, id_hash: hashAccountId(rawCk), balance: 12000, synced: "2026-12-30T10:00:00.000Z" },
  debts: [
    { ...fixture.debts[0], id_hash: hashAccountId(rawA), balance: 6000, later: 200, synced: "2026-12-30T10:00:00.000Z" },
    { ...fixture.debts[1], id_hash: hashAccountId(rawB), balance: 4000, later: 0, synced: "2026-12-31T04:00:00.000Z" },
    fixture.debts[2],
  ],
};
const overlay = buildLiveOverlay(mergeModel, {
  cardsAccounts: [
    { id: rawCk, balance: 11250 },
    { id: rawA, balance: -5500 }, // minus 200 `later` => 5300
    { id: rawB, balance: -100 },
  ],
  loansAccounts: [],
  connections: [
    {
      accounts: [
        { account_id: rawA, last_synced_at: "2026-12-31 15:30:45.123456+00:00" }, // newer
        { account_id: rawB, last_synced_at: "2026-12-29 01:00:00+00:00" }, // older -> ignored
      ],
    },
  ],
  readAt: "2026-12-31T16:00:00.000Z",
});
assert.equal(overlay.checkingBalance, 11250);
assert.equal(overlay.debtByHash![hashAccountId(rawA)], 5300);
assert.equal(overlay.debtByHash![hashAccountId(rawB)], 100);
assert.equal(overlay.syncedByHash![hashAccountId(rawA)], "2026-12-31T15:30:45.000Z");
assert.equal(overlay.syncedByHash![hashAccountId(rawB)], undefined, "older sync must not override newer");
assert.equal(computeLiveDebtTotal(mergeModel, overlay), 10400); // 5300 + 100 + 5000 unlinked loan
assert.equal(normalizeMonarchTimestamp("not-a-date"), null);
// Ensure raw ids never leak into overlay output
assert.ok(!JSON.stringify(overlay).includes(fakeId), "raw id leaked into live overlay");
// Ensure clamp >= 0 when balance is smaller than `later`
const clampedOverlay = buildLiveOverlay(mergeModel, {
  cardsAccounts: [{ id: rawA, balance: -50 }],
});
assert.equal(clampedOverlay.debtByHash![hashAccountId(rawA)], 0);

// 7. monarchPure guards + JSON/SSE parsing
assertReadOnlyScope("mcp:read");
for (const badScope of ["mcp:write", "mcp:read mcp:write", "*", ""]) {
  assert.throws(() => assertReadOnlyScope(badScope), /OAuth scope/);
}
assertReadOnlyTool("GetAccounts");
assertReadOnlyTool("GetConnectionHealth");
for (const disallowed of ["GetTransactions", "UpdateTransaction", "DeleteTransaction", "CreateRule"]) {
  assert.throws(() => assertReadOnlyTool(disallowed), /disallowed/);
}
const sse =
  ": ping\nevent: message\ndata: " +
  JSON.stringify({ jsonrpc: "2.0", id: 4, result: { content: [{ type: "text", text: '{"accounts":[]}' }] } }) +
  "\n\n";
assert.deepEqual(unwrapToolResult("GetAccounts", parseMcpHttpResponse("text/event-stream", sse, 4)), { accounts: [] });
assert.throws(
  () => unwrapToolResult("GetAccounts", { isError: true, content: [{ type: "text", text: "nope" }] }),
  /isError=true/,
);

// 8. Temp SQLite round-trip
const memDb = new Database(":memory:");
try {
  memDb.exec(MONEY_MODEL_DDL);
  const h1 = computeContentHash(fixture);
  const r1 = saveMoneyModel(memDb, { model: fixture, contentHash: h1, now: new Date("2026-12-31T14:00:00Z") });
  assert.equal(r1.imported, true);
  assert.equal(readMoneyModel(memDb)?.asOf, "2026-12-31");

  const rDup = saveMoneyModel(memDb, { model: fixture, contentHash: h1, now: new Date("2026-12-31T14:05:00Z") });
  assert.equal(rDup.imported, false);
  assert.equal(rDup.reason, "unchanged");

  const older: MoneyReadModel = { ...fixture, generated: "2026-12-30T06:00:00-07:00" };
  assert.throws(
    () => saveMoneyModel(memDb, { model: older, contentHash: computeContentHash(older) }),
    StaleMoneyReplayError,
  );

  const newer: MoneyReadModel = { ...fixture, generated: "2027-01-01T06:15:00-07:00", as_of: "2027-01-01" };
  const rNew = saveMoneyModel(memDb, { model: newer, contentHash: computeContentHash(newer) });
  assert.equal(rNew.imported, true);
  assert.equal(readMoneyModel(memDb)?.asOf, "2027-01-01");
} finally {
  memDb.close();
}

// 9. Fail-closed import bearer auth
const sampleBearer = "test-" + "bearer-" + "value-" + "xyz";
assert.equal(isImportAuthorized(`Bearer ${sampleBearer}`, undefined), false, "must fail closed when unset");
assert.equal(isImportAuthorized(`Bearer ${sampleBearer}`, ""), false, "must fail closed when empty");
assert.equal(isImportAuthorized(null, sampleBearer), false);
assert.equal(isImportAuthorized(`Bearer short`, sampleBearer), false);
assert.equal(isImportAuthorized(`Bearer ${sampleBearer}1`, sampleBearer), false);
assert.equal(isImportAuthorized(`Bearer ${sampleBearer}`, sampleBearer), true);

// 10. Client-safe purity guard for lib/money/view.ts (must import only ./types.ts)
const viewSrc = fs.readFileSync(path.join(process.cwd(), "lib", "money", "view.ts"), "utf8");
const viewImports = Array.from(viewSrc.matchAll(/from\s+["']([^"']+)["']/g)).map((m) => m[1]);
assert.deepEqual(
  viewImports,
  ["./types.ts"],
  `lib/money/view.ts must import only ./types.ts (got ${JSON.stringify(viewImports)})`,
);

// 11. View series, goal steps, health light, and stock interpolation math
const series = buildMoneySeries(fixture);
assert.equal(series.points.length, 4); // today + 3 days
assert.equal(goalAt(fixture, "2026-12"), 10000);
assert.equal(goalAt(fixture, "2028-04"), 20000);
assert.equal(monthHealth(fixture, series, "2026-12")?.state ?? null, null); // synthetic has no state string
const fixtureWithHealth: MoneyReadModel = {
  ...fixture,
  days: { ...fixture.days, months: [["2026-12", 9500, 15, 100, 12000, 11000, "under", 3, 0, 0]] },
};
const hSeries = buildMoneySeries(fixtureWithHealth);
assert.equal(monthHealth(fixtureWithHealth, hSeries, "2026-12")?.state, "under");

const stockFixture: MoneyStockBlock = {
  now: 200,
  date: "2026-12-31",
  step: 10,
  months: ["2027-01", "2027-02"],
  flips: [[210, "2029-06", "2029-03"]],
  runs: [
    { price: 200, free: "2029-06", interest: 10000, debt: [5000, 4000], low: [8000, 7000], state: [2, 2], cleared: {}, to_debt: [] },
    { price: 220, free: "2029-03", interest: 8000, debt: [4000, 2000], low: [9000, 9000], state: [0, 0], cleared: {}, to_debt: [] },
  ],
};
const exactRun = interpolateStockRun(stockFixture.runs, 200);
assert.equal(exactRun.exact?.price, 200);
const midRun = interpolateStockRun(stockFixture.runs, 210);
assert.equal(midRun.exact, null);
assert.equal(midRun.free, "2029-06", "between stops must keep cautious stop-below debt-free month");
assert.equal(midRun.interest, 9000, "interest must linearly interpolate");
assert.deepEqual(midRun.debt, [4500, 3000], "debt line must linearly interpolate");
assert.deepEqual(midRun.low, [8000, 7000], "low must stay on stop-below");
const steps = buildStockSteps(stockFixture);
assert.equal(steps[0].lo, 210);
assert.equal(steps[0].free, "2029-03");
assert.equal(steps[1].hi, 209);
assert.equal(steps[1].free, "2029-06");

// 10. validateMonarchTokenPayload (Mac-assisted loopback OAuth upload)
const validTokenPayload = {
  clientId: "client-abc",
  authMethod: "none",
  tokenEndpoint: "https://api.monarch.com/oauth/token/",
  resource: MCP_URL,
  scope: "mcp:read",
  accessToken: "at-example",
  refreshToken: "rt-example",
  expiresAt: "2027-01-01T00:00:00.000Z",
  obtainedAt: "2026-12-31T22:00:00.000Z",
};
const normalizedToken = validateMonarchTokenPayload(validTokenPayload);
assert.equal(normalizedToken.scope, "mcp:read");
assert.equal(normalizedToken.authMethod, "none");
assert.equal(normalizedToken.clientSecret, undefined);
assert.throws(() => validateMonarchTokenPayload({ ...validTokenPayload, scope: "mcp:write" }), /non-read-only/);
assert.throws(() => validateMonarchTokenPayload({ ...validTokenPayload, scope: "mcp:read mcp:write" }), /non-read-only/);
assert.throws(
  () => validateMonarchTokenPayload({ ...validTokenPayload, tokenEndpoint: "https://evil.example/oauth/token/" }),
  /api\.monarch\.com/,
);
assert.throws(
  () => validateMonarchTokenPayload({ ...validTokenPayload, resource: "https://evil.example/mcp" }),
  /resource/,
);
assert.throws(() => validateMonarchTokenPayload({ ...validTokenPayload, refreshToken: "" }), /refreshToken/);

console.log("check:money OK (fixture, leaks, arithmetic, quotes, liveMerge, monarchPure, sqlite, auth, view, tokenUpload)");
