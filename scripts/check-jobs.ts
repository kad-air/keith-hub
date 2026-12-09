// check:jobs — the Jobs section's gate (in prebuild). No network, no model
// call, and no push can leave this process: HTTP comes from recorded
// responses, the scorer is a stub, and `push` is a recorder.
//
//  1. config/jobs.yml as committed: parses, every company resolves to what its
//     collector needs (a typo fails the BUILD, not the nightly run), and the
//     title filter passes the hand-checked roles and refuses the obvious noise.
//  2. The pay parser, on sentences real postings use.
//  3. 🔴 THE EXTERNAL ANCHOR: the collectors, run over real board responses
//     recorded 2026-12-08 (jobs-fixture/http.json), must reproduce the ten
//     roles the owner checked BY HAND that day (jobs-fixture/expected.json —
//     the watchlist Sheet's "Matches today" tab): same range, same fit, same
//     remote flag. Plus the Workable wrong-slug trap and board isolation.
//  4. The polite HTTP client: backs off and retries on 429, and every Workday
//     tenant shares one serial queue.
//  5. Request signing, through the real route handlers and middleware matcher:
//     fails CLOSED when the secret is unset; refuses a stale, tampered,
//     re-pathed or unsigned request.
//  6. Ingest, in a throwaway database through the real schema: baselines never
//     notify, a failed board changes nothing, two misses before "removed",
//     reappearance, partial runs, a company leaving the watchlist.
//  7. Notifications: one push per settle, Likely/Possible only, none when
//     nothing is new, none while role alerts are off (but recorded as held),
//     and the three health alarms.
//  8. The landmine pins: the collector needs no node_modules, headless Chrome
//     is always muted, and fit is never a stored column.
//
// Stated limit: sections 6–7 drive the real store with payloads built here, so
// they prove the rules, not that tomorrow's boards still answer. That is what
// the status section and the health push are for.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtureDir = path.join(repoRoot, "jobs-fixture");

let failures = 0;
function assert(cond: unknown, label: string): void {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures++;
    console.error(`  ✗ ${label}`);
  }
}
const eq = (a: unknown, b: unknown, label: string) => assert(a === b, `${label}${a === b ? "" : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`}`);

// A throwaway working directory: lib/db.ts puts the database under cwd/data.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "check-jobs-"));
process.chdir(tmp);
process.env.JOBS_CONFIG_PATH = path.join(repoRoot, "config", "jobs.yml");
delete process.env.ANTHROPIC_API_KEY;

const { getJobsConfig } = await import("../lib/jobs/configFile.ts");
const { parseJobsConfig, collectorConfigOf, JobsConfigError } = await import("../lib/jobs/config.ts");
const { compileTitleFilter, passesTitleFilter, namesSeniorLevel } = await import("../lib/jobs/titleFilter.ts");
const { parsePay } = await import("../lib/jobs/pay.ts");
const { compFit, overallFit } = await import("../lib/jobs/fit.ts");
const { COLLECTORS, collectBoard } = await import("../lib/jobs/collectors/index.ts");
const { Http, DetailCache } = await import("../lib/jobs/collectors/runtime.ts");
const { slugFromUrl } = await import("../lib/jobs/collectors/public.ts");
const { workdaySite } = await import("../lib/jobs/collectors/workday.ts");
const { oracleSite } = await import("../lib/jobs/collectors/enterprise.ts");
const { signRequest, verifyRequest, MAX_SKEW_SECONDS } = await import("../lib/jobs/sign.ts");
const store = await import("../lib/jobs/store.ts");
const { scorePending, buildSystemPrompt, MAX_ATTEMPTS } = await import("../lib/jobs/score.ts");
const notify = await import("../lib/jobs/notify.ts");
const { getJobsPageData } = await import("../lib/jobs/view.ts");
import type { JobsConfig } from "../lib/jobs/config.ts";
import type { Scorer } from "../lib/jobs/score.ts";
import type { PushPayload } from "../lib/jobs/notify.ts";
import type { BoardResult, Company, IngestPayload, JobPosting } from "../lib/jobs/types.ts";
import type { CollectContext } from "../lib/jobs/collectors/runtime.ts";

// ── 1. The committed config ────────────────────────────────────────────────
console.log("1. config/jobs.yml");
const config = getJobsConfig();
assert(config.companies.length >= 1, `parses (${config.companies.length} companies)`);
eq(new Set(config.companies.map((c) => c.key)).size, config.companies.length, "company keys are unique");
assert(config.fit.likely_min > config.fit.possible_min, "fit.likely_min is above fit.possible_min");
{
  const problems: string[] = [];
  for (const c of config.companies) {
    try {
      if (!COLLECTORS[c.collector]) throw new Error(`unknown collector ${c.collector}`);
      const need = (name: string) => {
        if (c.options[name] === undefined) throw new Error(`needs "${name}:"`);
      };
      if (["greenhouse", "lever", "ashby", "smartrecruiters", "workable"].includes(c.collector)) slugFromUrl(c);
      if (c.collector === "workday") workdaySite(c);
      if (c.collector === "oracle") oracleSite(c);
      if (c.collector === "eightfold" && !c.options.domain && !new URL(c.url).searchParams.get("domain")) need("domain");
      if (c.collector === "jobvite") need("feed");
      if (c.collector === "wordpress") need("route");
      if (c.collector === "ukg" && !/\/JobBoard\/[0-9a-f-]{36}/i.test(c.url)) throw new Error("the URL lacks the full board id");
      for (const opt of ["rows_pattern", "link_pattern", "scope_pattern", "keep"]) {
        if (typeof c.options[opt] === "string") new RegExp(c.options[opt] as string, "is");
      }
      if (typeof c.options.rows_pattern === "string" && !/\(\?<title>/.test(c.options.rows_pattern)) throw new Error("rows_pattern needs a (?<title>…) group");
    } catch (err) {
      problems.push(`${c.name}: ${(err as Error).message}`);
    }
  }
  assert(problems.length === 0, `every company resolves to what its collector needs${problems.length ? ` — ${problems.join("; ")}` : ""}`);
}
{
  const bad = (mutate: (raw: Record<string, unknown>) => void, label: string) => {
    const raw = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
    // parseJobsConfig takes the YAML shape; the parsed config is close enough once options are flattened back.
    raw.companies = (config.companies as Company[]).map((c) => ({ name: c.name, key: c.key, collector: c.collector, url: c.url, ...c.options }));
    mutate(raw);
    let threw = false;
    try {
      parseJobsConfig(raw);
    } catch (err) {
      threw = err instanceof JobsConfigError;
    }
    assert(threw, `a config with ${label} is refused`);
  };
  bad((r) => ((r.companies as Array<Record<string, unknown>>)[0].collector = "greenhous"), "a misspelled collector");
  bad((r) => ((r.companies as Array<Record<string, unknown>>)[1].key = (r.companies as Array<Record<string, unknown>>)[0].key), "a duplicate key");
  bad((r) => ((r.title_filter as Record<string, unknown>).level = ["(unclosed"]), "a broken title pattern");
  bad((r) => ((r.fit as Record<string, unknown>).possible_min = 900000), "possible_min above likely_min");
  bad((r) => ((r.companies as Array<Record<string, unknown>>)[0].url = "not a url"), "a company url that isn't one");
}
const filter = compileTitleFilter(config.title_filter);
const passes = (t: string) => passesTitleFilter(t, filter);
const expected = JSON.parse(fs.readFileSync(path.join(fixtureDir, "expected.json"), "utf8")) as {
  roles: Array<{ company: string; id: string; title: string; fit: string; pay_min: number | null; pay_max: number | null; remote: boolean }>;
};
for (const r of expected.roles) assert(passes(r.title), `title filter passes the hand-checked "${r.title}"`);
for (const t of [
  "Principal Software Engineer, Platform",
  "Director of Sales, Software",
  "Senior Product Manager",
  "Medical Director, Oncology",
  "Quality Director, Digital Manufacturing",
  "VP, Product Marketing",
  "Associate General Counsel, Technology",
  "Manufacturing Technician II",
  "Software Engineering Intern",
  "Director, Clinical Data Management",
]) {
  assert(!passes(t), `title filter refuses "${t}"`);
}

// ── 2. The pay parser ──────────────────────────────────────────────────────
console.log("2. pay parser");
{
  const cases: Array<[string, [number, number] | null, string?]> = [
    ["The salary range for this position is $155,000-190,000 per year.", [155000, 190000]],
    ["The estimated base salary range for the Director role based in the United States of America is: $205,100 - $307,700. Should the level change", [205100, 307700]],
    ["Base Pay Range $157,000 — $212,000 USD", [157000, 212000]],
    ["Compensation: $180-220K plus equity", [180000, 220000]],
    ["Salary range: USD 150,000 to 200,000 depending on experience", [150000, 200000]],
    ["Pay range: $72.50 - $96.00 per hour", [150800, 199680]],
    ["Bay Area: $240,000 - $290,000. All other US locations: $210,000 - $255,000.", [240000, 290000]],
    ["It's part of a new $6.6 billion investment in America's submarine industrial base.", null],
    ["We match 401(k) contributions up to 4% and offer a $500 wellness stipend.", null],
    ["5-10 years of experience leading teams of 20-30 engineers", null],
    ["We raised $50,000,000 to $75,000,000 in Series C funding", null],
    ["Sign-on bonus of $25,000 for eligible hires", null],
    ["The base salary for this role is $210,000.", [210000, 210000]],
    ["Salary band: €70,000 - €106,000", [70000, 106000], "EUR"],
    ["Please contact us to request accommodation. . Salary Range 176,985.30USD -239,450.70 USD", [176985, 239451]],
  ];
  for (const [text, want, currency] of cases) {
    const got = parsePay(text);
    const ok = want === null ? got === null : got !== null && got.min === want[0] && got.max === want[1] && got.currency === (currency ?? "USD");
    assert(ok, `${want ? `${want[0]}–${want[1]}${currency ? ` ${currency}` : ""}` : "no pay"} ← "${text.slice(0, 62)}…"${ok ? "" : ` (got ${JSON.stringify(got)})`}`);
  }
  eq(compFit(300000, "USD", config.fit), "likely", "fit: tops out exactly at likely_min is Likely");
  eq(compFit(299999, "USD", config.fit), "possible", "fit: one dollar under is Possible");
  eq(compFit(230000, "USD", config.fit), "possible", "fit: exactly possible_min is Possible");
  eq(compFit(229999, "USD", config.fit), "below", "fit: under possible_min is Below target");
  eq(compFit(null, null, config.fit), "unknown", "fit: no posted range is Unknown");
  eq(compFit(400000, "EUR", config.fit), "unknown", "fit: a range not in dollars is Unknown, never compared to dollar lines");
  eq(overallFit({ pay_max: 400000, pay_currency: "USD", score: config.scoring.min_score - 1 }, config.fit, config.scoring.min_score), "filtered", "fit: a top-paying role under min_score is Not a match");
  eq(overallFit({ pay_max: 400000, pay_currency: "USD", score: null }, config.fit, config.scoring.min_score), "unscored", "fit: an unscored role is neither");
}

// ── 3. Collectors over recorded real responses ─────────────────────────────
console.log("3. collectors vs the hand-checked roles (recorded 2026-12-08)");
const recorded = JSON.parse(fs.readFileSync(path.join(fixtureDir, "http.json"), "utf8")) as Record<string, { status: number; body: string }>;
const requestsMade: string[] = [];
const fixtureFetch = async (url: string, init: RequestInit): Promise<Response> => {
  const method = (init.method ?? "GET").toUpperCase();
  const key = `${method} ${url}${typeof init.body === "string" ? ` ${init.body}` : ""}`;
  requestsMade.push(key);
  const hit = recorded[key];
  if (!hit) return new Response("not recorded", { status: 599 });
  return new Response(hit.body, { status: hit.status });
};
const noSleep = async () => {};
function makeCtx(overrides: Partial<CollectContext> = {}): CollectContext {
  const cfg = collectorConfigOf(config);
  return {
    http: new Http({ fetchImpl: fixtureFetch, defaultGapMs: 0, maxAttempts: 2, sleepImpl: noSleep }),
    passes,
    senior: (t) => namesSeniorLevel(t, filter),
    // One search term, one page: what was recorded for the Workday fixture.
    cfg: { ...cfg, search_terms: ["director"], workday: { ...cfg.workday, search_terms: ["director"], max_pages_per_term: 1 } },
    cache: new DetailCache(null),
    log: () => {},
    renderDom: async () => {
      throw new Error("check:jobs never launches a browser");
    },
    ...overrides,
  };
}
const company = (key: string): Company => {
  const c = config.companies.find((x) => x.key === key);
  if (!c) throw new Error(`fixture company ${key} is no longer in config/jobs.yml — re-point the fixture, don't delete the assertion`);
  return c;
};
const results = new Map<string, BoardResult>();
for (const key of ["lila-sciences", "anduril", "dotmatics", "tulip", "benchling", "hadrian", "illumina", "myriad-genetics", "automata", "mendix", "tetrascience"]) {
  const r = await collectBoard(company(key), makeCtx());
  results.set(key, r);
  assert(r.ok, `${key}: read${r.ok ? ` (${r.jobs.length} of ${r.total} pass the filter)` : ` — ${r.error}`}`);
}
for (const want of expected.roles) {
  const job = results.get(want.company)?.jobs.find((j) => j.external_id === want.id);
  if (!job) {
    assert(false, `${want.company}: "${want.title}" was collected`);
    continue;
  }
  eq(job.pay_min, want.pay_min, `${want.title}: posted minimum`);
  eq(job.pay_max, want.pay_max, `${want.title}: posted maximum`);
  eq(compFit(job.pay_max, job.pay_currency, config.fit), want.fit, `${want.title}: fit`);
  assert(want.remote ? job.remote === true : job.remote !== true, `${want.title}: ${want.remote ? "remote-eligible" : "not flagged remote"}`);
  assert((job.excerpt ?? "").length > 200, `${want.title}: carries a description for the scoring pass`);
}
{
  const illumina = results.get("illumina")!;
  const pm = illumina.jobs.find((j) => /IVD/.test(j.title));
  assert(pm && pm.pay_min === 205100 && pm.pay_max === 307700, "workday: pay comes from the detail page's sentence ($205,100–$307,700)");
  assert(pm?.url.startsWith("https://illumina.wd1.myworkdayjobs.com/"), "workday: links to the public posting");
  assert(!illumina.jobs.some((j) => /HRBP|Finance/.test(j.title)), "workday: HR and finance directors don't pass the title filter");
  const myriad = results.get("myriad-genetics")!;
  assert(myriad.jobs.length >= 1 && myriad.jobs.every((j) => j.url.includes("/sites/CX_2001/job/")), "oracle: postings link into the right site");
}
{
  // 🔴 Workable: a slug that belongs to someone else must be refused by name.
  const wrongName = await collectBoard({ ...company("tetrascience"), key: "x1", name: "Tulip" }, makeCtx());
  assert(!wrongName.ok && /is the account "TetraScience"/.test(wrongName.error ?? ""), "workable: a slug that is another company's account is refused by name");
  const strayAccount = await collectBoard({ ...company("tetrascience"), key: "x2", name: "Ganymede", url: "https://apply.workable.com/machinemetrics" }, makeCtx());
  assert(!strayAccount.ok && /MachineMetrics/.test(strayAccount.error ?? ""), "workable: a real but different account (recorded live) is refused");
  const noSuch = await collectBoard({ ...company("tetrascience"), key: "x3", url: "https://apply.workable.com/definitely-not-a-real-slug-xyz" }, makeCtx());
  assert(!noSuch.ok, "workable: a slug with no account fails the board");
}
{
  // 🔴 One broken board never kills a run.
  const unrecorded = await collectBoard({ ...company("lila-sciences"), key: "x4", url: "https://job-boards.greenhouse.io/no-such-board" }, makeCtx());
  assert(!unrecorded.ok && unrecorded.jobs.length === 0 && !!unrecorded.error, "a board that errors comes back ok:false with a reason, not an exception");
  const exploding = await collectBoard({ ...company("lila-sciences"), key: "x5", collector: "nonsense" as Company["collector"] }, makeCtx());
  assert(!exploding.ok, "an unknown collector is a failed board, not a crash");
  const garbage = await collectBoard(
    company("lila-sciences"),
    makeCtx({ http: new Http({ fetchImpl: async () => new Response("<html>maintenance</html>", { status: 200 }), defaultGapMs: 0, sleepImpl: noSleep }) }),
  );
  assert(!garbage.ok && /expected JSON/.test(garbage.error ?? ""), "a board answering HTML where JSON belongs is a failed board");
  const hung = await collectBoard(
    company("lila-sciences"),
    makeCtx({ http: new Http({ fetchImpl: () => new Promise<Response>(() => {}), defaultGapMs: 0, sleepImpl: noSleep }) }),
    30,
  );
  assert(!hung.ok && /gave up/.test(hung.error ?? ""), "a board that hangs is given up on");
}

// ── 4. The polite HTTP client ──────────────────────────────────────────────
console.log("4. http: backoff and the shared Workday queue");
{
  const slept: number[] = [];
  let calls = 0;
  const http = new Http({
    fetchImpl: async () => (++calls === 1 ? new Response("slow down", { status: 429, headers: { "retry-after": "7" } }) : new Response("{}", { status: 200 })),
    defaultGapMs: 0,
    sleepImpl: async (ms) => void slept.push(ms),
  });
  const res = await http.request("https://a.wd1.myworkdayjobs.com/x");
  assert(res.status === 200 && calls === 2, "a 429 is retried");
  assert(slept.includes(7000), "…after waiting out Retry-After");
  let always = 0;
  const stubborn = new Http({ fetchImpl: async () => (always++, new Response("no", { status: 429 })), defaultGapMs: 0, maxAttempts: 3, sleepImpl: noSleep });
  let threw = false;
  try {
    await stubborn.request("https://a.wd1.myworkdayjobs.com/x");
  } catch {
    threw = true;
  }
  assert(threw && always === 3, "a board that keeps answering 429 is given up on after a bounded number of tries");
  let notFound = 0;
  const gone = new Http({ fetchImpl: async () => (notFound++, new Response("nope", { status: 404 })), defaultGapMs: 0, sleepImpl: noSleep });
  try {
    await gone.request("https://example.com/x");
  } catch {
    /* expected */
  }
  eq(notFound, 1, "a 404 is not retried");

  // Two different Workday tenants must never be in flight at once.
  let inFlight = 0;
  let maxInFlight = 0;
  const serial = new Http({
    fetchImpl: async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 15));
      inFlight--;
      return new Response("{}", { status: 200 });
    },
    defaultGapMs: 0,
  });
  await Promise.all([
    serial.request("https://illumina.wd1.myworkdayjobs.com/a"),
    serial.request("https://abbott.wd5.myworkdayjobs.com/b"),
    serial.request("https://stryker.wd1.myworkdayjobs.com/c"),
  ]);
  eq(maxInFlight, 1, "all Workday tenants share ONE serial queue");
  inFlight = 0;
  maxInFlight = 0;
  await Promise.all([serial.request("https://boards-api.greenhouse.io/a"), serial.request("https://api.lever.co/b")]);
  eq(maxInFlight, 2, "different hosts elsewhere do run side by side (so the serial assertion can fail)");
  const gapped: number[] = [];
  const spaced = new Http({ fetchImpl: async () => new Response("{}"), defaultGapMs: 0, sleepImpl: async (ms) => void gapped.push(ms) });
  spaced.setGap("workday", 1500);
  await spaced.request("https://a.wd1.myworkdayjobs.com/1");
  await spaced.request("https://b.wd5.myworkdayjobs.com/2");
  assert(gapped.some((ms) => ms > 1000 && ms <= 1500), "the Workday gap is waited out between tenants");
}

{
  // Workday paging: keeps going while pages still hold senior titles, stops
  // after two that don't, and never passes the cap.
  const offsets: number[] = [];
  const pageOf = (offset: number, seniorUntil: number) =>
    JSON.stringify({
      total: 400,
      jobPostings: Array.from({ length: 20 }, (_, i) => ({ title: offset < seniorUntil ? `Director, Field Service ${offset + i}` : `Service Technician ${offset + i}`, externalPath: `/job/x/${offset + i}`, bulletFields: [`R${offset + i}`] })),
    });
  const paging = (seniorUntil: number, cap: number) => {
    offsets.length = 0;
    const cfg = collectorConfigOf(config);
    return makeCtx({
      http: new Http({
        fetchImpl: async (_url, init) => {
          const offset = (JSON.parse(String(init.body)) as { offset: number }).offset;
          offsets.push(offset);
          return new Response(pageOf(offset, seniorUntil));
        },
        defaultGapMs: 0,
        sleepImpl: noSleep,
      }),
      cfg: { ...cfg, workday: { ...cfg.workday, search_terms: ["director"], max_pages_per_term: cap } },
    });
  };
  await collectBoard(company("illumina"), paging(120, 25));
  eq(offsets.length, 8, "workday: six pages of directors are all read, then two barren pages end the search");
  await collectBoard(company("illumina"), paging(100000, 4));
  eq(offsets.length, 4, "workday: …and the page cap is never passed");
}

// ── 5. Signing, the routes, the middleware matcher ─────────────────────────
console.log("5. request signing (fails closed)");
const SECRET = "check-jobs-secret";
{
  const body = '{"v":1}';
  const now = Date.UTC(2026, 11, 9, 12, 0, 0);
  const h = signRequest(SECRET, "POST", "/api/jobs/ingest", body, now);
  const headers = (extra: Record<string, string> = {}) => new Headers({ ...h, ...extra });
  assert(verifyRequest(SECRET, headers(), "POST", "/api/jobs/ingest", body, now).ok, "a correctly signed request verifies");
  assert(!verifyRequest(undefined, headers(), "POST", "/api/jobs/ingest", body, now).ok, "🔴 unset secret refuses even a correctly signed request");
  assert(!verifyRequest("", headers(), "POST", "/api/jobs/ingest", body, now).ok, "an empty secret refuses");
  assert(!verifyRequest("other-secret", headers(), "POST", "/api/jobs/ingest", body, now).ok, "the wrong secret refuses");
  assert(!verifyRequest(SECRET, headers(), "POST", "/api/jobs/ingest", '{"v":2}', now).ok, "a changed body refuses");
  assert(!verifyRequest(SECRET, headers(), "POST", "/api/jobs/collector/config", body, now).ok, "the same signature on another path refuses");
  assert(!verifyRequest(SECRET, headers(), "GET", "/api/jobs/ingest", body, now).ok, "the same signature with another method refuses");
  assert(!verifyRequest(SECRET, headers(), "POST", "/api/jobs/ingest", body, now + (MAX_SKEW_SECONDS + 5) * 1000).ok, "a replay after the window refuses");
  assert(verifyRequest(SECRET, headers(), "POST", "/api/jobs/ingest", body, now + (MAX_SKEW_SECONDS - 5) * 1000).ok, "…and inside the window still verifies");
  assert(!verifyRequest(SECRET, new Headers(), "POST", "/api/jobs/ingest", body, now).ok, "no signature headers refuses");
  assert(!verifyRequest(SECRET, headers({ "x-jobs-signature": "v1=00" }), "POST", "/api/jobs/ingest", body, now).ok, "a short forged signature refuses (and does not throw)");
}
{
  const { NextRequest } = await import("next/server");
  const ingest = await import("../app/api/jobs/ingest/route.ts");
  const collectorConfig = await import("../app/api/jobs/collector/config/route.ts");
  const { middleware, config: mwConfig } = await import("../middleware.ts");
  const matcher_ = (src: string) => new RegExp(`^${src}$`);
  const post = (body: string, headers: Record<string, string> = {}) =>
    ingest.POST(new NextRequest("http://localhost/api/jobs/ingest", { method: "POST", body, headers }));

  delete process.env.JOBS_INGEST_SECRET;
  const signed = signRequest(SECRET, "POST", "/api/jobs/ingest", '{"v":99}');
  eq((await post('{"v":99}', signed)).status, 401, "🔴 ingest route: secret unset → 401 for a signed request (fail closed)");
  process.env.JOBS_INGEST_SECRET = SECRET;
  eq((await post('{"v":99}')).status, 401, "ingest route: unsigned → 401");
  eq((await post('{"v":99}', signRequest("wrong", "POST", "/api/jobs/ingest", '{"v":99}'))).status, 401, "ingest route: wrong secret → 401");
  const accepted = await post('{"v":99}', signed);
  eq(accepted.status, 400, "ingest route: a correctly signed request gets past auth and is judged on its contents");
  assert(/unsupported payload version/.test(JSON.stringify(await accepted.json())), "…and an unknown payload version is refused by name");
  eq((await post("not json", signRequest(SECRET, "POST", "/api/jobs/ingest", "not json"))).status, 400, "ingest route: a signed non-JSON body → 400");

  const cfgReq = (headers: Record<string, string> = {}) => collectorConfig.GET(new NextRequest("http://localhost/api/jobs/collector/config", { headers }));
  eq((await cfgReq()).status, 401, "collector config route: unsigned → 401");
  const cfgRes = await cfgReq(signRequest(SECRET, "GET", "/api/jobs/collector/config", ""));
  eq(cfgRes.status, 200, "collector config route: signed → 200");
  const served = (await cfgRes.json()) as { companies: Company[]; title_filter: unknown };
  eq(served.companies.length, config.companies.filter((c) => c.enabled).length, "…and serves the watchlist the hub has");
  assert(!JSON.stringify(served).includes(config.profile.slice(0, 40)), "…without the profile (the collector has no use for it)");

  const reportRoute = await import("../app/api/jobs/collector/report/route.ts");
  const rep = (headers: Record<string, string> = {}) => reportRoute.GET(new NextRequest("http://localhost/api/jobs/collector/report", { headers }));
  eq((await rep()).status, 401, "collector report route: unsigned → 401");
  eq((await rep(signRequest(SECRET, "GET", "/api/jobs/collector/config", ""))).status, 401, "collector report route: a signature made for the config path → 401");
  const repRes = await rep(signRequest(SECRET, "GET", "/api/jobs/collector/report", ""));
  eq(repRes.status, 200, "collector report route: signed → 200");
  assert(Array.isArray(((await repRes.json()) as { jobs: unknown[] }).jobs), "…and returns the page's read model");
  eq(Object.keys(reportRoute).filter((k) => /^[A-Z]+$/.test(k)).join(","), "GET", "…and is read-only (GET is its only handler)");
  assert(!matcher_(mwConfig.matcher[0]).test("/api/jobs/collector/report"), "middleware matcher leaves /api/jobs/collector/report to its own auth");

  // The machine routes are exempt from the cookie gate; nothing else under /api/jobs is.
  const matcher = new RegExp(`^${mwConfig.matcher[0]}$`);
  assert(!matcher.test("/api/jobs/ingest"), "middleware matcher leaves /api/jobs/ingest to its own auth");
  assert(!matcher.test("/api/jobs/collector/config"), "middleware matcher leaves /api/jobs/collector/config to its own auth");
  for (const p of ["/api/jobs", "/api/jobs/lila-sciences%3A123", "/jobs", "/api/jobs/collectorx"]) assert(matcher.test(p), `middleware still gates ${p}`);
  process.env.FEED_PASSWORD = "check-password";
  const gated = await middleware(new NextRequest("http://localhost/api/jobs"));
  eq(gated.status, 401, "…and /api/jobs without the hub cookie is 401");
  const page = await middleware(new NextRequest("http://localhost/jobs"));
  assert(/\/login$/.test(page.headers.get("location") ?? ""), "…and /jobs without the hub cookie goes to the login page");
  delete process.env.FEED_PASSWORD;
}

// ── 6. Ingest ──────────────────────────────────────────────────────────────
console.log("6. ingest: baselines, failures, removal");
const { getDb } = await import("../lib/db.ts");
const db = getDb();
const posting = (id: string, title: string, pay: [number, number] | null = null, extra: Partial<JobPosting> = {}): JobPosting => ({
  external_id: id, title, url: `https://example.com/jobs/${id}`, location: "Remote - USA", remote: true, workplace: "remote",
  pay_min: pay?.[0] ?? null, pay_max: pay?.[1] ?? null, pay_currency: pay ? "USD" : null, pay_text: null,
  posted_at: "2026-12-01T00:00:00.000Z", department: "Product", excerpt: "Lead the lab platform product organisation.", ...extra,
});
const board = (key: string, jobs: JobPosting[] | null, error = "HTTP 503 from example.com"): BoardResult => ({
  key, company: key.toUpperCase(), platform: "Greenhouse", collector: "greenhouse", ok: jobs !== null, error: jobs === null ? error : null,
  method: jobs ? "api" : null, total: jobs ? jobs.length + 40 : null, duration_ms: 1200, requests: 3, jobs: jobs ?? [],
});
let clock = Date.UTC(2026, 11, 9, 13, 0, 0);
const tick = (hours: number) => new Date((clock += hours * 3_600_000));
const run = (boards: BoardResult[], opts: { partial?: boolean; fatal?: string | null } = {}) => {
  const now = tick(24);
  const payload: IngestPayload = {
    v: 1,
    run: { started_at: new Date(now.getTime() - 600_000).toISOString(), finished_at: now.toISOString(), host: "check", version: "abc1234", fatal: opts.fatal ?? null, partial: opts.partial ?? false },
    boards,
  };
  return store.ingestRun(db, store.validatePayload(JSON.parse(JSON.stringify(payload))), { failingFraction: config.notify.failing_fraction, now });
};
const row = (id: string) => store.getJob(db, id);
const pushes: PushPayload[] = [];
const push = async (p: PushPayload) => (pushes.push(p), true);
const scores = new Map<string, number>();
const seenByScorer: Array<{ dismissed: string[]; kept: string[] }> = [];
const scorer: Scorer = async (jobs, ctx) => {
  seenByScorer.push({ dismissed: ctx.dismissed.map((e) => e.title), kept: ctx.kept.map((e) => e.title) });
  return jobs.map((j) => ({ id: j.id, score: scores.get(j.id) ?? 80, flag: "none" as const, reason: `stub reason for ${j.title}` }));
};
const cfgWith = (over: Partial<JobsConfig["notify"]>): JobsConfig => ({ ...config, notify: { ...config.notify, fits: ["likely", "possible"], ...over } });
const settle = async (c: JobsConfig) => {
  await scorePending(db, c, scorer);
  return notify.settleRoleNotifications(db, c, push, new Date(clock));
};

// Run 1 — the first run ever. A and B read; C is down.
const r1 = run([board("a", [posting("a1", "Head of Lab Platform", [300000, 360000]), posting("a2", "Director, Product", [240000, 280000])]), board("b", [posting("b1", "VP Product, MES", [320000, 400000])]), board("c", null)]);
eq(r1.status, "ok", "run 1: one board of three down is still an ok run");
eq(r1.newCount, 3, "run 1: three roles stored");
eq(r1.freshCount, 0, "🔴 run 1: none of them can notify (every board's first read is its baseline)");
eq(row("a:a1")?.notify_state, "baseline", "run 1: roles are marked baseline");
await settle(cfgWith({ roles: true }));
eq(pushes.length, 0, "🔴 the seed run pushes nothing, even with role alerts on and two Likely roles in it");
eq(row("a:a1")?.score, 80, "…but its roles are scored, so the page can show what it found");
eq(store.listBoards(db).find((b) => b.company_key === "c")?.consecutive_failures, 1, "run 1: the failed board is recorded with its error");

// Run 2 — B is down; A drops a2 and gains a3; C reads for the first time.
const r2 = run([board("a", [posting("a1", "Head of Lab Platform", [300000, 360000]), posting("a3", "Head of Software Product", [400000, 500000])]), board("b", null), board("c", [posting("c1", "Director, Digital Manufacturing", [310000, 350000])])]);
eq(r2.freshCount, 1, "run 2: one role can notify (a3) — C's first read is C's baseline");
eq(row("c:c1")?.baseline, 1, "🔴 a board that was down on day one gets its baseline on the day it first reads");
eq(row("b:b1")?.missing_runs, 0, "🔴 a failed board's roles are not counted as missing");
eq(row("b:b1")?.gone_at, null, "…and not marked removed");
eq(row("a:a2")?.missing_runs, 1, "a role missing from one good read is counted");
eq(row("a:a2")?.gone_at, null, "…but not yet removed (one flaky read never removes a role)");
eq(store.listBoards(db).find((b) => b.company_key === "b")?.last_ok_at !== null, true, "the failed board keeps its last good read time");
const s2 = await settle(cfgWith({ roles: false }));
eq(pushes.length, 0, "🔴 role alerts off: a new Likely role sends nothing");
eq(row("a:a3")?.notify_state, "held", "…the role is marked held");
assert(s2.record && !s2.sent && s2.record.reason === "alerts-off" && /Head of Software Product at A/.test(s2.record.body), "…and what the push would have said is recorded for the status section");

// Run 3 — alerts on. a2 missing again; four new roles of four different fits.
scores.set("a:a6", 20);
const r3 = run([
  board("a", [
    posting("a1", "Head of Lab Platform", [300000, 360000]),
    posting("a3", "Head of Software Product", [400000, 500000]),
    posting("a4", "Director, LIMS Product", [240000, 290000]),
    posting("a5", "VP, Lab Automation Platform", [310000, 380000]),
    posting("a6", "Director, Financial Systems", [330000, 390000]),
    posting("a7", "Director, Product Operations", [150000, 190000]),
    posting("a8", "Head of Informatics", null),
  ]),
  board("b", [posting("b1", "VP Product, MES", [320000, 400000])]),
  board("c", [posting("c1", "Director, Digital Manufacturing", [310000, 350000])]),
]);
eq(r3.goneCount, 1, "run 3: a2, missing from two good reads in a row, is removed");
assert(row("a:a2")?.gone_at !== null, "…gone_at is set");
const s3 = await settle(cfgWith({ roles: true }));
eq(pushes.length, 1, "🔴 five new roles → exactly ONE push");
eq(pushes[0]?.title, "2 new roles", "…counting only the Likely and the Possible one");
assert(pushes[0]?.body.indexOf("VP, Lab Automation Platform") === 0 && pushes[0]?.body.includes("Director, LIMS Product at A"), "…Likely first, then Possible");
eq(pushes[0]?.url, "/jobs", "…and it opens the Jobs page");
eq(row("a:a5")?.notify_state, "sent", "the notified roles are marked sent");
eq(row("a:a6")?.notify_state, "skipped", "a high-paying role the scorer rejects is not pushed");
eq(row("a:a7")?.notify_state, "skipped", "a Below-target role is not pushed");
eq(row("a:a8")?.notify_state, "skipped", "an Unknown (no posted range) role is not pushed");
eq(s3.notifiable, 2, "settle reports two notifiable roles");
await settle(cfgWith({ roles: true }));
eq(pushes.length, 1, "🔴 nothing new → no push");

// Run 4 — a2 comes back; nothing else changes.
run([
  board("a", ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"].map((id) => posting(id, `Director, Product ${id}`, [240000, 280000]))),
  board("b", [posting("b1", "VP Product, MES", [320000, 400000])]),
  board("c", [posting("c1", "Director, Digital Manufacturing", [310000, 350000])]),
]);
eq(row("a:a2")?.gone_at, null, "a removed role that reappears is open again");
eq(row("a:a2")?.notify_state, "baseline", "…as the same row, with its history");
await settle(cfgWith({ roles: true }));
eq(pushes.length, 1, "…and a reappearance does not notify");
{
  // A refresh never blanks what an earlier run knew.
  run([
    board("a", ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"].map((id) => posting(id, `Director, Product ${id}`, null, { excerpt: null, location: null }))),
    board("b", [posting("b1", "VP Product, MES", [320000, 400000])]),
    board("c", [posting("c1", "Director, Digital Manufacturing", [310000, 350000])]),
  ]);
  eq(row("a:a3")?.pay_max, 280000, "a run whose detail fetch failed (no pay) keeps the range a past run found");
  assert(!!row("a:a3")?.excerpt, "…and the description");
}
{
  // Dismissed before the verdict: never pushed.
  run([
    board("a", [...["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"].map((id) => posting(id, `Director, Product ${id}`, [240000, 280000])), posting("a9", "Head of Platform", [350000, 420000])]),
    board("b", [posting("b1", "VP Product, MES", [320000, 400000])]),
    board("c", [posting("c1", "Director, Digital Manufacturing", [310000, 350000])]),
  ]);
  store.applyJobAction(db, "a:a9", "dismiss");
  await settle(cfgWith({ roles: true }));
  eq(pushes.length, 1, "a role dismissed before the push is never pushed");
}
{
  // A partial run (by hand): what it finds is held, other boards are untouched.
  const before = store.listBoards(db).length;
  const rp = run([board("b", [posting("b1", "VP Product, MES", [320000, 400000]), posting("b2", "Head of MES Product", [330000, 410000])])], { partial: true });
  eq(rp.freshCount, 1, "partial run: the new role is stored");
  eq(row("b:b2")?.notify_state, "held", "🔴 partial run: …but held, never pushed");
  eq(store.listBoards(db).length, before, "partial run: boards it didn't visit keep their rows");
  eq(row("a:a1")?.gone_at, null, "partial run: …and their roles are not removed");
  await settle(cfgWith({ roles: true }));
  eq(pushes.length, 1, "partial run: no push");
}
{
  // A company leaves the watchlist: a full run no longer names its board.
  const out = run([board("a", ["a1"].map((id) => posting(id, "Head of Lab Platform", [300000, 360000]))), board("c", [posting("c1", "Director, Digital Manufacturing", [310000, 350000])])]);
  assert(row("b:b1")?.gone_at !== null && row("b:b2")?.gone_at !== null, "a company dropped from the watchlist has its roles removed on the next full run");
  assert(!store.listBoards(db).some((b) => b.company_key === "b"), "…and its board row deleted");
  assert(out.goneCount >= 2, "…counted in the run");
}
{
  // Failed, degraded and fatal runs.
  const failedRun = run([board("a", null), board("c", null, "timed out")]);
  eq(failedRun.status, "failed", "every board failing is a failed run");
  eq(row("a:a1")?.gone_at, null, "🔴 a failed run removes nothing");
  const degraded = run([board("a", [posting("a1", "Head of Lab Platform", [300000, 360000])]), board("c", null)]);
  eq(degraded.status, "degraded", `half the boards failing is degraded (failing_fraction ${config.notify.failing_fraction})`);
  const fatalRun = run([], { fatal: "Error: the hub refused the config request: HTTP 401" });
  eq(fatalRun.status, "failed", "a collector crash is a failed run");
  assert(store.listBoards(db).some((b) => b.company_key === "a"), "…and does not read as 'every company left the watchlist'");

  const before = pushes.length;
  await notify.notifyRunHealth(cfgWith({ health: true }), failedRun, null, push);
  eq(pushes.length, before + 1, "🔴 a failed run pushes a health alert");
  eq(pushes.at(-1)?.title, "Jobs run failed", "…titled as such");
  await notify.notifyRunHealth(cfgWith({ health: true }), degraded, null, push);
  assert(/1 of 2 boards failing/.test(pushes.at(-1)?.title ?? ""), "a mostly-failed run pushes how many boards are failing");
  await notify.notifyRunHealth(cfgWith({ health: true }), fatalRun, "Error: the hub refused the config request: HTTP 401", push);
  assert(/refused the config request/.test(pushes.at(-1)?.body ?? ""), "a crash pushes the collector's own message");
  const n = pushes.length;
  await notify.notifyRunHealth(cfgWith({ health: true }), r1, null, push);
  eq(pushes.length, n, "a healthy run pushes no health alert");
  await notify.notifyRunHealth(cfgWith({ health: false }), failedRun, null, push);
  eq(pushes.length, n, "health alerts off: a failed run pushes nothing");
}
{
  // The quiet collector.
  const n = pushes.length;
  const last = store.lastRun(db)!;
  const at = (hours: number) => new Date(Date.parse(last.received_at) + hours * 3_600_000);
  await notify.checkStale(db, cfgWith({ health: true }), push, at(config.notify.stale_hours - 1));
  eq(pushes.length, n, "inside the window: no quiet-collector alert");
  await notify.checkStale(db, cfgWith({ health: true }), push, at(config.notify.stale_hours + 1));
  eq(pushes.length, n + 1, "🔴 nothing received for stale_hours → one alert");
  await notify.checkStale(db, cfgWith({ health: true }), push, at(config.notify.stale_hours + 3));
  eq(pushes.length, n + 1, "…once a day, not every poll");
  await notify.checkStale(db, cfgWith({ health: true }), push, at(config.notify.stale_hours + 30));
  eq(pushes.length, n + 2, "…and again the next day if it is still quiet");
  await notify.checkStale(db, cfgWith({ health: false }), push, at(config.notify.stale_hours + 80));
  eq(pushes.length, n + 2, "health alerts off: no quiet-collector alert");
}

// ── 7. Scoring feedback, actions, the page model ───────────────────────────
console.log("7. scoring feedback, actions, page model");
{
  store.applyJobAction(db, "a:a4", "dismiss");
  store.applyJobAction(db, "a:a5", "save");
  run([board("a", [posting("a1", "Head of Lab Platform", [300000, 360000]), posting("a10", "Director, Platform Strategy", [250000, 290000])]), board("c", [posting("c1", "Director, Digital Manufacturing", [310000, 350000])])]);
  seenByScorer.length = 0;
  await scorePending(db, config, scorer);
  assert(seenByScorer.at(-1)?.dismissed.some((t) => t === row("a:a4")?.title), "🔴 a dismissed role is handed to the next scoring pass as an example");
  assert(seenByScorer.at(-1)?.kept.some((t) => t === row("a:a5")?.title), "…and a saved one as a kept example");
  const prompt = buildSystemPrompt(config, [{ company: "A", title: "Director, Field Applications" }], [{ company: "B", title: "Head of Lab Platform" }]);
  assert(prompt.includes("Director, Field Applications — A") && /not for me/i.test(prompt), "the prompt names the dismissed role under “not for me”");
  assert(prompt.includes("Head of Lab Platform — B"), "…and the kept role");
  assert(prompt.includes(config.profile.trim().slice(0, 60)), "the prompt carries the profile from config/jobs.yml");

  // Settle a10 (scored above) so the next assertions are only about a11.
  await notify.settleRoleNotifications(db, cfgWith({ roles: false }), push);

  // A scorer that fails leaves roles unscored, retried, and eventually let go.
  run([board("a", [posting("a1", "Head of Lab Platform", [300000, 360000]), posting("a11", "Head of Digital", [300000, 340000])]), board("c", [posting("c1", "Director, Digital Manufacturing", [310000, 350000])])]);
  const broken: Scorer = async () => {
    throw new Error("529 overloaded");
  };
  const out = await scorePending(db, config, broken);
  assert(out.failed === 1 && row("a:a11")?.score === null && row("a:a11")?.score_attempts === 1, "a failed scoring call leaves the role unscored and counts the attempt");
  eq((await notify.settleRoleNotifications(db, cfgWith({ roles: true }), push)).notifiable, 0, "an unscored role still being retried is not settled yet");
  eq(row("a:a11")?.notify_state, null, "…it waits");
  for (let i = 1; i < MAX_ATTEMPTS; i++) await scorePending(db, config, broken);
  eq(row("a:a11")?.score_attempts, MAX_ATTEMPTS, `after ${MAX_ATTEMPTS} failures it stops being retried`);
  eq((await scorePending(db, config, scorer)).scored, 0, "…for good");
  run([board("a", [posting("a1", "Head of Lab Platform", [300000, 360000]), posting("a12", "Head of Data Platform", [300000, 340000])]), board("c", [posting("c1", "Director, Digital Manufacturing", [310000, 350000])])]);
  const realNoKey = await scorePending(db, { ...config }, undefined);
  assert(realNoKey.scored === 0 && /ANTHROPIC_API_KEY/.test(realNoKey.error ?? ""), "the real scorer with no API key scores nothing, throws nothing, and says why");
  eq(row("a:a12")?.score_attempts, 0, "🔴 a missing key spends none of a role's retries (it is the hub's problem, not the role's)");
  assert(/ANTHROPIC_API_KEY/.test(row("a:a12")?.score_error ?? ""), "…and the reason is recorded for the status section");
  eq((await scorePending(db, config, scorer)).scored, 1, "…so the role is scored as soon as a scorer is available");
}
{
  const a = (action: Parameters<typeof store.applyJobAction>[2]) => store.applyJobAction(db, "a:a1", action)!;
  assert(a("save").saved_at !== null, "save sets saved_at");
  const d = a("dismiss");
  assert(d.dismissed_at !== null && d.saved_at === null, "dismiss clears a save");
  const ap = a("applied");
  assert(ap.applied_at !== null && ap.dismissed_at === null, "applied clears a dismissal");
  assert(a("dismiss").applied_at !== null, "dismiss does not erase an application");
  a("undismiss");
  a("unapplied");
  eq(store.applyJobAction(db, "nope:1", "save"), null, "an action on an unknown role is refused");
}
{
  const now = new Date(clock);
  const view = getJobsPageData(db, config, now);
  const a10 = view.jobs.find((j) => j.id === "a:a10");
  eq(a10?.fit, "possible", "page model: fit is worked out on read");
  const stricter = getJobsPageData(db, { ...config, fit: { likely_min: 280000, possible_min: 200000 } }, now).jobs.find((j) => j.id === "a:a10");
  eq(stricter?.fit, "likely", "🔴 changing a threshold re-buckets a stored role with nothing re-collected or re-scored");
  const picky = getJobsPageData(db, { ...config, scoring: { ...config.scoring, min_score: 95 } }, now).jobs.find((j) => j.id === "a:a10");
  eq(picky?.fit, "filtered", "…and so does changing min_score");
  assert(view.jobs.find((j) => j.id === "a:a12")?.isNew === true, "a role that arrived after its board's baseline is flagged new");
  assert(view.jobs.find((j) => j.id === "a:a10")?.isNew === false && view.jobs.find((j) => j.id === "a:a10")?.goneAt !== null, "…and stops being new once its posting is removed (still listed, marked removed)");
  assert(view.jobs.find((j) => j.id === "c:c1")?.isNew === false, "a baseline role is not");
  assert(view.status.lastRun !== null && view.status.platforms.length > 0, "status: last run and the per-platform table are present");
  eq(view.status.platforms.reduce((n, p) => n + p.companies, 0), config.companies.filter((c) => c.enabled).length, "status: the platform table accounts for every company on the watchlist");
  assert(view.status.alerts.roles === config.notify.roles, "status: reports whether role alerts are on");
  assert(Array.isArray(view.status.emptyBoards) && Array.isArray(view.status.failedBoards), "status: lists failing boards and boards that read empty");
  const gone = getJobsPageData(db, config, new Date(clock + 400 * 86_400_000)).jobs;
  assert(!gone.some((j) => j.id === "a:a2"), "a removed posting drops off the page after removed_days");
}
{
  const reject = (mutate: (p: Record<string, unknown>) => void, label: string) => {
    const p = { v: 1, run: { started_at: new Date().toISOString(), finished_at: new Date().toISOString(), host: "h", version: null, fatal: null, partial: false }, boards: [board("a", [posting("z1", "Director, Product")])] } as unknown as Record<string, unknown>;
    mutate(p);
    let ok = false;
    try {
      store.validatePayload(JSON.parse(JSON.stringify(p)));
    } catch (err) {
      ok = err instanceof store.IngestRejection;
    }
    assert(ok, `payload with ${label} is rejected`);
  };
  reject((p) => (p.v = 2), "an unknown version");
  reject((p) => ((p.boards as BoardResult[])[0].key = "Not A Key"), "a malformed board key");
  reject((p) => (p.boards as BoardResult[]).push(board("a", [])), "a board listed twice");
  reject((p) => ((p.boards as BoardResult[])[0].jobs[0].url = "javascript:alert(1)"), "a posting url that isn't http(s)");
  reject((p) => ((p.boards as BoardResult[])[0].jobs.push(posting("z1", "Director, Product"))), "a posting listed twice");
  reject((p) => ((p.run as Record<string, unknown>).started_at = "yesterday"), "a run date that isn't one");
}

{
  // The push sender and the test-push route. web-push's sender is replaced for
  // the length of this block: nothing here can reach a push service.
  const { NextRequest } = await import("next/server");
  const webpush = (await import("web-push")).default;
  const pushLib = await import("../lib/push.ts");
  const testPush = await import("../app/api/jobs/collector/test-push/route.ts");
  const realSend = webpush.sendNotification;
  const fakeSub = { endpoint: "https://web.push.example/abc", keys: { p256dh: "x", auth: "y" } };
  const sentPayloads: string[] = [];
  let failWith: { statusCode: number; body: string } | null = null;
  webpush.sendNotification = (async (_sub: unknown, payload: unknown) => {
    if (failWith) throw Object.assign(new Error("Received unexpected response code"), failWith);
    sentPayloads.push(String(payload));
    return { statusCode: 201, body: "", headers: {} };
  }) as typeof webpush.sendNotification;
  const callTestPush = (headers: Record<string, string> = {}) =>
    testPush.POST(new NextRequest("http://localhost/api/jobs/collector/test-push", { method: "POST", body: "{}", headers }));
  const signedTestPush = () => callTestPush(signRequest(SECRET, "POST", "/api/jobs/collector/test-push", "{}"));
  try {
    eq((await callTestPush()).status, 401, "test-push route: unsigned → 401");
    assert(sentPayloads.length === 0, "…and sends nothing");
    const none = (await (await signedTestPush()).json()) as { sent: boolean; subscribed: boolean };
    assert(none.sent === false && none.subscribed === false, "test-push route: with no device subscribed it reports that, and sends nothing");
    eq(getJobsPageData(db, config, new Date(clock)).status.pushSubscribed, false, "status: says no device is subscribed");

    pushLib.saveSubscription(fakeSub);
    eq(getJobsPageData(db, config, new Date(clock)).status.pushSubscribed, true, "status: sees a subscription once one is saved");
    const ok = (await (await signedTestPush()).json()) as { sent: boolean };
    assert(ok.sent === true && sentPayloads.length === 1 && /"url":"\/jobs"/.test(sentPayloads[0]), "test-push route: signed, with a subscription → one push that opens /jobs");

    failWith = { statusCode: 500, body: "try later" };
    assert((await pushLib.sendPush({ title: "t", body: "b" })) === false && pushLib.getSubscription() !== null, "a passing push-service error fails the send but keeps the subscription");
    // 🔴 What production did on 2026-12-08: Apple refused the stored
    // subscription (made under an older VAPID key) and the hub kept it, so
    // every push failed while the gear menu still said alerts were on.
    failWith = { statusCode: 400, body: '{"reason":"VapidPkHashMismatch"}' };
    const dead = (await (await signedTestPush()).json()) as { sent: boolean; subscribed: boolean; subscribedAfter: boolean };
    assert(dead.sent === false && dead.subscribed === true && dead.subscribedAfter === false, "🔴 a subscription made under another VAPID key is removed when the push service rejects it");
    eq(pushLib.getSubscription(), null, "…so the hub stops claiming a device is subscribed");
    pushLib.saveSubscription(fakeSub);
    failWith = { statusCode: 410, body: "" };
    await pushLib.sendPush({ title: "t", body: "b" });
    eq(pushLib.getSubscription(), null, "an expired subscription (410) is still removed");
  } finally {
    webpush.sendNotification = realSend;
    pushLib.removeSubscription();
  }
}

// ── 8. Landmine pins ───────────────────────────────────────────────────────
console.log("8. landmine pins");
{
  // The collector runs on the Mini with NO node_modules.
  const seen = new Set<string>();
  const bare: string[] = [];
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(/(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
      const spec = m[1] ?? m[2];
      if (spec.startsWith("node:")) continue;
      if (spec.startsWith(".")) {
        walk(path.resolve(path.dirname(file), spec));
        continue;
      }
      // The one allowed bare import: js-yaml, loaded only under --local-config (dev).
      if (spec === "js-yaml" && file.endsWith("scripts/jobs-collect.ts") && /import\(\s*["']js-yaml["']\s*\)/.test(src)) continue;
      bare.push(`${path.relative(repoRoot, file)} → ${spec}`);
    }
  };
  walk(path.join(repoRoot, "scripts", "jobs-collect.ts"));
  assert(bare.length === 0, `🔴 the collector and everything it imports need no node_modules${bare.length ? ` — found ${bare.join(", ")}` : ` (${seen.size} files)`}`);
  assert(seen.has(path.join(repoRoot, "lib/jobs/collectors/workday.ts")), "…and the walk really reached the collectors");

  const runtime = fs.readFileSync(path.join(repoRoot, "lib/jobs/collectors/runtime.ts"), "utf8");
  const chromeArgs = /const args = \[([\s\S]*?)\];/.exec(runtime.slice(runtime.indexOf("export function chromeDumpDom")))?.[1] ?? "";
  assert(/"--mute-audio"/.test(chromeArgs), "🔴 headless Chrome is always launched with --mute-audio");

  const cols = (db.prepare(`PRAGMA table_info(jobs)`).all() as Array<{ name: string }>).map((c) => c.name);
  assert(!cols.includes("fit") && !cols.includes("comp_fit"), "🔴 fit is not a stored column (it is computed from pay_max + score on read)");

  const sw = fs.readFileSync(path.join(repoRoot, "app/sw.ts"), "utf8");
  assert(/client\.navigate\(url\)/.test(sw), "the service worker still navigates to the notification's URL (the push opens /jobs)");
  const run_sh = fs.readFileSync(path.join(repoRoot, "scripts", "jobs-collector-run.sh"), "utf8");
  assert(!/JOBS_INGEST_SECRET=\S/.test(run_sh.replace(/\$\{?JOBS_INGEST_SECRET[^\n]*/g, "")), "the launchd wrapper holds no secret");
  // 🔴 zsh reads "$ref:scripts/…" as $ref with the :s (substitute) modifier, so
  // the first production run decided origin/main had no collector and never
  // updated itself. A variable followed by a colon must be braced.
  for (const [name, src] of [["jobs-collector-run.sh", run_sh], ["jobs-collector-install.sh", fs.readFileSync(path.join(repoRoot, "scripts", "jobs-collector-install.sh"), "utf8")]] as const) {
    const unbraced = src.split("\n").filter((l) => !l.trimStart().startsWith("#") && /\$[A-Za-z_][A-Za-z0-9_]*:[A-Za-z]/.test(l));
    assert(unbraced.length === 0, `${name}: no unbraced "$var:word" (zsh would apply a modifier)${unbraced.length ? ` — ${unbraced[0].trim()}` : ""}`);
  }
  assert(/cat-file -e "\$\{ref\}:scripts\/jobs-collect\.ts"/.test(run_sh), "the wrapper checks the target ref really holds the collector before moving to it");
  const tracked = [fs.readFileSync(path.join(repoRoot, "config/jobs.yml"), "utf8"), fs.readFileSync(path.join(repoRoot, ".env.example"), "utf8")].join("\n");
  assert(!/JOBS_INGEST_SECRET\s*[=:]\s*[0-9a-f]{32,}/i.test(tracked), "no ingest secret is committed");
}

db.close();
fs.rmSync(tmp, { recursive: true, force: true });
if (failures > 0) {
  console.error(`\ncheck:jobs FAILED — ${failures} assertion(s)`);
  process.exit(1);
}
console.log("\ncheck:jobs passed");
