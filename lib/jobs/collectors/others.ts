// Jobs collectors — everything that is neither a big public API nor Workday:
// the smaller ATS products (Teamtailor, Jobvite, UKG, Rippling, Pinpoint,
// Kula, Radancy, SuccessFactors career sites, WordPress job routes, Dassault's
// own search) and the generic page watch. Node built-ins only.
//
// Every endpoint here was found by reading what the board's own page calls,
// and checked from the Mini on 2026-12-08. They are unofficial: when one stops
// working the board fails LOUDLY for that run (the collector records the error
// and carries on) and the fix is either here or switching the row to `page`.
import crypto from "node:crypto";
import { decodeEntities, excerpt, extractLinks, htmlToText, xmlBlocks, xmlText } from "../html.ts";
import { parsePay } from "../pay.ts";
import type { Company, JobPosting } from "../types.ts";
import { applyCached, blankPosting, isoDate, opt, workplaceFromText } from "./runtime.ts";
import type { CollectContext, Collector } from "./runtime.ts";

const shortHash = (s: string) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 16);

function setPay(job: JobPosting, text: string | null | undefined): void {
  if (job.pay_max != null || !text) return;
  const pay = parsePay(text);
  if (pay) Object.assign(job, { pay_min: pay.min, pay_max: pay.max, pay_currency: pay.currency, pay_text: pay.text });
}

function setWorkplace(job: JobPosting, text: string | null | undefined): void {
  if (job.workplace !== null || job.remote !== null) return;
  Object.assign(job, workplaceFromText(text));
}

// ── Reading one posting's own page ──────────────────────────────────────────

type JsonLdPosting = {
  description?: string;
  datePosted?: string;
  jobLocationType?: string;
  baseSalary?: { currency?: string; value?: { minValue?: number | string; maxValue?: number | string; value?: number | string; unitText?: string } };
};

/** The schema.org JobPosting a job page embeds for search engines, if any. */
export function jsonLdPosting(html: string): JsonLdPosting | null {
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim());
      const nodes: unknown[] = Array.isArray(data) ? data : Array.isArray(data?.["@graph"]) ? data["@graph"] : [data];
      for (const n of nodes) {
        const t = (n as Record<string, unknown>)?.["@type"];
        if (t === "JobPosting" || (Array.isArray(t) && t.includes("JobPosting"))) return n as JsonLdPosting;
      }
    } catch {
      // Malformed JSON-LD is common; the page text is the fallback.
    }
  }
  return null;
}

/** The part of a page a reader would call the content: <main>/<article> when present, chrome stripped. */
export function mainText(html: string): string {
  const cut = /<main\b[\s\S]*<\/main>/i.exec(html)?.[0] ?? /<article\b[\s\S]*<\/article>/i.exec(html)?.[0] ?? html;
  return htmlToText(cut.replace(/<(nav|header|footer|form|aside)\b[\s\S]*?<\/\1>/gi, " "));
}

/**
 * Fill a posting's description, pay, date and workplace from its own page:
 * JSON-LD first (structured, the site's own claim), then the page text. Cached
 * per posting; a page that can't be read costs the posting those fields and
 * nothing else.
 */
export async function enrichFromPage(job: JobPosting, company: Company, ctx: CollectContext): Promise<void> {
  const cacheKey = `${company.key}:${job.external_id}`;
  const cached = ctx.cache.get(cacheKey);
  if (cached) {
    applyCached(job, cached);
    return;
  }
  if (/\.pdf($|\?)/i.test(job.url) || !/^https?:/i.test(job.url)) return;
  try {
    const html = await ctx.http.text(job.url, { headers: { accept: "text/html,*/*" }, timeoutMs: 25_000 });
    const ld = jsonLdPosting(html);
    const text = ld?.description ? htmlToText(decodeEntities(ld.description)) : mainText(html);
    job.excerpt = job.excerpt ?? excerpt(text, ctx.cfg.excerpt_chars);
    if (ld?.datePosted && !job.posted_at) job.posted_at = isoDate(ld.datePosted);
    if (ld?.jobLocationType && /telecommute/i.test(ld.jobLocationType)) setWorkplace(job, "remote");
    const v = ld?.baseSalary?.value;
    const max = Number(v?.maxValue ?? v?.value);
    if (job.pay_max == null && Number.isFinite(max) && max > 0) {
      const perYear = /hour/i.test(v?.unitText ?? "") ? 2080 : /month/i.test(v?.unitText ?? "") ? 12 : 1;
      const min = Number(v?.minValue ?? max);
      if (max * perYear >= 30_000) {
        job.pay_max = Math.round(max * perYear);
        job.pay_min = Math.round((Number.isFinite(min) ? min : max) * perYear);
        job.pay_currency = ld?.baseSalary?.currency ?? "USD";
      }
    }
    setPay(job, text);
    setWorkplace(job, `${job.location ?? ""} ${text.slice(0, 400)}`);
    ctx.cache.set(cacheKey, job);
  } catch (err) {
    ctx.log(`  ${company.name}: couldn't read the posting page for "${job.title}" — ${(err as Error).message}`);
  }
}

// ── Teamtailor (RSS) ────────────────────────────────────────────────────────

export const teamtailor: Collector = async (company, ctx) => {
  const base = company.url.replace(/\/+$/, "").replace(/\/jobs$/, "");
  const xml = await ctx.http.text(`${base}/jobs.rss`, { headers: { accept: "application/rss+xml, application/xml, text/xml" } });
  if (!/<rss\b|<channel\b/i.test(xml)) throw new Error("teamtailor: /jobs.rss did not return an RSS feed");
  const items = xmlBlocks(xml, "item");
  const jobs: JobPosting[] = [];
  for (const item of items) {
    const title = xmlText(item, "title");
    const link = xmlText(item, "link");
    if (!title || !link || !ctx.passes(title)) continue;
    const job = blankPosting(xmlText(item, "guid") ?? link, title, link);
    const locs = xmlBlocks(item, "tt:location").map((l) => [xmlText(l, "tt:city"), xmlText(l, "tt:country")].filter(Boolean).join(", ")).filter(Boolean);
    job.location = locs.join("; ") || null;
    job.department = xmlText(item, "tt:department");
    job.posted_at = isoDate(xmlText(item, "pubDate"));
    const remote = (xmlText(item, "remoteStatus") ?? "").toLowerCase();
    if (remote === "fully" || remote === "remote") Object.assign(job, { remote: true, workplace: "remote" });
    else if (remote === "hybrid") job.workplace = "hybrid";
    else if (remote === "none") Object.assign(job, { remote: false, workplace: "onsite" });
    const text = htmlToText(xmlText(item, "description"));
    job.excerpt = excerpt(text, ctx.cfg.excerpt_chars);
    setPay(job, text);
    jobs.push(job);
  }
  return { method: "rss", total: items.length, jobs };
};

// ── Jobvite (XML feed) ──────────────────────────────────────────────────────

export const jobvite: Collector = async (company, ctx) => {
  const code = opt(company, "feed");
  const board = opt(company, "board");
  if (!code) throw new Error(`${company.name}: jobvite needs "feed:" (the c= value of the board's XML feed)`);
  const xml = await ctx.http.text(`https://app.jobvite.com/CompanyJobs/Xml.aspx?c=${encodeURIComponent(code)}`, { timeoutMs: 60_000 });
  if (!/<result\b/i.test(xml)) throw new Error("jobvite: the feed did not return a <result> document");
  const items = xmlBlocks(xml, "job");
  const jobs: JobPosting[] = [];
  for (const item of items) {
    const id = xmlText(item, "id");
    const title = xmlText(item, "title");
    if (!id || !title || !ctx.passes(title)) continue;
    const url = board ? `https://jobs.jobvite.com/${board}/job/${id}` : xmlText(item, "detail-url") ?? company.url;
    const job = blankPosting(id, title, url);
    job.location = xmlText(item, "location");
    job.department = xmlText(item, "category");
    job.posted_at = isoDate(xmlText(item, "date"));
    const text = htmlToText(xmlText(item, "description"));
    job.excerpt = excerpt(text, ctx.cfg.excerpt_chars);
    setPay(job, text);
    setWorkplace(job, job.location);
    jobs.push(job);
  }
  return { method: "xml", total: items.length, jobs };
};

// ── UKG / UltiPro ───────────────────────────────────────────────────────────

type UkgOpportunity = {
  Id: string;
  Title: string;
  PostedDate?: string;
  JobCategoryName?: string;
  BriefDescription?: string;
  Locations?: Array<{ LocalizedName?: string; Address?: { City?: string; State?: { Code?: string } } }>;
};

export const ukg: Collector = async (company, ctx) => {
  // …/{tenant}/JobBoard/{guid}[/…]
  const m = /^(https:\/\/[^/]+\/[^/]+\/JobBoard\/[0-9a-f-]{36})/i.exec(company.url);
  if (!m) throw new Error(`${company.name}: the UKG board URL must include the full board id (…/JobBoard/<36-character id>)`);
  const board = m[1];
  const all: UkgOpportunity[] = [];
  let total = Infinity;
  for (let skip = 0; skip < total && skip < 5000; skip += 500) {
    const page = await ctx.http.json<{ opportunities?: UkgOpportunity[]; totalCount?: number }>(`${board}/JobBoardView/LoadSearchResults`, {
      method: "POST",
      body: { opportunitySearch: { Top: 500, Skip: skip, QueryString: "", OrderBy: [{ Value: "postedDateDesc", PropertyName: "PostedDate", Ascending: false }], Filters: [] } },
    });
    if (!Array.isArray(page.opportunities)) throw new Error("ukg: no opportunities array in the response");
    total = page.totalCount ?? page.opportunities.length;
    all.push(...page.opportunities);
    if (page.opportunities.length === 0) break;
  }
  const jobs: JobPosting[] = [];
  for (const o of all) {
    if (!ctx.passes(o.Title)) continue;
    const job = blankPosting(o.Id, o.Title, `${board}/OpportunityDetail?opportunityId=${o.Id}`);
    job.location =
      (o.Locations ?? [])
        .map((l) => [l.Address?.City, l.Address?.State?.Code].filter(Boolean).join(", ") || l.LocalizedName)
        .filter(Boolean)
        .join("; ") || null;
    job.department = o.JobCategoryName ?? null;
    job.posted_at = isoDate(o.PostedDate);
    job.excerpt = excerpt(htmlToText(o.BriefDescription), ctx.cfg.excerpt_chars);
    setPay(job, job.excerpt);
    setWorkplace(job, job.location);
    jobs.push(job);
  }
  return { method: "api", total: all.length, jobs };
};

// ── Rippling ────────────────────────────────────────────────────────────────

type RipplingRow = { uuid: string; name: string; url: string; workLocation?: { label?: string }; department?: { label?: string } };
type RipplingDetail = {
  createdOn?: string;
  description?: { company?: string; role?: string } | string;
  payRangeDetails?: Array<{ rangeStart?: number; rangeEnd?: number; currency?: string; frequency?: string }>;
};

export const rippling: Collector = async (company, ctx) => {
  const slug = opt(company, "slug") ?? new URL(company.url).pathname.split("/").filter(Boolean).pop();
  if (!slug) throw new Error(`${company.name}: no Rippling board slug in ${company.url}`);
  const api = `https://api.rippling.com/platform/api/ats/v1/board/${encodeURIComponent(slug)}/jobs`;
  const rows = await ctx.http.json<RipplingRow[]>(api);
  if (!Array.isArray(rows)) throw new Error("rippling: the response is not a list");
  // One row per job-and-location: fold them.
  const byId = new Map<string, { row: RipplingRow; locations: string[] }>();
  for (const r of rows) {
    const hit = byId.get(r.uuid) ?? { row: r, locations: [] };
    if (r.workLocation?.label) hit.locations.push(r.workLocation.label);
    byId.set(r.uuid, hit);
  }
  const jobs: JobPosting[] = [];
  for (const { row, locations } of byId.values()) {
    const title = row.name.trim();
    if (!ctx.passes(title)) continue;
    const job = blankPosting(row.uuid, title, row.url);
    job.location = locations.join("; ") || null;
    job.department = row.department?.label ?? null;
    setWorkplace(job, job.location);
    const cacheKey = `${company.key}:${job.external_id}`;
    const cached = ctx.cache.get(cacheKey);
    if (cached) applyCached(job, cached);
    else {
      try {
        const d = await ctx.http.json<RipplingDetail>(`${api}/${row.uuid}`);
        job.posted_at = isoDate(d.createdOn);
        const desc = typeof d.description === "string" ? d.description : `${d.description?.role ?? ""}\n${d.description?.company ?? ""}`;
        const text = htmlToText(desc);
        job.excerpt = excerpt(text, ctx.cfg.excerpt_chars);
        const ranges = (d.payRangeDetails ?? []).filter((r) => typeof r.rangeEnd === "number" && /year|annual/i.test(r.frequency ?? "year"));
        ranges.sort((a, b) => (b.rangeEnd as number) - (a.rangeEnd as number));
        if (ranges[0]) {
          job.pay_max = Math.round(ranges[0].rangeEnd as number);
          job.pay_min = Math.round(ranges[0].rangeStart ?? (ranges[0].rangeEnd as number));
          job.pay_currency = ranges[0].currency ?? "USD";
        } else setPay(job, text);
        ctx.cache.set(cacheKey, job);
      } catch (err) {
        ctx.log(`  ${company.name}: detail failed for "${title}" — ${(err as Error).message}`);
      }
    }
    jobs.push(job);
  }
  return { method: "api", total: byId.size, jobs };
};

// ── WordPress REST (a site's own job post type, or child pages) ─────────────

type WpPost = { id: number; link: string; date?: string; modified?: string; title?: { rendered?: string }; class_list?: string[] | Record<string, string> };

export const wordpress: Collector = async (company, ctx) => {
  // `route:` is the path after /wp-json/, e.g. "wp/v2/job" or "wp/v2/pages?parent=216".
  const route = opt(company, "route");
  if (!route) throw new Error(`${company.name}: wordpress needs "route:" (e.g. wp/v2/job)`);
  const origin = new URL(company.url).origin;
  const sep = route.includes("?") ? "&" : "?";
  const all: WpPost[] = [];
  for (let page = 1; page <= 20; page++) {
    const res = await ctx.http.request(`${origin}/wp-json/${route}${sep}per_page=100&page=${page}&_fields=id,date,modified,link,title,class_list`, { allow: [400] });
    if (res.status === 400) break; // past the last page
    const rows = JSON.parse(res.text) as WpPost[];
    if (!Array.isArray(rows)) throw new Error("wordpress: the response is not a list");
    all.push(...rows);
    if (rows.length < 100) break;
  }
  const dateField = opt(company, "date_field") === "modified" ? "modified" : "date";
  const jobs: JobPosting[] = [];
  for (const p of all) {
    const title = decodeEntities(p.title?.rendered ?? "").trim();
    if (!title || !ctx.passes(title)) continue;
    const job = blankPosting(String(p.id), title, p.link);
    job.posted_at = isoDate(p[dateField]);
    const classes = Array.isArray(p.class_list) ? p.class_list : Object.values(p.class_list ?? {});
    const tag = (prefix: string) =>
      classes.filter((c) => c.startsWith(prefix)).map((c) => c.slice(prefix.length).replace(/-/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()));
    job.location = [...tag("job_city-"), ...tag("job_country-")].join(", ") || null;
    job.department = tag("job_category-")[0] ?? null;
    const style = classes.find((c) => c.startsWith("job_workstyle-"))?.slice("job_workstyle-".length) ?? "";
    if (/remote/.test(style)) Object.assign(job, { remote: true, workplace: "remote" });
    else if (/hybrid|flexible/.test(style)) job.workplace = "hybrid";
    else if (/onsite/.test(style)) Object.assign(job, { remote: false, workplace: "onsite" });
    await enrichFromPage(job, company, ctx);
    jobs.push(job);
  }
  return { method: "api", total: all.length, jobs };
};

// ── Pinpoint ────────────────────────────────────────────────────────────────

type PinpointJob = { id?: string | number; title?: string; url?: string; location?: { name?: string }; department?: { name?: string }; workplace_type?: string };

export const pinpoint: Collector = async (company, ctx) => {
  const origin = new URL(company.url).origin;
  const data = await ctx.http.json<{ data?: PinpointJob[] }>(`${origin}/jobs.json`);
  if (!Array.isArray(data.data)) throw new Error("pinpoint: no data array in /jobs.json");
  const jobs: JobPosting[] = [];
  for (const j of data.data) {
    if (!j.title || !j.url || !ctx.passes(j.title)) continue;
    const job = blankPosting(String(j.id ?? j.url), j.title, j.url);
    job.location = j.location?.name ?? null;
    job.department = j.department?.name ?? null;
    setWorkplace(job, `${j.workplace_type ?? ""} ${job.location ?? ""}`);
    await enrichFromPage(job, company, ctx);
    jobs.push(job);
  }
  return { method: "api", total: data.data.length, jobs };
};

// ── Kula ────────────────────────────────────────────────────────────────────

type KulaJob = {
  id: number | string;
  title: string;
  launch_at?: string;
  ats_job?: {
    workplace?: string;
    offices?: Array<{ location?: string; name?: string }>;
    ats_department?: { name?: string };
    compensation?: { base_salary?: { min_amount?: number; max_amount?: number; currency?: string; interval?: string } };
  };
};

/** The `"jobs":[…]` array out of a Kula careers page's Next.js flight payload. */
export function kulaJobs(html: string): KulaJob[] {
  let flight = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      flight += JSON.parse(m[1]) as string;
    } catch {
      // skip a chunk that isn't a plain JSON string
    }
  }
  const at = flight.indexOf('"jobs":[');
  if (at < 0) return [];
  // Walk to the matching bracket (strings may hold brackets).
  const start = at + '"jobs":'.length;
  let depth = 0;
  let inString = false;
  for (let i = start; i < flight.length; i++) {
    const ch = flight[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "[") depth++;
    else if (ch === "]" && --depth === 0) {
      try {
        return JSON.parse(flight.slice(start, i + 1)) as KulaJob[];
      } catch {
        return [];
      }
    }
  }
  return [];
}

export const kula: Collector = async (company, ctx) => {
  const base = company.url.replace(/\/+$/, "");
  const html = await ctx.http.text(base, { headers: { accept: "text/html" }, timeoutMs: 45_000 });
  const list = kulaJobs(html);
  if (list.length === 0) {
    // The payload shape moved; the server-rendered links still say whether the board has jobs.
    const anchors = new Set([...html.matchAll(/href="\/[^"/]+\/(\d+)-[^"]*"/g)].map((m) => m[1]));
    if (anchors.size > 0) throw new Error(`kula: the page lists ${anchors.size} jobs but its data payload could not be read (the page format changed)`);
  }
  const jobs: JobPosting[] = [];
  for (const j of list) {
    if (!j.title || !ctx.passes(j.title)) continue;
    const job = blankPosting(String(j.id), j.title, `${base}/${j.id}`);
    job.location = (j.ats_job?.offices ?? []).map((o) => o.location || o.name).filter(Boolean).join("; ") || null;
    job.department = j.ats_job?.ats_department?.name ?? null;
    job.posted_at = isoDate(j.launch_at);
    const wp = j.ats_job?.workplace;
    if (wp === "remote") Object.assign(job, { remote: true, workplace: "remote" });
    else if (wp === "hybrid") job.workplace = "hybrid";
    else if (wp === "office") Object.assign(job, { remote: false, workplace: "onsite" });
    const base_salary = j.ats_job?.compensation?.base_salary;
    if (base_salary && typeof base_salary.max_amount === "number" && base_salary.max_amount > 0) {
      const perYear = /hour/i.test(base_salary.interval ?? "") ? 2080 : /month/i.test(base_salary.interval ?? "") ? 12 : 1;
      job.pay_max = Math.round(base_salary.max_amount * perYear);
      job.pay_min = Math.round((base_salary.min_amount ?? base_salary.max_amount) * perYear);
      job.pay_currency = base_salary.currency ?? "USD";
    }
    await enrichFromPage(job, company, ctx);
    jobs.push(job);
  }
  return { method: "html", total: list.length, jobs };
};

// ── Radancy TalentBrew ──────────────────────────────────────────────────────

export const radancy: Collector = async (company, ctx) => {
  const u = new URL(company.url);
  const lang = u.pathname.split("/").filter(Boolean)[0] ?? "en";
  const base = `${u.origin}/${lang}/search-jobs/results`;
  const rowRe =
    /<a href="(\/[a-z-]+\/job\/[^"]+)" data-job-id="(\d+)">\s*<h2>([\s\S]*?)<\/h2>(?:\s*<span class="results-facet job-category">([\s\S]*?)<\/span>)?(?:\s*<span class="results-facet job-location[^"]*">([\s\S]*?)<\/span>)?/g;
  const found = new Map<string, JobPosting>();
  // A big board (L3Harris: ~2,000 postings) is searched by keyword, like Workday.
  for (const term of ctx.cfg.search_terms) {
    for (let page = 1; page <= 10; page++) {
      const q = new URLSearchParams({
        CurrentPage: String(page),
        RecordsPerPage: "100",
        Keywords: term,
        SearchType: "5",
        ResultsType: "0",
        SearchResultsModuleName: "Search Results",
        SearchFiltersModuleName: "Search Filters",
      });
      const res = await ctx.http.json<{ results?: string; hasJobs?: boolean }>(`${base}?${q}`, { headers: { "x-requested-with": "XMLHttpRequest" } });
      if (typeof res.results !== "string") throw new Error("radancy: no results HTML in the response");
      let rows = 0;
      for (const m of res.results.matchAll(rowRe)) {
        rows++;
        const title = htmlToText(m[3]);
        const job = blankPosting(m[2], title, `${u.origin}${decodeEntities(m[1])}`);
        job.department = m[4] ? htmlToText(m[4]) : null;
        job.location = m[5] ? htmlToText(m[5]) : null;
        found.set(m[2], job);
      }
      const pages = Number(/data-total-pages="(\d+)"/.exec(res.results)?.[1] ?? "1");
      if (rows === 0 || page >= pages) break;
    }
  }
  const jobs: JobPosting[] = [];
  for (const job of found.values()) {
    if (!ctx.passes(job.title)) continue;
    setWorkplace(job, job.location);
    await enrichFromPage(job, company, ctx);
    jobs.push(job);
  }
  return { method: "html", total: found.size, jobs };
};

// ── SAP SuccessFactors career site (tile search) ────────────────────────────

export const successfactors: Collector = async (company, ctx) => {
  const u = new URL(company.url);
  const root = `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  // `query:` holds the board's own facet filter, e.g. "optionsFacetsDD_customfield3=Pharma".
  const query = opt(company, "query") ?? "";
  // `keep:` is a regex every tile must contain (past the last page some boards drop the filter).
  const keep = opt(company, "keep") ? new RegExp(opt(company, "keep") as string, "i") : null;
  const found = new Map<string, JobPosting>();
  for (let start = 0; start < 2000; start += 25) {
    const html = await ctx.http.text(
      `${root}/tile-search-results/?q=&sortColumn=referencedate&sortDirection=desc&locale=en_US&startrow=${start}${query ? `&${query}` : ""}`,
      { headers: { accept: "text/html" } },
    );
    const tiles = html.split(/<li class="job-tile /).slice(1);
    for (const tile of tiles) {
      const id = /^job-id-(\d+)/.exec(tile)?.[1];
      const path = /data-url="([^"]+)"/.exec(tile)?.[1];
      const title = /class="jobTitle-link[^"]*"[^>]*>([\s\S]*?)<\/a>/.exec(tile)?.[1];
      if (!id || !path || !title) continue;
      if (keep && !keep.test(htmlToText(tile))) continue;
      const field = (name: string) => {
        const m = new RegExp(`id="job-${id}-desktop-section-${name}-value"[^>]*>([\\s\\S]*?)</div>`).exec(tile);
        return m ? htmlToText(m[1]) || null : null;
      };
      const job = blankPosting(id, htmlToText(title), `${u.origin}${decodeEntities(path)}`);
      job.location = field("multilocation") ?? field("location");
      job.department = field("department");
      job.posted_at = isoDate(field("date"));
      found.set(id, job);
    }
    if (tiles.length < 25) break;
  }
  const jobs: JobPosting[] = [];
  for (const job of found.values()) {
    if (!ctx.passes(job.title)) continue;
    setWorkplace(job, job.location);
    await enrichFromPage(job, company, ctx);
    jobs.push(job);
  }
  return { method: "html", total: found.size, jobs };
};

// ── Dassault Systèmes (3ds.com's own search) ────────────────────────────────

type DsHit = { metas?: Array<{ name: string; value: string }> };

export const dassault: Collector = async (company, ctx) => {
  // `category:` narrows by meta_cat prefix, e.g. "Products/DELMIA".
  const category = opt(company, "category");
  const q = encodeURIComponent('#all card_content_lang:en   (card_content_type="career") ');
  const hits: DsHit[] = [];
  let total = Infinity;
  for (let b = 0; b < total && b < 3000; b += 200) {
    const page = await ctx.http.json<{ nhits?: number; hits?: DsHit[] }>(
      `https://www.3ds.com/apisearch/card_search_api?q=${q}&s=desc(card_content_start_datetime)&b=${b}&hf=200&output_format=json`,
      { timeoutMs: 60_000 },
    );
    if (!Array.isArray(page.hits)) throw new Error("dassault: no hits array in the response");
    total = page.nhits ?? page.hits.length;
    hits.push(...page.hits);
    if (page.hits.length === 0) break;
  }
  const jobs: JobPosting[] = [];
  let counted = 0;
  for (const h of hits) {
    const metas = h.metas ?? [];
    const one = (name: string) => metas.find((m) => m.name === name)?.value ?? null;
    const cats = metas.filter((m) => m.name === "meta_cat").map((m) => m.value);
    if (category && !cats.some((c) => c.toLowerCase().startsWith(category.toLowerCase()))) continue;
    counted++;
    const id = one("card_id");
    const title = one("content_title");
    const url = one("content_cta_1_url");
    if (!id || !title || !url || !ctx.passes(title)) continue;
    const job = blankPosting(id, title, url);
    job.location = one("content_info_2_value");
    job.department = cats.find((c) => c.startsWith("Products/"))?.slice("Products/".length) ?? one("content_type_display_text");
    job.posted_at = isoDate(one("content_start_datetime")?.replace(/\//g, "-").replace(" ", "T"));
    setWorkplace(job, job.location);
    const cacheKey = `${company.key}:${id}`;
    const cached = ctx.cache.get(cacheKey);
    if (cached) applyCached(job, cached);
    else {
      try {
        const d = await ctx.http.json<{ hits?: DsHit[] }>(`https://www.3ds.com/apisearch/GetCareerCardDetailV2/en/${encodeURIComponent(id)}`);
        const dm = d.hits?.[0]?.metas ?? [];
        const text = dm
          .filter((m) => /description|mission|profile|salary|qualif|role|responsib/i.test(m.name))
          .map((m) => htmlToText(m.value))
          .join("\n");
        job.excerpt = excerpt(text, ctx.cfg.excerpt_chars);
        setPay(job, `${dm.find((m) => m.name === "salary_transparency")?.value ?? ""}\n${text}`);
        ctx.cache.set(cacheKey, job);
      } catch (err) {
        ctx.log(`  ${company.name}: detail failed for "${title}" — ${(err as Error).message}`);
      }
    }
    jobs.push(job);
  }
  return { method: "api", total: counted, jobs };
};

// ── Page watch ──────────────────────────────────────────────────────────────

const JOB_HREF = /\/(jobs?|careers?|positions?|openings?|vacanc(?:y|ies)|opportunit(?:y|ies)|requisitions?)\/[^/?#]+|[?&](gh_jid|jobId|job_id|opportunityId)=/i;
const NOT_A_JOB = /^(apply|apply now|learn more|read more|view (all )?(jobs|openings|positions)|careers?|jobs|home|back|see all|details|search|login|sign in|privacy|cookie)/i;

function titleFromSlug(href: string): string {
  const seg = decodeURIComponent(new URL(href).pathname.split("/").filter(Boolean).pop() ?? "");
  return seg.replace(/\.[a-z]{2,4}$/i, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}

/**
 * The fallback for any board with no API: fetch the careers page, pull out the
 * job titles and links, and let the hub's new/removed tracking do the diffing
 * between runs.
 *
 * Options on the watchlist row (all optional):
 *   rows_pattern  regex over the page with named groups `title` and `href`
 *                 (and optionally `location`) — for pages whose job rows aren't
 *                 simple links. Wins over link_pattern.
 *   link_pattern  regex a job link's URL must match.
 *   scope_pattern regex selecting the part of the page that holds the list.
 *   title_from    "slug" to take the title from the link's last path segment
 *                 (for pages whose links all read "Apply").
 *   render        "chrome" to read the page through headless Chrome (JS-only pages).
 *   detail        false to skip reading each posting's own page.
 */
export const page: Collector = async (company, ctx) => {
  const render = opt(company, "render") === "chrome";
  let html = render ? await ctx.renderDom(company.url) : await ctx.http.text(company.url, { headers: { accept: "text/html,*/*" }, timeoutMs: 45_000 });
  if (!html || html.length < 200) throw new Error("page: the careers page came back empty");
  if (/just a moment|cf-challenge|security checkpoint|access denied|captcha/i.test(html.slice(0, 4000)) && html.length < 60_000) {
    throw new Error("page: the site answered with a bot check instead of the careers page");
  }
  const scope = opt(company, "scope_pattern");
  if (scope) {
    const m = new RegExp(scope, "is").exec(html);
    if (!m) throw new Error("page: scope_pattern matched nothing — the page layout changed");
    html = m[0];
  }

  const rows: Array<{ title: string; href: string; location: string | null }> = [];
  const rowsPattern = opt(company, "rows_pattern");
  const linkPattern = opt(company, "link_pattern");
  if (rowsPattern) {
    for (const m of html.matchAll(new RegExp(rowsPattern, "gis"))) {
      const title = htmlToText(m.groups?.title ?? "");
      if (!title) continue;
      let href = company.url;
      try {
        href = new URL(decodeEntities(m.groups?.href ?? ""), company.url).toString();
      } catch {
        // a row with no usable link still counts as a job on the page
      }
      rows.push({ title, href, location: m.groups?.location ? htmlToText(m.groups.location) : null });
    }
  } else {
    const re = linkPattern ? new RegExp(linkPattern, "i") : JOB_HREF;
    const self = company.url.replace(/[#?].*$/, "").replace(/\/+$/, "");
    for (const l of extractLinks(html, company.url)) {
      const bare = l.href.replace(/[#?].*$/, "").replace(/\/+$/, "");
      if (!re.test(l.href) || (bare === self && !/[?&]/.test(l.href))) continue;
      const title = opt(company, "title_from") === "slug" || !l.text || NOT_A_JOB.test(l.text) ? titleFromSlug(l.href) : l.text;
      if (!title || title.length < 4 || title.length > 160 || NOT_A_JOB.test(title)) continue;
      rows.push({ title, href: l.href, location: null });
    }
  }
  if (rows.length === 0 && (rowsPattern || linkPattern)) {
    // A configured pattern finding nothing is either an empty board or a
    // changed page; say which the page text suggests rather than guess silently.
    if (!/no (open|current) (positions|roles|openings|jobs)|not hiring|no vacancies/i.test(htmlToText(html))) {
      ctx.log(`  ${company.name}: the pattern matched no job rows (empty board, or the page changed)`);
    }
  }

  const seen = new Set<string>();
  const jobs: JobPosting[] = [];
  let total = 0;
  for (const r of rows) {
    const id = shortHash(`${r.href.replace(/#.*$/, "")}|${r.title.toLowerCase()}`);
    if (seen.has(id)) continue;
    seen.add(id);
    total++;
    if (!ctx.passes(r.title)) continue;
    const job = blankPosting(id, r.title, r.href);
    job.location = r.location;
    setWorkplace(job, r.location);
    if (opt(company, "detail") !== "false" && r.href.replace(/[#?].*$/, "") !== company.url.replace(/[#?].*$/, "")) await enrichFromPage(job, company, ctx);
    jobs.push(job);
  }
  return { method: render ? "chrome" : "html", total, jobs };
};
