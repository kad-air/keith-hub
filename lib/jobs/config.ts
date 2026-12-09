// Jobs — config/jobs.yml, validated. Pure: takes the already-parsed YAML value
// (the hub parses with js-yaml in configFile.ts; nothing here imports it), so
// check:jobs and the collector can both use it under plain node.
//
// The file is the watchlist AND every tuning knob. It is read fresh by the hub
// (cached by mtime) and handed to the collector over
// GET /api/jobs/collector/config — the Mini never reads the YAML itself, so
// there is exactly one live copy: the one deployed with the hub.
import { COLLECTOR_KINDS } from "./types.ts";
import type { CollectorConfig, CollectorKind, Company, TitleFilterConfig } from "./types.ts";
import { compileTitleFilter } from "./titleFilter.ts";
import type { FitThresholds } from "./fit.ts";

export type NotifyFit = "likely" | "possible" | "unknown";

export type JobsConfig = {
  profile: string;
  fit: FitThresholds;
  scoring: {
    model: string;
    /** A role scoring below this is "Not a match". */
    min_score: number;
    /** How many dismissed / kept roles go into the prompt as examples. */
    examples: number;
    batch_size: number;
  };
  notify: {
    /** Push when new matching roles appear. Off until the filter is tuned. */
    roles: boolean;
    fits: NotifyFit[];
    /** Push when a run fails, most boards fail, or the collector goes quiet. */
    health: boolean;
    stale_hours: number;
    failing_fraction: number;
  };
  title_filter: TitleFilterConfig;
  collect: {
    search_terms: string[];
    excerpt_chars: number;
    workday: { max_pages_per_term: number; delay_ms: number };
  };
  /** Days a removed posting stays listed under "Recently removed". */
  removed_days: number;
  companies: Company[];
};

export class JobsConfigError extends Error {}

function fail(msg: string): never {
  throw new JobsConfigError(`config/jobs.yml: ${msg}`);
}
function obj(v: unknown, where: string): Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(`${where} must be a mapping`);
  return v as Record<string, unknown>;
}
function str(v: unknown, where: string): string {
  if (typeof v !== "string" || !v.trim()) fail(`${where} must be a non-empty string`);
  return (v as string).trim();
}
function num(v: unknown, where: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) fail(`${where} must be a number from ${min} to ${max}`);
  return v as number;
}
function bool(v: unknown, where: string): boolean {
  if (typeof v !== "boolean") fail(`${where} must be true or false`);
  return v as boolean;
}
function strList(v: unknown, where: string): string[] {
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || !x.trim())) fail(`${where} must be a list of strings`);
  return (v as string[]).map((s) => s.trim());
}

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const COMPANY_FIELDS = new Set(["key", "name", "group", "utah", "platform", "collector", "url", "notes", "enabled"]);

function parseCompany(raw: unknown, i: number): Company {
  const where = `companies[${i}]`;
  const c = obj(raw, where);
  const name = str(c.name, `${where}.name`);
  const label = `${where} (${name})`;
  const collector = str(c.collector, `${label}.collector`) as CollectorKind;
  if (!COLLECTOR_KINDS.includes(collector)) {
    fail(`${label}.collector "${collector}" is not one of: ${COLLECTOR_KINDS.join(", ")}`);
  }
  const url = str(c.url, `${label}.url`);
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("not http");
  } catch {
    fail(`${label}.url is not a URL: ${url}`);
  }
  const key = c.key === undefined ? slugify(name) : str(c.key, `${label}.key`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(key)) fail(`${label}.key "${key}" must be lowercase letters, digits and dashes`);
  const options: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) if (!COMPANY_FIELDS.has(k)) options[k] = v;
  return {
    key,
    name,
    group: c.group === undefined ? "Other" : str(c.group, `${label}.group`),
    utah: c.utah === undefined ? false : bool(c.utah, `${label}.utah`),
    platform: c.platform === undefined ? collector : str(c.platform, `${label}.platform`),
    collector,
    url,
    notes: c.notes === undefined || c.notes === null ? undefined : str(c.notes, `${label}.notes`),
    options,
    enabled: c.enabled === undefined ? true : bool(c.enabled, `${label}.enabled`),
  };
}

export function parseJobsConfig(raw: unknown): JobsConfig {
  const root = obj(raw, "the document");
  const fitRaw = obj(root.fit, "fit");
  const fit: FitThresholds = {
    likely_min: num(fitRaw.likely_min, "fit.likely_min", 0, 10_000_000),
    possible_min: num(fitRaw.possible_min, "fit.possible_min", 0, 10_000_000),
  };
  if (fit.possible_min > fit.likely_min) fail("fit.possible_min must not be above fit.likely_min");

  const sc = obj(root.scoring, "scoring");
  const no = obj(root.notify, "notify");
  const fits = strList(no.fits, "notify.fits");
  for (const f of fits) if (!["likely", "possible", "unknown"].includes(f)) fail(`notify.fits: "${f}" must be likely, possible or unknown`);

  const tf = obj(root.title_filter, "title_filter");
  const title_filter: TitleFilterConfig = {
    level: strList(tf.level, "title_filter.level"),
    function: strList(tf.function ?? [], "title_filter.function"),
    exclude: strList(tf.exclude ?? [], "title_filter.exclude"),
  };
  if (title_filter.level.length === 0) fail("title_filter.level needs at least one pattern");
  try {
    compileTitleFilter(title_filter);
  } catch (err) {
    fail((err as Error).message);
  }

  const co = obj(root.collect, "collect");
  const wd = obj(co.workday, "collect.workday");

  if (!Array.isArray(root.companies) || root.companies.length === 0) fail("companies must be a non-empty list");
  const companies = (root.companies as unknown[]).map(parseCompany);
  const seen = new Map<string, string>();
  for (const c of companies) {
    const prev = seen.get(c.key);
    if (prev) fail(`two companies share the key "${c.key}" (${prev} and ${c.name}) — give one a "key:"`);
    seen.set(c.key, c.name);
  }

  return {
    profile: str(root.profile, "profile"),
    fit,
    scoring: {
      model: str(sc.model, "scoring.model"),
      min_score: num(sc.min_score, "scoring.min_score", 0, 100),
      examples: num(sc.examples ?? 12, "scoring.examples", 0, 50),
      batch_size: num(sc.batch_size ?? 8, "scoring.batch_size", 1, 25),
    },
    notify: {
      roles: bool(no.roles, "notify.roles"),
      fits: fits as NotifyFit[],
      health: bool(no.health, "notify.health"),
      stale_hours: num(no.stale_hours ?? 36, "notify.stale_hours", 1, 24 * 30),
      failing_fraction: num(no.failing_fraction ?? 0.5, "notify.failing_fraction", 0.05, 1),
    },
    title_filter,
    collect: {
      search_terms: strList(co.search_terms, "collect.search_terms"),
      excerpt_chars: num(co.excerpt_chars ?? 1500, "collect.excerpt_chars", 200, 6000),
      workday: {
        max_pages_per_term: num(wd.max_pages_per_term ?? 25, "collect.workday.max_pages_per_term", 1, 100),
        delay_ms: num(wd.delay_ms ?? 1500, "collect.workday.delay_ms", 250, 60_000),
      },
    },
    removed_days: num(root.removed_days ?? 30, "removed_days", 1, 365),
    companies,
  };
}

/** The slice of the config the collector is sent. */
export function collectorConfigOf(cfg: JobsConfig): CollectorConfig {
  return {
    companies: cfg.companies.filter((c) => c.enabled),
    title_filter: cfg.title_filter,
    workday: {
      search_terms: cfg.collect.search_terms,
      max_pages_per_term: cfg.collect.workday.max_pages_per_term,
      delay_ms: cfg.collect.workday.delay_ms,
    },
    search_terms: cfg.collect.search_terms,
    excerpt_chars: cfg.collect.excerpt_chars,
  };
}
