// Jobs collectors — the shared runtime: a polite HTTP client, the collector
// interface, and the detail cache. Node built-ins only (the collector runs on
// the Mini with no node_modules).
//
// 🔴 Politeness lives HERE, not in each collector: every request to a host
// waits out that host's minimum gap, requests to one host are serial, and a
// 429 or 5xx backs off (Retry-After honoured) before a bounded retry. Workday
// in particular rate-limits; its gap comes from config (collect.workday.delay_ms)
// and ALL Workday tenants share one queue (they are one service behind many
// hostnames), so the whole Workday pass is serial.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PAY_PARSER_VERSION } from "../pay.ts";
import type { CollectorConfig, Company, JobPosting } from "../types.ts";

export class HttpError extends Error {
  status: number;
  url: string;
  constructor(status: number, url: string, detail?: string) {
    super(`HTTP ${status} from ${new URL(url).host}${detail ? ` — ${detail}` : ""}`);
    this.status = status;
    this.url = url;
  }
}

export type HttpResponse = { status: number; text: string; headers: Headers; url: string };
export type HttpOptions = {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  /** A JSON-serialisable body, or a ready string. */
  body?: unknown;
  timeoutMs?: number;
  /** Statuses returned to the caller instead of thrown (e.g. [404]). */
  allow?: number[];
  /** Called once per attempt actually sent (true on a retry). */
  onAttempt?: (retry: boolean) => void;
};

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type HttpStats = { requests: number; retries: number };

export class Http {
  private fetchImpl: FetchLike;
  private defaultGapMs: number;
  private gaps = new Map<string, number>();
  private queues = new Map<string, Promise<unknown>>();
  private lastAt = new Map<string, number>();
  private maxAttempts: number;
  private sleepImpl: (ms: number) => Promise<void>;
  stats: HttpStats = { requests: 0, retries: 0 };

  constructor(opts: { fetchImpl?: FetchLike; defaultGapMs?: number; maxAttempts?: number; sleepImpl?: (ms: number) => Promise<void> } = {}) {
    this.fetchImpl = opts.fetchImpl ?? ((url, init) => fetch(url, init));
    this.defaultGapMs = opts.defaultGapMs ?? 350;
    this.maxAttempts = opts.maxAttempts ?? 4;
    this.sleepImpl = opts.sleepImpl ?? sleep;
  }

  /** The politeness queue a URL belongs to. All Workday tenants share one. */
  private queueKey(url: string): string {
    const host = new URL(url).host;
    return /\.myworkdayjobs\.com$/.test(host) ? "workday" : host;
  }

  /** Minimum milliseconds between requests on a queue ("workday" or a host). */
  setGap(queue: string, ms: number): void {
    this.gaps.set(queue, ms);
  }

  async request(url: string, opts: HttpOptions = {}): Promise<HttpResponse> {
    const key = this.queueKey(url);
    const prev = this.queues.get(key) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(() => this.attempt(url, key, opts));
    this.queues.set(key, run);
    return run;
  }

  private async attempt(url: string, key: string, opts: HttpOptions): Promise<HttpResponse> {
    const gap = this.gaps.get(key) ?? this.defaultGapMs;
    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      const since = Date.now() - (this.lastAt.get(key) ?? 0);
      if (since < gap) await this.sleepImpl(gap - since);
      this.lastAt.set(key, Date.now());
      this.stats.requests++;
      if (attempt > 1) this.stats.retries++;
      opts.onAttempt?.(attempt > 1);

      const headers: Record<string, string> = { "user-agent": UA, accept: "application/json, text/html;q=0.9, */*;q=0.8", ...opts.headers };
      let body: string | undefined;
      if (opts.body !== undefined) {
        body = typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body);
        if (!Object.keys(headers).some((h) => h.toLowerCase() === "content-type")) headers["content-type"] = "application/json";
      }
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 30_000);
      try {
        const res = await this.fetchImpl(url, { method: opts.method ?? (body ? "POST" : "GET"), headers, body, signal: ctl.signal, redirect: "follow" });
        const text = await res.text();
        if (res.ok || opts.allow?.includes(res.status)) {
          return { status: res.status, text, headers: res.headers, url: res.url || url };
        }
        const retryable = res.status === 429 || res.status === 408 || res.status >= 500;
        lastErr = new HttpError(res.status, url, text.slice(0, 120).replace(/\s+/g, " "));
        if (!retryable || attempt === this.maxAttempts) throw lastErr;
        const retryAfter = Number(res.headers.get("retry-after"));
        const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 120_000) : Math.min(2 ** attempt * 2500, 60_000);
        await this.sleepImpl(wait);
      } catch (err) {
        if (err instanceof HttpError) throw err;
        lastErr = err;
        if (attempt === this.maxAttempts) break;
        await this.sleepImpl(Math.min(2 ** attempt * 1000, 20_000));
      } finally {
        clearTimeout(timer);
      }
    }
    const e = lastErr as Error | null;
    const why = e?.name === "AbortError" ? "timed out" : (e?.cause as Error | undefined)?.message ?? e?.message ?? "request failed";
    throw new Error(`${new URL(url).host}: ${why}`);
  }

  /**
   * The same client (same queues, same gaps) with its own request counter, so
   * each board can report how many requests it made while others run beside it.
   */
  scoped(): Http {
    const child = Object.create(this) as Http;
    child.stats = { requests: 0, retries: 0 };
    const parent = this;
    child.request = async (url: string, opts: HttpOptions = {}) => {
      return parent.request(url, {
        ...opts,
        onAttempt: (retry: boolean) => {
          child.stats.requests++;
          if (retry) child.stats.retries++;
          opts.onAttempt?.(retry);
        },
      });
    };
    return child;
  }

  async json<T = unknown>(url: string, opts: HttpOptions = {}): Promise<T> {
    const res = await this.request(url, opts);
    try {
      return JSON.parse(res.text) as T;
    } catch {
      throw new Error(`${new URL(url).host}: expected JSON, got ${res.text.slice(0, 80).replace(/\s+/g, " ")}`);
    }
  }

  async text(url: string, opts: HttpOptions = {}): Promise<string> {
    return (await this.request(url, opts)).text;
  }
}

/**
 * The rendered DOM of a JS-only careers page, via the installed Chrome in
 * headless mode. No dependency, and 🔴 always `--mute-audio`.
 */
export function chromeDumpDom(url: string, budgetMs = 15_000): Promise<string> {
  const candidates = [
    process.env.JOBS_CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ].filter((p): p is string => !!p);
  const bin = candidates.find((p) => fs.existsSync(p));
  if (!bin) return Promise.reject(new Error("no Chrome found for a rendered page (set JOBS_CHROME)"));
  const args = [
    "--headless=new",
    "--mute-audio",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    `--user-agent=${UA}`,
    `--virtual-time-budget=${budgetMs}`,
    "--dump-dom",
    url,
  ];
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: budgetMs + 45_000, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
      if (err && !stdout) reject(new Error(`chrome: ${err.message.split("\n")[0]}`));
      else resolve(stdout);
    });
  });
}

/** What a collector keeps about one posting between runs, so details aren't refetched daily. */
export type CachedDetail = Pick<
  JobPosting,
  "pay_min" | "pay_max" | "pay_currency" | "pay_text" | "excerpt" | "remote" | "workplace" | "posted_at" | "location" | "department"
> & { at: number; /** Kept where the list only gives a lossy title (Eightfold's sitemap slugs). */ title?: string };

const DETAIL_TTL_MS = 14 * 24 * 3600 * 1000;

export class DetailCache {
  private file: string | null;
  private map = new Map<string, CachedDetail>();
  private used = new Set<string>();
  constructor(file: string | null) {
    this.file = file;
    if (file && fs.existsSync(file)) {
      try {
        const raw = JSON.parse(fs.readFileSync(file, "utf8")) as { v?: number; entries?: Record<string, CachedDetail> };
        // A cache written under other pay-parsing rules is dropped whole: its
        // answers may be the old rules' mistakes.
        if (raw.v === PAY_PARSER_VERSION && raw.entries) {
          for (const [k, v] of Object.entries(raw.entries)) this.map.set(k, v);
        }
      } catch {
        // A corrupt cache is just an empty cache.
      }
    }
  }
  get(key: string): CachedDetail | null {
    const hit = this.map.get(key);
    if (!hit || Date.now() - hit.at > DETAIL_TTL_MS) return null;
    this.used.add(key);
    return hit;
  }
  set(key: string, detail: Omit<CachedDetail, "at">): void {
    this.map.set(key, { ...detail, at: Date.now() });
    this.used.add(key);
  }
  /** Write back, dropping entries no run has touched for a TTL. */
  save(): void {
    if (!this.file) return;
    const out: Record<string, CachedDetail> = {};
    for (const [k, v] of this.map) {
      if (this.used.has(k) || Date.now() - v.at <= DETAIL_TTL_MS) out[k] = v;
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ v: PAY_PARSER_VERSION, entries: out }));
    fs.renameSync(tmp, this.file);
  }
}

export type CollectContext = {
  http: Http;
  /** The loose title filter. */
  passes: (title: string) => boolean;
  /** The seniority half of it alone — search-based collectors page for as long as results still name a senior level. */
  senior: (title: string) => boolean;
  cfg: CollectorConfig;
  cache: DetailCache;
  log: (msg: string) => void;
  /** Rendered DOM for JS-only pages; injectable so check:jobs never launches Chrome. */
  renderDom: (url: string) => Promise<string>;
};

export type CollectResult = {
  method: string;
  /** Postings seen before the title filter (null when the board can't say). */
  total: number | null;
  jobs: JobPosting[];
};

export type Collector = (company: Company, ctx: CollectContext) => Promise<CollectResult>;

/** Copy what a past run learned from a posting's detail page onto this run's row. */
export function applyCached(job: JobPosting, cached: CachedDetail): void {
  job.excerpt = cached.excerpt;
  job.pay_min = cached.pay_min;
  job.pay_max = cached.pay_max;
  job.pay_currency = cached.pay_currency;
  job.pay_text = cached.pay_text;
  if (job.department === null) job.department = cached.department;
  if (job.location === null) job.location = cached.location;
  if (job.posted_at === null) job.posted_at = cached.posted_at;
  if (job.remote === null && job.workplace === null) {
    job.remote = cached.remote;
    job.workplace = cached.workplace;
  }
}

/** A posting with every optional field empty. */
export function blankPosting(external_id: string, title: string, url: string): JobPosting {
  return {
    external_id,
    title: title.replace(/\s+/g, " ").trim(),
    url,
    location: null,
    remote: null,
    workplace: null,
    pay_min: null,
    pay_max: null,
    pay_currency: null,
    pay_text: null,
    posted_at: null,
    department: null,
    excerpt: null,
  };
}

/** A string option from a watchlist row, or undefined. */
export function opt(company: Company, name: string): string | undefined {
  const v = company.options[name];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string" && typeof v !== "number") throw new Error(`${company.name}: option "${name}" must be a string`);
  return String(v);
}

/** Remote / hybrid / onsite, read out of free text ("Remote - USA", "On-site"). */
export function workplaceFromText(text: string | null | undefined): { remote: boolean | null; workplace: JobPosting["workplace"] } {
  if (!text) return { remote: null, workplace: null };
  if (/\bhybrid\b/i.test(text)) return { remote: null, workplace: "hybrid" };
  if (/\b(remote|work from home|wfh|telecommut|virtual)\b/i.test(text) && !/\bnot remote\b|\bno remote\b/i.test(text)) {
    return { remote: true, workplace: "remote" };
  }
  if (/\bon-?site\b|\bin-?office\b/i.test(text)) return { remote: false, workplace: "onsite" };
  return { remote: null, workplace: null };
}

/** ISO date from anything Date can read; null otherwise. */
export function isoDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const d = typeof v === "number" ? new Date(v) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
