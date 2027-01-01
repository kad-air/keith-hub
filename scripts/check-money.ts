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
import {
  getMoneyAlertConfig,
  getMoneyAlertLog,
  saveMoneyAlertConfig,
  settleMoneyAlerts,
} from "../lib/money/alerts.ts";
import type { PushPayload } from "../lib/money/alerts.ts";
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

// 11. Accuracy validation (tampered debt_diff / net_diff rejected)
assert.ok(
  validateMoneyModel({
    ...fixture,
    accuracy: {
      ...fixture.accuracy!,
      months: [{ ...fixture.accuracy!.months[0], debt_diff: -999 }],
    },
  }).some((p) => p.includes("debt_diff mismatch")),
  "must reject tampered accuracy.months[0].debt_diff",
);
assert.ok(
  validateMoneyModel({
    ...fixture,
    accuracy: {
      ...fixture.accuracy!,
      months: [{ ...fixture.accuracy!.months[0], net_diff: 12345 }],
    },
  }).some((p) => p.includes("net_diff mismatch")),
  "must reject tampered accuracy.months[0].net_diff",
);

// 12. Smart Web Push alerts (temp SQLite + mock PushFn — never reaches a real device)
async function testAlerts() {
  const db = new Database(":memory:");
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    const sent: PushPayload[] = [];
    const push = async (p: PushPayload) => {
      sent.push(p);
      return true;
    };
    const mkStored = (model: MoneyReadModel, pushedAt = "2026-12-31T15:00:00Z") => ({
      asOf: model.as_of,
      generatedAt: model.generated,
      contentHash: "a".repeat(64),
      pushedAt,
      model,
    });
    const baseModel: MoneyReadModel = {
      ...fixture,
      checking: { ...fixture.checking!, balance: 12000, synced: "2026-12-31T14:00:00Z" },
      debts: fixture.debts.map((d) => ({ ...d, synced: "2026-12-31T14:00:00Z", promo_end: null })),
      days: { ...fixture.days, start: "2026-12-31", cash: [12000, 12000, 12000] },
      events: [],
      check: { ok: 10, warn: 0, fail: 0, fails: [], exit: 0 },
    };

    // Isolate cashDip rule for sub-tests a-c so older fixture synced timestamps don't interfere
    saveMoneyAlertConfig(db, {
      enabled: true,
      rules: { cashDip: true, vestAction: false, promoExpiry: false, appleStale: false, dataHealth: false },
    });

    // a) Quiet hours hold (7:00 AM MT = 14:00Z in winter) then 8:00 AM MT delivery
    const dipModel: MoneyReadModel = {
      ...baseModel,
      days: { ...baseModel.days, cash: [12000, 7200, 9000] },
    };
    const held = await settleMoneyAlerts(db, mkStored(dipModel, "2026-12-31T14:00:00Z"), push, {
      now: new Date("2026-12-31T14:00:00Z"),
    });
    assert.equal(held.reason, "held-quiet");
    assert.equal(sent.length, 0);

    const delivered = await settleMoneyAlerts(db, mkStored(dipModel, "2026-12-31T14:00:00Z"), push, {
      now: new Date("2026-12-31T15:05:00Z"),
    });
    assert.equal(delivered.reason, "sent");
    assert.equal(sent.length, 1);
    assert.ok(sent[0].title.includes("Fidelity dip"));

    // b) Cooldown blocks same level, $500 worse re-triggers, hysteresis holds clear until +$250
    const sameDip = await settleMoneyAlerts(db, mkStored(dipModel, "2027-01-01T15:00:00Z"), push, {
      now: new Date("2027-01-01T15:05:00Z"),
    });
    assert.equal(sameDip.reason, "none");

    const worseDip: MoneyReadModel = {
      ...dipModel,
      days: { ...dipModel.days, cash: [12000, 6600, 9000] },
    };
    const refired = await settleMoneyAlerts(db, mkStored(worseDip, "2027-01-01T15:00:00Z"), push, {
      now: new Date("2027-01-01T15:10:00Z"),
    });
    assert.equal(refired.reason, "sent");
    assert.equal(sent.length, 2);

    // 7d cooldown re-triggers
    const worseDipDay9: MoneyReadModel = {
      ...worseDip,
      days: { ...worseDip.days, start: "2027-01-09", cash: [12000, 6600, 9000] },
    };
    const after7d = await settleMoneyAlerts(db, mkStored(worseDipDay9, "2027-01-09T15:00:00Z"), push, {
      now: new Date("2027-01-09T15:05:00Z"),
    });
    assert.equal(after7d.reason, "sent");

    // 8100 is above 8000 but inside $250 hysteresis -> stays remembered, does not re-fire on bounce back to 7500
    const nearClear: MoneyReadModel = {
      ...baseModel,
      checking: { ...baseModel.checking!, balance: 8100 },
      days: { ...baseModel.days, start: "2027-01-09", cash: [8100, 8100] },
    };
    await settleMoneyAlerts(db, mkStored(nearClear, "2027-01-09T16:00:00Z"), push, {
      now: new Date("2027-01-09T16:05:00Z"),
    });
    const bounceDown: MoneyReadModel = {
      ...nearClear,
      checking: { ...nearClear.checking!, balance: 7500 },
      days: { ...nearClear.days, cash: [7500, 7500] },
    };
    const noBounce = await settleMoneyAlerts(db, mkStored(bounceDown, "2027-01-09T16:00:00Z"), push, {
      now: new Date("2027-01-09T16:10:00Z"),
    });
    assert.equal(noBounce.reason, "none", "hysteresis must suppress minor dip rebound");

    // Full clear (>= 8250) removes state so a later dip triggers immediately
    const fullyClear: MoneyReadModel = {
      ...baseModel,
      checking: { ...baseModel.checking!, balance: 9000 },
      days: { ...baseModel.days, start: "2027-01-09", cash: [9000, 9000] },
    };
    await settleMoneyAlerts(db, mkStored(fullyClear, "2027-01-09T17:00:00Z"), push, {
      now: new Date("2027-01-09T17:05:00Z"),
    });

    // c) Master enabled=false holds everything
    saveMoneyAlertConfig(db, { enabled: false });
    const dipDay10: MoneyReadModel = {
      ...dipModel,
      days: { ...dipModel.days, start: "2027-01-10", cash: [12000, 7200, 9000] },
    };
    const offRes = await settleMoneyAlerts(db, mkStored(dipDay10, "2027-01-10T15:00:00Z"), push, {
      now: new Date("2027-01-10T15:05:00Z"),
    });
    assert.equal(offRes.reason, "alerts-off");
    saveMoneyAlertConfig(db, { enabled: true });
    assert.equal(getMoneyAlertConfig(db).enabled, true);

    // d) Vest Day 3 & Day 4, Promo 90/30/7d, Stale sync 3d cooldown, Check fail + recovery, Pipeline stale + digest
    saveMoneyAlertConfig(db, {
      enabled: true,
      rules: { cashDip: true, vestAction: true, promoExpiry: true, appleStale: true, dataHealth: true },
    });
    const comboModel: MoneyReadModel = {
      ...baseModel,
      as_of: "2027-03-04",
      checking: { ...baseModel.checking!, synced: "2027-03-04T12:00:00Z" },
      days: { ...baseModel.days, start: "2027-03-04", cash: [12000, 12000] },
      debts: [
        { ...baseModel.debts[0], promo_end: "2027-05-01", rate_now: 0, apr: 22, synced: "2027-02-28T10:00:00Z" },
        { ...baseModel.debts[1], synced: "2027-03-04T12:00:00Z" },
        { ...baseModel.debts[2], synced: null },
      ],
      events: [{ date: "2027-03-01", what: "Grant vest", amount: 8000, cash: "2027-03-04", pay: "2027-03-05" }],
      payments: [{ month: "2027-03", day: "2027-03-05", days: [["2027-03-05", 5000]], refill: 0, kept: 0, to: [["Card Alpha", 5000, false]] }],
      check: { ok: 8, warn: 0, fail: 1, fails: ["T-Mobile missing"], exit: 1 },
    };
    const countBeforeCombo = sent.length;
    const digest = await settleMoneyAlerts(db, mkStored(comboModel, "2027-03-03T08:00:00Z"), push, {
      now: new Date("2027-03-04T16:00:00Z"), // 32h stale push + vest cash + promo 90d + stale card + check fail
    });
    assert.equal(digest.reason, "sent");
    assert.equal(digest.due, 5);
    assert.equal(sent.length, countBeforeCombo + 1, "multiple alerts must collapse into one digest");
    assert.ok(sent[sent.length - 1].title.includes("Money: 5 alerts"));

    // Next day: vest pay day fires, pipeline_stale fires once for new day, check_fail suppressed by cooldown
    const day2 = await settleMoneyAlerts(db, mkStored(comboModel, "2027-03-03T08:00:00Z"), push, {
      now: new Date("2027-03-05T16:00:00Z"),
    });
    assert.equal(day2.reason, "sent");
    assert.ok(day2.keys.includes("vest_pay:2027-03-05"));
    assert.ok(day2.keys.includes("pipeline_stale"));
    assert.ok(!day2.keys.includes("check_fail"));

    // Promo crosses 30d bucket -> fires again
    const promo30 = await settleMoneyAlerts(
      db,
      mkStored({ ...comboModel, check: { ok: 10, warn: 0, fail: 0, fails: [], exit: 0 } }, "2027-04-05T15:00:00Z"),
      push,
      { now: new Date("2027-04-05T16:00:00Z") },
    );
    assert.equal(promo30.reason, "sent");
    assert.ok(promo30.keys.some((k) => k.endsWith(":30d")));
    assert.ok(promo30.keys.includes("check_fail_recovery"));

    // Promo crosses 7d bucket -> fires again
    const promo7 = await settleMoneyAlerts(
      db,
      mkStored({ ...comboModel, check: { ok: 10, warn: 0, fail: 0, fails: [], exit: 0 } }, "2027-04-26T15:00:00Z"),
      push,
      { now: new Date("2027-04-26T16:00:00Z") },
    );
    assert.equal(promo7.reason, "sent");
    assert.ok(promo7.keys.some((k) => k.endsWith(":7d")));

    // Log recorded entries
    assert.ok(getMoneyAlertLog(db).length >= 5);
  } finally {
    db.close();
  }
}

await testAlerts();

// 13. College block validation (tampered totals rejected)
assert.ok(
  validateMoneyModel({
    ...fixture,
    college: {
      ...fixture.college!,
      totals: { ...fixture.college!.totals, from_529: fixture.college!.totals.from_529 + 500 },
    },
  }).some((p) => p.includes("from_529 + from_cash")),
  "must reject tampered college.totals.from_529",
);
assert.ok(
  validateMoneyModel({
    ...fixture,
    college: {
      ...fixture.college!,
      totals: { ...fixture.college!.totals, total_from_fidelity: fixture.college!.totals.total_from_fidelity + 500 },
    },
  }).some((p) => p.includes("contributions + from_cash")),
  "must reject tampered college.totals.total_from_fidelity",
);

// 14. Vest schedule block validation (tampered awarded_shares rejected)
assert.ok(
  validateMoneyModel({
    ...fixture,
    vests: {
      ...fixture.vests!,
      awarded_shares: fixture.vests!.awarded_shares + 10,
    },
  }).some((p) => p.includes("vests.awarded_shares")),
  "must reject tampered vests.awarded_shares",
);

console.log("check:money OK (fixture, leaks, arithmetic, quotes, liveMerge, monarchPure, sqlite, auth, view, tokenUpload, accuracy, alerts, college, vests)");
