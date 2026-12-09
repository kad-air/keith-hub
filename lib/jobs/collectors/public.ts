// Jobs collectors — the five boards with public JSON APIs: Greenhouse, Lever,
// Ashby, SmartRecruiters, Workable. Node built-ins only.
//
// Each lists the whole board (these APIs are built for it), applies the loose
// title filter, and only then fetches per-posting detail where the list
// doesn't already carry the description and pay. Structured pay wins over pay
// parsed from text.
import { excerpt, htmlToText } from "../html.ts";
import { parsePay } from "../pay.ts";
import type { Company, JobPosting } from "../types.ts";
import { applyCached, blankPosting, isoDate, opt, workplaceFromText } from "./runtime.ts";
import type { CollectContext, CollectResult, Collector } from "./runtime.ts";

/** The board slug: an explicit `slug:` option, else the URL's last path segment. */
export function slugFromUrl(company: Company): string {
  const explicit = opt(company, "slug");
  if (explicit) return explicit;
  const u = new URL(company.url);
  const segs = u.pathname.split("/").filter(Boolean);
  const last = segs[segs.length - 1];
  if (!last) throw new Error(`${company.name}: no board slug in ${company.url} — add "slug:"`);
  return decodeURIComponent(last);
}

function applyPayText(job: JobPosting, text: string): void {
  if (job.pay_max != null) return;
  const pay = parsePay(text);
  if (!pay) return;
  job.pay_min = pay.min;
  job.pay_max = pay.max;
  job.pay_currency = pay.currency;
  job.pay_text = pay.text;
}

// ── Greenhouse ──────────────────────────────────────────────────────────────

type GhListJob = {
  id: number;
  title: string;
  absolute_url: string;
  location?: { name?: string };
  first_published?: string;
  updated_at?: string;
};
type GhDetail = GhListJob & {
  content?: string;
  departments?: Array<{ name?: string }>;
  pay_input_ranges?: Array<{ min_cents?: number | null; max_cents?: number | null; currency_type?: string; title?: string }>;
};

export const greenhouse: Collector = async (company, ctx) => {
  const slug = slugFromUrl(company);
  const base = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`;
  const list = await ctx.http.json<{ jobs?: GhListJob[] }>(base);
  if (!Array.isArray(list.jobs)) throw new Error("greenhouse: no jobs array in the response");
  const jobs: JobPosting[] = [];
  for (const j of list.jobs) {
    if (!ctx.passes(j.title)) continue;
    const job = blankPosting(String(j.id), j.title, j.absolute_url);
    job.location = j.location?.name?.trim() || null;
    job.posted_at = isoDate(j.first_published ?? j.updated_at);
    Object.assign(job, workplaceFromText(job.location));
    const cacheKey = `${company.key}:${job.external_id}`;
    const cached = ctx.cache.get(cacheKey);
    if (cached) {
      applyCached(job, cached);
    } else {
      const d = await ctx.http.json<GhDetail>(`${base}/${j.id}?pay_transparency=true`);
      const text = htmlToText(d.content);
      job.excerpt = excerpt(text, ctx.cfg.excerpt_chars);
      job.department = d.departments?.[0]?.name?.trim() || null;
      // Several ranges = regional tiers; the one that tops out highest wins.
      const ranges = (d.pay_input_ranges ?? []).filter((r) => typeof r.max_cents === "number" && r.max_cents > 0);
      ranges.sort((a, b) => (b.max_cents as number) - (a.max_cents as number));
      const top = ranges.find((r) => (r.currency_type ?? "USD") === "USD") ?? ranges[0];
      if (top) {
        job.pay_max = Math.round((top.max_cents as number) / 100);
        job.pay_min = typeof top.min_cents === "number" ? Math.round(top.min_cents / 100) : job.pay_max;
        job.pay_currency = top.currency_type ?? "USD";
        job.pay_text = top.title?.trim() || null;
      } else {
        applyPayText(job, text);
      }
      ctx.cache.set(cacheKey, job);
    }
    jobs.push(job);
  }
  return { method: "api", total: list.jobs.length, jobs };
};

// ── Lever ───────────────────────────────────────────────────────────────────

type LeverJob = {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; allLocations?: string[]; department?: string; team?: string };
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
  salaryDescriptionPlain?: string;
  descriptionPlain?: string;
  additionalPlain?: string;
  lists?: Array<{ text?: string; content?: string }>;
};

export const lever: Collector = async (company, ctx) => {
  const slug = slugFromUrl(company);
  const list = await ctx.http.json<LeverJob[]>(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
  if (!Array.isArray(list)) throw new Error("lever: the response is not a list of postings");
  const jobs: JobPosting[] = [];
  for (const j of list) {
    if (!ctx.passes(j.text)) continue;
    const job = blankPosting(j.id, j.text, j.hostedUrl);
    const locs = j.categories?.allLocations?.length ? j.categories.allLocations : j.categories?.location ? [j.categories.location] : [];
    job.location = locs.join("; ") || null;
    job.department = j.categories?.department || j.categories?.team || null;
    job.posted_at = isoDate(j.createdAt);
    const wt = (j.workplaceType ?? "").toLowerCase();
    if (wt === "remote") Object.assign(job, { remote: true, workplace: "remote" });
    else if (wt === "hybrid") Object.assign(job, { remote: null, workplace: "hybrid" });
    else if (wt === "on-site" || wt === "onsite") Object.assign(job, { remote: false, workplace: "onsite" });
    else Object.assign(job, workplaceFromText(job.location));
    const listText = (j.lists ?? []).map((l) => `${l.text ?? ""}\n${htmlToText(l.content)}`).join("\n");
    const body = [j.descriptionPlain, listText, j.additionalPlain].filter(Boolean).join("\n");
    job.excerpt = excerpt(body.replace(/\n{2,}/g, "\n"), ctx.cfg.excerpt_chars);
    const sr = j.salaryRange;
    if (sr && typeof sr.max === "number" && sr.max > 0) {
      const perYear = /hour/i.test(sr.interval ?? "") ? 2080 : /month/i.test(sr.interval ?? "") ? 12 : 1;
      job.pay_max = Math.round(sr.max * perYear);
      job.pay_min = typeof sr.min === "number" ? Math.round(sr.min * perYear) : job.pay_max;
      job.pay_currency = sr.currency ?? "USD";
      job.pay_text = j.salaryDescriptionPlain?.trim().slice(0, 160) || null;
    } else {
      applyPayText(job, `${j.salaryDescriptionPlain ?? ""}\n${body}`);
    }
    jobs.push(job);
  }
  return { method: "api", total: list.length, jobs };
};

// ── Ashby ───────────────────────────────────────────────────────────────────

type AshbyComponent = { compensationType?: string; interval?: string; currencyCode?: string | null; minValue?: number | null; maxValue?: number | null };
type AshbyJob = {
  id: string;
  title: string;
  jobUrl: string;
  isListed?: boolean;
  isRemote?: boolean | null;
  workplaceType?: string | null;
  location?: string;
  secondaryLocations?: Array<{ location?: string }>;
  department?: string;
  team?: string;
  publishedAt?: string;
  descriptionPlain?: string;
  compensation?: {
    compensationTierSummary?: string | null;
    scrapeableCompensationSalarySummary?: string | null;
    summaryComponents?: AshbyComponent[];
    compensationTiers?: Array<{ components?: AshbyComponent[] }>;
  };
};

export const ashby: Collector = async (company, ctx) => {
  const slug = slugFromUrl(company);
  const data = await ctx.http.json<{ jobs?: AshbyJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
  );
  if (!Array.isArray(data.jobs)) throw new Error("ashby: no jobs array in the response");
  const listed = data.jobs.filter((j) => j.isListed !== false);
  const jobs: JobPosting[] = [];
  for (const j of listed) {
    if (!ctx.passes(j.title)) continue;
    const job = blankPosting(j.id, j.title, j.jobUrl);
    const locs = [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter((s): s is string => !!s);
    job.location = locs.join("; ") || null;
    job.department = j.department || j.team || null;
    job.posted_at = isoDate(j.publishedAt);
    const wt = (j.workplaceType ?? "").toLowerCase();
    job.workplace = wt === "remote" ? "remote" : wt === "hybrid" ? "hybrid" : wt === "onsite" ? "onsite" : null;
    // isRemote is Ashby's own "open to remote" flag and can be true on a
    // hybrid posting (Benchling's are) — keep both facts.
    job.remote = typeof j.isRemote === "boolean" ? j.isRemote : job.workplace === "remote" ? true : null;
    job.excerpt = excerpt(j.descriptionPlain, ctx.cfg.excerpt_chars);
    const components = [
      ...(j.compensation?.summaryComponents ?? []),
      ...(j.compensation?.compensationTiers ?? []).flatMap((t) => t.components ?? []),
    ].filter((c) => c.compensationType === "Salary" && typeof c.maxValue === "number" && (c.maxValue as number) > 0);
    components.sort((a, b) => (b.maxValue as number) - (a.maxValue as number));
    const top = components.find((c) => (c.currencyCode ?? "USD") === "USD") ?? components[0];
    if (top) {
      const perYear = /hour/i.test(top.interval ?? "") ? 2080 : /month/i.test(top.interval ?? "") ? 12 : 1;
      job.pay_max = Math.round((top.maxValue as number) * perYear);
      job.pay_min = typeof top.minValue === "number" ? Math.round(top.minValue * perYear) : job.pay_max;
      job.pay_currency = top.currencyCode ?? "USD";
      job.pay_text = j.compensation?.compensationTierSummary?.trim() || j.compensation?.scrapeableCompensationSalarySummary?.trim() || null;
    } else {
      applyPayText(job, `${j.compensation?.scrapeableCompensationSalarySummary ?? ""}\n${j.descriptionPlain ?? ""}`);
    }
    jobs.push(job);
  }
  return { method: "api", total: listed.length, jobs };
};

// ── SmartRecruiters ─────────────────────────────────────────────────────────

type SrPosting = {
  id: string;
  name: string;
  releasedDate?: string;
  company?: { identifier?: string; name?: string };
  location?: { fullLocation?: string; city?: string; region?: string; country?: string; remote?: boolean; hybrid?: boolean };
  department?: { label?: string };
  function?: { label?: string };
  customField?: Array<{ fieldLabel?: string; valueLabel?: string }>;
};
type SrDetail = SrPosting & {
  postingUrl?: string;
  jobAd?: { sections?: Record<string, { title?: string; text?: string } | undefined> };
};

export const smartrecruiters: Collector = async (company, ctx) => {
  const slug = slugFromUrl(company);
  const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings`;
  const all: SrPosting[] = [];
  let total = Infinity;
  for (let offset = 0; offset < total && offset < 5000; offset += 100) {
    const page = await ctx.http.json<{ totalFound?: number; content?: SrPosting[] }>(`${base}?limit=100&offset=${offset}`);
    if (!Array.isArray(page.content)) throw new Error("smartrecruiters: no content array in the response");
    total = page.totalFound ?? page.content.length;
    all.push(...page.content);
    if (page.content.length === 0) break;
  }
  const jobs: JobPosting[] = [];
  for (const p of all) {
    if (!ctx.passes(p.name)) continue;
    const ident = p.company?.identifier ?? slug;
    const job = blankPosting(p.id, p.name, `https://jobs.smartrecruiters.com/${encodeURIComponent(ident)}/${p.id}`);
    job.location = p.location?.fullLocation?.trim() || [p.location?.city, p.location?.region].filter(Boolean).join(", ") || null;
    job.department = p.department?.label || p.function?.label || null;
    job.posted_at = isoDate(p.releasedDate);
    if (p.location?.remote === true) Object.assign(job, { remote: true, workplace: "remote" });
    else if (p.location?.hybrid === true) Object.assign(job, { remote: null, workplace: "hybrid" });
    else if (p.location?.remote === false) Object.assign(job, { remote: false, workplace: "onsite" });
    const cacheKey = `${company.key}:${job.external_id}`;
    const cached = ctx.cache.get(cacheKey);
    if (cached) {
      applyCached(job, cached);
    } else {
      const d = await ctx.http.json<SrDetail>(`${base}/${p.id}`);
      if (d.postingUrl) job.url = d.postingUrl;
      const s = d.jobAd?.sections ?? {};
      const text = [s.jobDescription?.text, s.qualifications?.text, s.additionalInformation?.text].map((t) => htmlToText(t)).filter(Boolean).join("\n");
      job.excerpt = excerpt(text, ctx.cfg.excerpt_chars);
      applyPayText(job, text);
      ctx.cache.set(cacheKey, job);
    }
    jobs.push(job);
  }
  return { method: "api", total: all.length, jobs };
};

// ── Workable ────────────────────────────────────────────────────────────────

type WorkableJob = {
  title: string;
  shortcode: string;
  url?: string;
  shortlink?: string;
  telecommuting?: boolean;
  department?: string;
  published_on?: string;
  created_at?: string;
  city?: string;
  state?: string;
  country?: string;
  description?: string;
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export const workable: Collector = async (company, ctx) => {
  const slug = slugFromUrl(company);
  const res = await ctx.http.request(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}?details=true`);
  let data: { name?: string; jobs?: WorkableJob[] };
  try {
    data = JSON.parse(res.text);
  } catch {
    throw new Error(`workable: no account "${slug}" (${res.text.slice(0, 40).trim()})`);
  }
  // 🔴 Workable answers 200 for a wrong slug with some OTHER account's (or an
  // empty) board, so the account name has to be checked against the row's.
  const want = squash(opt(company, "account_name") ?? company.name);
  const got = squash(data.name ?? "");
  if (!got || !(got.includes(want) || want.includes(got))) {
    throw new Error(`workable: slug "${slug}" is the account "${data.name ?? "(none)"}", not ${company.name} — fix the slug or set account_name`);
  }
  if (!Array.isArray(data.jobs)) throw new Error("workable: no jobs array in the response");
  const jobs: JobPosting[] = [];
  for (const j of data.jobs) {
    if (!ctx.passes(j.title)) continue;
    const job = blankPosting(j.shortcode, j.title, j.url ?? j.shortlink ?? `https://apply.workable.com/j/${j.shortcode}`);
    job.location = [j.city, j.state, j.country].filter(Boolean).join(", ") || null;
    job.department = j.department || null;
    job.posted_at = isoDate(j.published_on ?? j.created_at);
    if (j.telecommuting === true) Object.assign(job, { remote: true, workplace: "remote" });
    else if (j.telecommuting === false) job.remote = false;
    const text = htmlToText(j.description);
    job.excerpt = excerpt(text, ctx.cfg.excerpt_chars);
    applyPayText(job, text);
    jobs.push(job);
  }
  return { method: "api", total: data.jobs.length, jobs };
};

export type { CollectContext, CollectResult };
