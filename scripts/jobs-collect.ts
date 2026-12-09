// The Jobs collector — runs on the Mac Mini once a day (launchd, see
// scripts/jobs-collector-run.sh), reads every board on the watchlist, and
// posts what it found to the hub. Plain node, no node_modules: it imports only
// lib/jobs modules that use Node built-ins.
//
//   node scripts/jobs-collect.ts                    the daily run
//   node scripts/jobs-collect.ts --dry-run          collect, print, post nothing
//   node scripts/jobs-collect.ts --only illumina,lila-sciences
//   node scripts/jobs-collect.ts --platform Workday
//   node scripts/jobs-collect.ts --local-config     read config/jobs.yml here instead of asking the hub
//                                                   (needs node_modules for js-yaml; dev only)
//   node scripts/jobs-collect.ts --out run.json     also write the payload to a file
//   node scripts/jobs-collect.ts --no-cache         ignore the posting-detail cache
//   node scripts/jobs-collect.ts --test-push        collect nothing: have the hub send one test
//                                                   notification (it makes a sound on the phone)
//   node scripts/jobs-collect.ts --report           collect nothing: print what the hub holds —
//                                                   last run, failing boards, roles by fit
//
// Environment (the launchd wrapper loads ~/.config/keith-hub-jobs/env):
//   JOBS_HUB_URL        default https://hub.keithadair.com
//   JOBS_INGEST_SECRET  shared with the hub; signs every request (lib/jobs/sign.ts)
//   JOBS_STATE_DIR      default ~/.local/share/keith-hub-jobs (detail cache, last payload)
//
// Why here and not on Railway: Workday rate-limits cloud IPs, so that half
// has to run from home — and one collector, one schedule and one push per run
// is simpler than splitting the watchlist across two machines.
//
// Exit code: 0 when the run was delivered and healthy; 1 when it could not be
// delivered, died, or most boards failed. Either way the hub is told what it
// can be told, and the hub raises the alarm (lib/jobs/notify.ts).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COLLECTORS, collectBoard } from "../lib/jobs/collectors/index.ts";
import { DetailCache, Http, chromeDumpDom } from "../lib/jobs/collectors/runtime.ts";
import type { CollectContext } from "../lib/jobs/collectors/runtime.ts";
import { signRequest } from "../lib/jobs/sign.ts";
import { compileTitleFilter, namesSeniorLevel, passesTitleFilter } from "../lib/jobs/titleFilter.ts";
import type { BoardResult, CollectorConfig, Company, IngestPayload } from "../lib/jobs/types.ts";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const HUB = (process.env.JOBS_HUB_URL || "https://hub.keithadair.com").replace(/\/+$/, "");
const SECRET = process.env.JOBS_INGEST_SECRET || "";
const STATE_DIR = process.env.JOBS_STATE_DIR || path.join(os.homedir(), ".local", "share", "keith-hub-jobs");
const DRY = flag("dry-run");
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const log = (msg: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${msg}`);

async function hubRequest(method: "GET" | "POST", pathname: string, body = ""): Promise<Response> {
  if (!SECRET) throw new Error("JOBS_INGEST_SECRET is not set (expected in ~/.config/keith-hub-jobs/env)");
  return fetch(`${HUB}${pathname}`, {
    method,
    headers: { ...signRequest(SECRET, method, pathname, body), ...(body ? { "content-type": "application/json" } : {}) },
    body: body || undefined,
    signal: AbortSignal.timeout(120_000),
  });
}

async function loadConfig(): Promise<CollectorConfig> {
  if (flag("local-config")) {
    const yaml = (await import("js-yaml")).default;
    const { collectorConfigOf, parseJobsConfig } = await import("../lib/jobs/config.ts");
    const file = value("config") ?? path.join(repoRoot, "config", "jobs.yml");
    return collectorConfigOf(parseJobsConfig(yaml.load(fs.readFileSync(file, "utf8"))));
  }
  const res = await hubRequest("GET", "/api/jobs/collector/config");
  if (!res.ok) throw new Error(`the hub refused the config request: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as CollectorConfig;
}

function gitVersion(): string | null {
  try {
    return execFileSync("git", ["-C", repoRoot, "rev-parse", "--short", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}

async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    }),
  );
}

async function deliver(payload: IngestPayload): Promise<boolean> {
  const body = JSON.stringify(payload);
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await hubRequest("POST", "/api/jobs/ingest", body);
      const text = await res.text();
      if (res.ok) {
        log(`delivered to ${HUB}: ${text.slice(0, 400)}`);
        return true;
      }
      log(`hub answered HTTP ${res.status}: ${text.slice(0, 300)}`);
      if (res.status < 500 && res.status !== 429) return false; // a refusal won't change on retry
    } catch (err) {
      log(`delivery attempt ${attempt} failed: ${(err as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, attempt * 20_000));
  }
  return false;
}

type ReportRole = {
  company: string; title: string; fit: string; score: number | null; reason: string | null; pay: string | null;
  location: string | null; workplace: string | null; remote: boolean | null; url: string; isNew: boolean;
  goneAt: string | null; dismissedAt: string | null; appliedAt: string | null;
};
type Report = {
  jobs: ReportRole[];
  status: {
    lastRun: { received_at: string; status: string; boards_ok: number; boards_total: number; candidates: number; new_count: number; gone_count: number; fatal: string | null } | null;
    failedBoards: Array<{ company: string; error: string; failures: number }>;
    emptyBoards: Array<{ company: string }>;
    unscored: number;
    scoreError: string | null;
    alerts: { roles: boolean; health: boolean; fits: string[] };
    pushSubscribed?: boolean;
    thresholds: { likelyMin: number; possibleMin: number; minScore: number };
  };
};

/** `--report`: what the hub holds right now, as text. Exit 1 if the hub has no healthy run. */
async function report(): Promise<number> {
  const res = await hubRequest("GET", "/api/jobs/collector/report");
  if (!res.ok) {
    console.error(`the hub refused the report request: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return 1;
  }
  const data = (await res.json()) as Report;
  const s = data.status;
  if (flag("json")) {
    console.log(JSON.stringify(data, null, 1));
    return 0;
  }
  const open = data.jobs.filter((j) => !j.goneAt && !j.dismissedAt && !j.appliedAt);
  const count = (fit: string) => open.filter((j) => j.fit === fit).length;
  console.log(`Hub: ${HUB}`);
  if (s.lastRun) {
    console.log(
      `Last run: ${s.lastRun.received_at} — ${s.lastRun.status} — ${s.lastRun.boards_ok} of ${s.lastRun.boards_total} boards read, ` +
        `${s.lastRun.candidates} candidates, ${s.lastRun.new_count} new, ${s.lastRun.gone_count} removed`,
    );
    if (s.lastRun.fatal) console.log(`  fatal: ${s.lastRun.fatal}`);
  } else console.log("Last run: none received yet");
  console.log(`Alerts: roles ${s.alerts.roles ? "ON" : "off"} (${s.alerts.fits.join(" + ")}), health ${s.alerts.health ? "ON" : "off"}`);
  if (s.pushSubscribed === false) console.log("  NO DEVICE SUBSCRIBED — alerts go nowhere until one is enabled from the hub's gear menu");
  console.log(`Lines: Likely ≥ $${s.thresholds.likelyMin / 1000}K, Possible ≥ $${s.thresholds.possibleMin / 1000}K posted base; match ≥ ${s.thresholds.minScore}`);
  console.log(
    `Open roles: ${count("likely")} likely, ${count("possible")} possible, ${count("unknown")} unknown, ${count("below")} below target, ` +
      `${count("filtered")} not a match, ${count("unscored")} not scored yet`,
  );
  if (s.unscored > 0) console.log(`  ${s.unscored} waiting to be scored${s.scoreError ? ` — ${s.scoreError}` : ""}`);
  for (const b of s.failedBoards) console.log(`  FAILING: ${b.company} (${b.failures} runs) — ${b.error}`);
  if (s.emptyBoards.length) console.log(`  empty boards: ${s.emptyBoards.map((b) => b.company).join(", ")}`);
  const shown = value("fits")?.split(",") ?? ["likely", "possible", "unknown"];
  for (const fit of shown) {
    const rows = open.filter((j) => j.fit === fit).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    if (rows.length === 0) continue;
    console.log(`\n── ${fit.toUpperCase()} (${rows.length}) ──`);
    for (const j of rows) {
      const where = [j.location, j.workplace ?? (j.remote ? "remote ok" : null)].filter(Boolean).join(" · ");
      console.log(`${j.isNew ? "NEW " : ""}${j.company} — ${j.title}`);
      console.log(`    ${j.pay ?? "no posted range"} · ${where || "location not stated"}${j.score !== null ? ` · match ${j.score}` : ""}`);
      if (j.reason) console.log(`    ${j.reason}`);
      console.log(`    ${j.url}`);
    }
  }
  return s.lastRun && s.lastRun.status !== "failed" ? 0 : 1;
}

/** `--test-push`: one real notification through the hub's own sender. Exit 1 if it wasn't delivered. */
async function testPush(): Promise<number> {
  const res = await hubRequest("POST", "/api/jobs/collector/test-push", "{}");
  const text = await res.text();
  if (!res.ok) {
    console.error(`the hub refused the test push: HTTP ${res.status} ${text.slice(0, 200)}`);
    return 1;
  }
  const out = JSON.parse(text) as { sent: boolean; subscribed: boolean; subscribedAfter: boolean };
  if (out.sent) console.log("sent — the push service accepted it; it should be on the phone now");
  else if (!out.subscribed) console.log("NOT sent — no device is subscribed. Enable alerts from the hub's gear menu on the phone, then try again.");
  else if (!out.subscribedAfter) console.log("NOT sent — the push service rejected the stored subscription for good, and the hub has removed it. Enable alerts again from the gear menu on the phone.");
  else console.log("NOT sent — the push service refused it this time (see the hub's log for the reason).");
  return out.sent ? 0 : 1;
}

async function main(): Promise<number> {
  if (flag("report")) return report();
  if (flag("test-push")) return testPush();
  const started = new Date();
  const host = os.hostname();
  const version = gitVersion();
  const only = value("only")?.split(",").map((s) => s.trim()).filter(Boolean);
  const platform = value("platform")?.toLowerCase();
  const partial = !!only || !!platform;
  let boards: BoardResult[] = [];
  let fatal: string | null = null;

  try {
    const cfg = await loadConfig();
    let companies: Company[] = cfg.companies;
    if (only) {
      const unknown = only.filter((k) => !companies.some((c) => c.key === k));
      if (unknown.length) throw new Error(`--only: no company with key ${unknown.join(", ")}`);
      companies = companies.filter((c) => only.includes(c.key));
    }
    if (platform) companies = companies.filter((c) => c.platform.toLowerCase() === platform || c.collector === platform);
    if (companies.length === 0) throw new Error("nothing to collect — the watchlist (after --only / --platform) is empty");
    log(`collecting ${companies.length} boards${partial ? " (partial)" : ""} · hub ${HUB} · version ${version ?? "?"}`);

    const filter = compileTitleFilter(cfg.title_filter);
    const http = new Http();
    http.setGap("workday", cfg.workday.delay_ms);
    const cache = new DetailCache(flag("no-cache") ? null : path.join(STATE_DIR, "detail-cache.json"));
    const ctx: CollectContext = {
      http,
      passes: (title) => passesTitleFilter(title, filter),
      senior: (title) => namesSeniorLevel(title, filter),
      cfg,
      cache,
      log,
      renderDom: (url) => chromeDumpDom(url),
    };

    const report = (r: BoardResult) => {
      const secs = (r.duration_ms / 1000).toFixed(0);
      if (r.ok) log(`✓ ${r.company} [${r.collector}] ${r.jobs.length} of ${r.total ?? "?"} postings pass the title filter · ${r.requests} requests · ${secs}s`);
      else log(`✗ ${r.company} [${r.collector}] ${r.error} · ${secs}s`);
      boards.push(r);
    };

    // Workday is one service behind many hostnames: its boards go one at a
    // time, in their own lane. Everything else runs four boards at once (each
    // host is still serial and spaced by the Http client).
    const wd = companies.filter((c) => c.collector === "workday");
    const rest = companies.filter((c) => c.collector !== "workday");
    for (const c of companies) if (!COLLECTORS[c.collector]) log(`! ${c.name}: unknown collector "${c.collector}"`);
    await Promise.all([
      (async () => {
        for (const c of wd) report(await collectBoard(c, ctx));
      })(),
      pool(rest, 4, async (c) => report(await collectBoard(c, ctx))),
    ]);
    cache.save();
    // Keep the payload in watchlist order, whatever order boards finished in.
    const order = new Map(companies.map((c, i) => [c.key, i]));
    boards.sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0));
    log(`done: ${http.stats.requests} requests, ${http.stats.retries} retries`);
  } catch (err) {
    fatal = (err as Error).stack?.split("\n").slice(0, 3).join(" | ") ?? String(err);
    log(`FATAL: ${fatal}`);
  }

  const payload: IngestPayload = {
    v: 1,
    run: { started_at: started.toISOString(), finished_at: new Date().toISOString(), host, version, fatal, partial },
    boards,
  };

  const ok = boards.filter((b) => b.ok);
  const failed = boards.filter((b) => !b.ok);
  const candidates = ok.reduce((n, b) => n + b.jobs.length, 0);
  log(`${ok.length} boards read, ${failed.length} failed, ${candidates} candidate roles`);
  for (const b of failed) log(`  failed: ${b.company} — ${b.error}`);

  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(path.join(STATE_DIR, "last-run.json"), JSON.stringify(payload));
  } catch (err) {
    log(`couldn't write last-run.json: ${(err as Error).message}`);
  }
  const out = value("out");
  if (out) fs.writeFileSync(out, JSON.stringify(payload, null, 1));

  if (DRY) {
    for (const b of ok) for (const j of b.jobs) console.log(`  ${b.company} · ${j.title} · ${j.pay_max ? `$${j.pay_min}–$${j.pay_max}` : "no range"} · ${j.location ?? "?"} · ${j.workplace ?? (j.remote ? "remote ok" : "-")}`);
    log("dry run: nothing posted");
    return fatal ? 1 : 0;
  }
  const delivered = await deliver(payload);
  if (!delivered) log("THE RUN WAS NOT DELIVERED — the hub will notice the silence, but check the secret and the hub URL");
  const mostlyFailed = boards.length > 0 && failed.length / boards.length >= 0.5;
  return !delivered || fatal || mostlyFailed ? 1 : 0;
}

// Exit only once stdout has drained: `--report --json | jq` is a pipe, and
// process.exit() straight away cut the JSON off mid-document.
const exitWhenFlushed = (code: number) => process.stdout.write("", () => process.exit(code));
main().then(exitWhenFlushed, (err) => {
  console.error(err);
  exitWhenFlushed(1);
});
