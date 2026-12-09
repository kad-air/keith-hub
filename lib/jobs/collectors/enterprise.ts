// Jobs collectors — the three big-company platforms that aren't Workday:
// Oracle Cloud HCM, Eightfold and Avature. Node built-ins only.
//
// All three are unofficial (the careers site's own XHR endpoints), verified
// from the Mini on 2026-12-08. What the watchlist Sheet claimed vs. what works:
//   Oracle    the claimed URL returns 200 with NO jobs unless it also carries
//             `expand=requisitionList.secondaryLocations`; `limit` is silently
//             capped at 200.
//   Eightfold `/api/apply/v2/jobs` is switched off (403 "Not authorized for
//             PCSX"). `/api/pcsx/search` works but is 10 per page and its
//             keyword search is full-text (Northrop: "director" matches 3,348
//             of 3,497), so the list comes from the board's sitemap instead.
//   Siemens   left Eightfold for Avature: HTML only, six results a page.
import { excerpt, htmlToText } from "../html.ts";
import { parsePay } from "../pay.ts";
import type { Company, JobPosting } from "../types.ts";
import { applyCached, blankPosting, isoDate, opt, workplaceFromText } from "./runtime.ts";
import type { CollectContext, Collector } from "./runtime.ts";

function setPay(job: JobPosting, text: string | null | undefined): void {
  if (job.pay_max != null || !text) return;
  const pay = parsePay(text);
  if (pay) Object.assign(job, { pay_min: pay.min, pay_max: pay.max, pay_currency: pay.currency, pay_text: pay.text });
}

// ── Oracle Cloud HCM (Candidate Experience) ─────────────────────────────────

type OracleReq = {
  Id: string;
  Title: string;
  PostedDate?: string;
  PrimaryLocation?: string;
  WorkplaceTypeCode?: string | null;
  ShortDescriptionStr?: string | null;
  secondaryLocations?: Array<{ Name?: string }>;
};
type OracleDetail = {
  ExternalDescriptionStr?: string;
  ExternalResponsibilitiesStr?: string;
  ExternalQualificationsStr?: string;
  Category?: string;
  JobFunction?: string;
  WorkplaceTypeCode?: string | null;
  requisitionFlexFields?: Array<{ Prompt?: string; Value?: string | number | null }>;
};

/** `https://{host}/hcmUI/CandidateExperience/en/sites/{site}` → host + site number. */
export function oracleSite(company: Company): { origin: string; site: string } {
  const u = new URL(company.url);
  const site = opt(company, "site") ?? /\/sites\/([^/?#]+)/.exec(u.pathname)?.[1];
  if (!site) throw new Error(`${company.name}: no Oracle site in ${company.url} — it is the part after /sites/ (e.g. CX_1), or add "site:"`);
  return { origin: u.origin, site };
}

function oracleWorkplace(code: string | null | undefined): Pick<JobPosting, "remote" | "workplace"> {
  if (code === "ORA_REMOTE") return { remote: true, workplace: "remote" };
  if (code === "ORA_HYBRID") return { remote: null, workplace: "hybrid" };
  if (code === "ORA_ON_SITE") return { remote: false, workplace: "onsite" };
  return { remote: null, workplace: null };
}

export const oracle: Collector = async (company, ctx) => {
  const { origin, site } = oracleSite(company);
  const api = `${origin}/hcmRestApi/resources/latest`;
  const all: OracleReq[] = [];
  let total = Infinity;
  for (let offset = 0; offset < total && offset < 20_000; offset += 200) {
    const res = await ctx.http.json<{ items?: Array<{ TotalJobsCount?: number; requisitionList?: OracleReq[] }> }>(
      `${api}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${encodeURIComponent(site)},limit=200,offset=${offset},sortBy=POSTING_DATES_DESC`,
      { timeoutMs: 60_000 },
    );
    const item = res.items?.[0];
    if (!item || !Array.isArray(item.requisitionList)) throw new Error("oracle: no requisitionList in the response (wrong site number?)");
    total = item.TotalJobsCount ?? item.requisitionList.length;
    all.push(...item.requisitionList);
    if (item.requisitionList.length === 0) break;
  }
  const jobs: JobPosting[] = [];
  const seen = new Set<string>();
  for (const r of all) {
    if (seen.has(r.Id) || !ctx.passes(r.Title)) continue;
    seen.add(r.Id);
    const job = blankPosting(String(r.Id), r.Title, `${origin}/hcmUI/CandidateExperience/en/sites/${site}/job/${r.Id}`);
    job.location = [r.PrimaryLocation, ...(r.secondaryLocations ?? []).map((s) => s.Name)].filter(Boolean).join("; ") || null;
    job.posted_at = isoDate(r.PostedDate);
    Object.assign(job, oracleWorkplace(r.WorkplaceTypeCode));
    if (job.workplace === null) Object.assign(job, workplaceFromText(job.location));
    const cacheKey = `${company.key}:${job.external_id}`;
    const cached = ctx.cache.get(cacheKey);
    if (cached) applyCached(job, cached);
    else {
      try {
        const d = await ctx.http.json<{ items?: OracleDetail[] }>(
          `${api}/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${encodeURIComponent(r.Id)}%22,siteNumber=${encodeURIComponent(site)}`,
        );
        const info = d.items?.[0] ?? {};
        const text = [info.ExternalDescriptionStr, info.ExternalResponsibilitiesStr, info.ExternalQualificationsStr].map((s) => htmlToText(s)).filter(Boolean).join("\n");
        job.excerpt = excerpt(text || r.ShortDescriptionStr, ctx.cfg.excerpt_chars);
        job.department = info.Category || info.JobFunction || null;
        // The posting's own words are the posted range. Flex fields are the
        // tenant's internal salary structure and can disagree with it (Quest's
        // do), so they are only the fallback — and only when they hold a maximum.
        setPay(job, text);
        if (job.pay_max == null) {
          const flex = (label: RegExp) => {
            const f = (info.requisitionFlexFields ?? []).find((x) => /salary|pay/i.test(x.Prompt ?? "") && label.test(x.Prompt ?? ""));
            const n = Number(String(f?.Value ?? "").replace(/,/g, ""));
            return Number.isFinite(n) && n > 0 ? n : null;
          };
          const max = flex(/max/i);
          const min = flex(/min/i);
          if (max !== null && max >= 30_000) Object.assign(job, { pay_max: Math.round(max), pay_min: Math.round(min ?? max), pay_currency: "USD" });
        }
        ctx.cache.set(cacheKey, job);
      } catch (err) {
        ctx.log(`  ${company.name}: detail failed for "${r.Title}" — ${(err as Error).message}`);
      }
    }
    jobs.push(job);
  }
  return { method: "api", total: all.length, jobs };
};

// ── Eightfold ───────────────────────────────────────────────────────────────

type EfPosition = {
  id: number | string;
  name: string;
  locations?: string[];
  postedTs?: number;
  department?: string;
  workLocationOption?: string | null;
  jobDescription?: string;
  publicUrl?: string;
};

const titleCase = (slug: string) => slug.replace(/-+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const eightfold: Collector = async (company, ctx) => {
  const u = new URL(company.url);
  const domain = opt(company, "domain") ?? u.searchParams.get("domain");
  if (!domain) throw new Error(`${company.name}: eightfold needs "domain:" (e.g. micron.com)`);
  const api = `${u.origin}/api/pcsx`;
  // Where a person reads the posting (the tenant's own careers host).
  const publicHost = (opt(company, "public_host") ?? u.origin).replace(/\/+$/, "");

  // 1. The sitemap: every posting's id and title slug in one request.
  const sitemap = await ctx.http.text(`${u.origin}/careers/sitemap.xml?domain=${encodeURIComponent(domain)}`, { timeoutMs: 90_000 });
  const slugs = new Map<string, string>();
  for (const m of sitemap.matchAll(/\/careers\/job\/(\d+)-([^?<"]+)/g)) slugs.set(m[1], titleCase(decodeURIComponent(m[2])));
  if (slugs.size === 0) throw new Error("eightfold: the sitemap listed no jobs");

  // 2. The sitemap can run a day behind: the newest pages of search cover the gap.
  const fresh = new Map<string, EfPosition>();
  for (let start = 0; start < 50; start += 10) {
    const res = await ctx.http.json<{ data?: { positions?: EfPosition[] } }>(
      `${api}/search?domain=${encodeURIComponent(domain)}&query=&location=&start=${start}&sort_by=timestamp`,
    );
    const positions = res.data?.positions ?? [];
    for (const p of positions) fresh.set(String(p.id), p);
    if (positions.length < 10 || positions.every((p) => slugs.has(String(p.id)))) break;
  }

  const ids = new Set([...slugs.keys(), ...fresh.keys()]);
  const jobs: JobPosting[] = [];
  for (const id of ids) {
    const listed = fresh.get(id);
    // A slug drops punctuation and appends the location, so it is only good
    // for deciding whether the posting is worth a detail call.
    const roughTitle = listed?.name ?? slugs.get(id) ?? "";
    if (!ctx.passes(roughTitle)) continue;
    const cacheKey = `${company.key}:${id}`;
    const cached = ctx.cache.get(cacheKey);
    let job: JobPosting;
    if (cached?.title) {
      job = blankPosting(id, cached.title, `${publicHost}/careers/job/${id}`);
      applyCached(job, cached);
    } else {
      let p: EfPosition | undefined = listed;
      try {
        const d = await ctx.http.json<{ data?: EfPosition }>(`${api}/position_details?position_id=${id}&domain=${encodeURIComponent(domain)}&hl=en`, { allow: [404] });
        if (d.data?.name) p = d.data;
      } catch (err) {
        ctx.log(`  ${company.name}: detail failed for ${id} — ${(err as Error).message}`);
      }
      if (!p) continue; // in the sitemap but already closed
      job = blankPosting(id, p.name, `${publicHost}/careers/job/${id}`);
      job.location = (p.locations ?? []).join("; ") || null;
      job.department = p.department ?? null;
      job.posted_at = typeof p.postedTs === "number" ? isoDate(p.postedTs * 1000) : null;
      const wlo = (p.workLocationOption ?? "").toLowerCase();
      if (wlo.startsWith("remote")) Object.assign(job, { remote: true, workplace: "remote" });
      else if (wlo === "hybrid") job.workplace = "hybrid";
      else if (wlo === "onsite") Object.assign(job, { remote: false, workplace: "onsite" });
      const text = htmlToText(p.jobDescription);
      job.excerpt = excerpt(text, ctx.cfg.excerpt_chars);
      setPay(job, text);
      if (p.jobDescription) ctx.cache.set(cacheKey, { ...job, title: job.title });
    }
    // The slug got it a detail call; the real title decides.
    if (!ctx.passes(job.title)) continue;
    jobs.push(job);
  }
  return { method: "sitemap+api", total: ids.size, jobs };
};

// ── Avature ─────────────────────────────────────────────────────────────────

export const avature: Collector = async (company, ctx) => {
  // company.url is the portal's search page, e.g. https://jobs.siemens.com/en_US/externaljobs
  const root = company.url.replace(/\/+$/, "").replace(/\/SearchJobs.*$/, "");
  const maxPages = Number(opt(company, "max_pages") ?? 15);
  const found = new Map<string, JobPosting>();
  for (const term of ctx.cfg.search_terms) {
    for (let page = 0; page < maxPages; page++) {
      const html = await ctx.http.text(`${root}/SearchJobs/${encodeURIComponent(term)}?folderOffset=${page * 6}`, { headers: { accept: "text/html" }, timeoutMs: 45_000 });
      const articles = html.split(/<article class="article article--result/).slice(1);
      let rows = 0;
      for (const a of articles) {
        const m = /<a[^>]*href="([^"]*\/JobDetail\/[^"]*?(\d+))"[^>]*>([\s\S]*?)<\/a>/.exec(a);
        if (!m) continue;
        rows++;
        const title = htmlToText(m[3]);
        if (!found.has(m[2])) found.set(m[2], blankPosting(m[2], title, m[1]));
      }
      if (rows < 6) break;
    }
  }
  const jobs: JobPosting[] = [];
  for (const job of found.values()) {
    if (!ctx.passes(job.title)) continue;
    const cacheKey = `${company.key}:${job.external_id}`;
    const cached = ctx.cache.get(cacheKey);
    if (cached) applyCached(job, cached);
    else {
      try {
        const html = await ctx.http.text(job.url, { headers: { accept: "text/html" }, timeoutMs: 45_000 });
        const text = htmlToText(/<main\b[\s\S]*<\/main>/i.exec(html)?.[0] ?? html);
        // "Label\nvalue" in the page text; a value under 4 characters is a stray word, not a place.
        const field = (label: string) => {
          const v = new RegExp(`(?:^|\\n)\\s*${label}\\s*:?\\s*\\n\\s*([^\\n]{4,160})`, "i").exec(text)?.[1]?.trim();
          return v || null;
        };
        job.location = field("Location\\(s\\)") ?? field("Location");
        job.department = field("Field of work") ?? field("Organization");
        const posted = /Posted since\s*:?\s*(\d{1,2}-[A-Za-z]{3}-\d{4})/i.exec(text)?.[1];
        job.posted_at = posted ? isoDate(posted.replace(/-/g, " ")) : null;
        Object.assign(job, workplaceFromText(field("Work mode") ?? job.location));
        // The description follows the labelled header fields.
        const at = text.search(/job description|about the role|your role|what you.ll do|responsibilit/i);
        job.excerpt = excerpt(at > 0 ? text.slice(at) : text, ctx.cfg.excerpt_chars);
        setPay(job, text);
        ctx.cache.set(cacheKey, job);
      } catch (err) {
        ctx.log(`  ${company.name}: detail failed for "${job.title}" — ${(err as Error).message}`);
      }
    }
    jobs.push(job);
  }
  return { method: "html", total: found.size, jobs };
};

export type { CollectContext };
