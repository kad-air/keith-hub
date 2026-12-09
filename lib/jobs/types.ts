// Jobs — shared shapes. Pure: imports nothing, so the Mac Mini collector
// (scripts/jobs-collect.ts, plain node, no node_modules) and the hub both use it.
//
// The wire contract is IngestPayload: what the collector POSTs to
// /api/jobs/ingest. The collector fetches, normalises and applies the loose
// title filter; the hub diffs against what it has, scores, stores and notifies.

/** A watchlist row (config/jobs.yml `companies:`). */
export type Company = {
  /** Stable id for the row; job ids are `${key}:${external_id}`. */
  key: string;
  name: string;
  group: string;
  utah: boolean;
  /** Hiring platform as a person names it ("Workday", "Greenhouse", "Own site"). */
  platform: string;
  /** Which collector reads it — see lib/jobs/collectors/index.ts. */
  collector: CollectorKind;
  /** The board a person opens. */
  url: string;
  notes?: string;
  /** Collector-specific settings (slug, tenant, site, link_pattern, …). */
  options: Record<string, unknown>;
  /** `enabled: false` keeps the row in the file but skips it. */
  enabled: boolean;
};

export const COLLECTOR_KINDS = [
  "greenhouse",
  "lever",
  "ashby",
  "smartrecruiters",
  "workable",
  "workday",
  "oracle",
  "eightfold",
  "avature",
  "teamtailor",
  "jobvite",
  "ukg",
  "rippling",
  "wordpress",
  "pinpoint",
  "kula",
  "radancy",
  "successfactors",
  "dassault",
  "page",
] as const;
export type CollectorKind = (typeof COLLECTOR_KINDS)[number];

export type Workplace = "remote" | "hybrid" | "onsite";

/** One posting, as a collector reports it. */
export type JobPosting = {
  external_id: string;
  title: string;
  url: string;
  location: string | null;
  /** true = the posting says remote is possible; false = it says not; null = it doesn't say. */
  remote: boolean | null;
  workplace: Workplace | null;
  /** Posted BASE pay, annual, in whole currency units. */
  pay_min: number | null;
  pay_max: number | null;
  pay_currency: string | null;
  /** The posting's own words for the range, for display. */
  pay_text: string | null;
  /** ISO date or datetime, when the board gives one. */
  posted_at: string | null;
  department: string | null;
  /** Plain-text start of the description, for the scoring pass. */
  excerpt: string | null;
};

export type BoardResult = {
  key: string;
  company: string;
  platform: string;
  collector: CollectorKind;
  ok: boolean;
  error: string | null;
  /** How the list was read this run ("api", "rss", "html", "chrome", …). */
  method: string | null;
  /** Postings the board listed (or the searches returned), before the title filter. */
  total: number | null;
  duration_ms: number;
  requests: number;
  /** Postings that passed the loose title filter. Empty when !ok. */
  jobs: JobPosting[];
};

export type IngestPayload = {
  v: 1;
  run: {
    started_at: string;
    finished_at: string;
    host: string;
    /** git sha of the collector checkout, when known. */
    version: string | null;
    /** Set when the collector itself died; boards may be empty. */
    fatal: string | null;
    /**
     * true when only some companies were collected (`--only`). Boards missing
     * from a partial run are left alone, and a partial run never notifies.
     */
    partial: boolean;
  };
  boards: BoardResult[];
};

/** What the collector needs from the hub's config (GET /api/jobs/collector/config). */
export type CollectorConfig = {
  companies: Company[];
  title_filter: TitleFilterConfig;
  workday: { search_terms: string[]; max_pages_per_term: number; delay_ms: number };
  search_terms: string[];
  excerpt_chars: number;
};

export type TitleFilterConfig = {
  /** A title must match at least one of these (seniority). */
  level: string[];
  /** …and at least one of these (function), unless empty. */
  function: string[];
  /** …and none of these. */
  exclude: string[];
};

export type CompFit = "likely" | "possible" | "below" | "unknown";
/** The page's groups. `filtered` = the scoring pass says it isn't a match. */
export type Fit = CompFit | "filtered" | "unscored";
