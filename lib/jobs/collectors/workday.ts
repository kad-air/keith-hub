// Jobs collectors — Workday, through the careers site's own cxs JSON endpoint.
// Node built-ins only.
//
// 🔴 Mac Mini only: Workday rate-limits cloud IPs, which is why the whole
// collector runs from home (see CLAUDE.md "Jobs"). And gently: every request
// goes through the runtime's single "workday" queue — serial across ALL
// tenants, collect.workday.delay_ms apart, backing off on 429.
//
// A tenant can list thousands of postings, 20 per page, so instead of walking
// the whole board this runs a handful of title-weighted searches
// (collect.search_terms: "director", "head of", …), de-duplicates the results
// and applies the loose title filter to them. A posting's pay and description
// are only on its detail page, fetched once per candidate and then cached.
import { excerpt, htmlToText } from "../html.ts";
import { parsePay } from "../pay.ts";
import type { Company, JobPosting } from "../types.ts";
import { applyCached, blankPosting, isoDate, opt, workplaceFromText } from "./runtime.ts";
import type { Collector } from "./runtime.ts";

export type WorkdaySite = { origin: string; tenant: string; site: string };

/** `https://{tenant}.wd{N}.myworkdayjobs.com/[en-US/]{site}` → its parts. */
export function workdaySite(company: Company): WorkdaySite {
  const u = new URL(company.url);
  if (!/\.myworkdayjobs\.com$/.test(u.host)) throw new Error(`${company.name}: ${u.host} is not a myworkdayjobs.com board`);
  const tenant = opt(company, "tenant") ?? u.host.split(".")[0];
  const segs = u.pathname.split("/").filter(Boolean).filter((s) => !/^[a-z]{2}-[A-Z]{2}$/.test(s));
  const site = opt(company, "site") ?? segs[0];
  if (!site) throw new Error(`${company.name}: no Workday site in ${company.url} — add "site:" (the path after the host on the careers page)`);
  return { origin: u.origin, tenant, site };
}

type WdListing = { title?: string; externalPath?: string; locationsText?: string; postedOn?: string; bulletFields?: string[]; remoteType?: string };
type WdPage = { total?: number; jobPostings?: WdListing[] };
type WdDetail = {
  jobPostingInfo?: {
    title?: string;
    jobDescription?: string;
    location?: string;
    additionalLocations?: string[];
    startDate?: string;
    jobReqId?: string;
    externalUrl?: string;
    remoteType?: string;
    timeType?: string;
  };
};

const PAGE = 20;

/** "Posted 3 Days Ago" → an approximate ISO date (detail pages give the real one). */
export function postedOnToDate(postedOn: string | undefined, now = new Date()): string | null {
  if (!postedOn) return null;
  const s = postedOn.toLowerCase();
  let days: number | null = null;
  if (/today/.test(s)) days = 0;
  else if (/yesterday/.test(s)) days = 1;
  else {
    const m = /(\d+)\+?\s*day/.exec(s);
    if (m) days = Number(m[1]);
  }
  if (days === null) return null;
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}

export const workday: Collector = async (company, ctx) => {
  const { origin, tenant, site } = workdaySite(company);
  const api = `${origin}/wday/cxs/${encodeURIComponent(tenant)}/${encodeURIComponent(site)}`;
  const terms = ctx.cfg.workday.search_terms;
  const found = new Map<string, WdListing>();

  for (const term of terms) {
    let total = Infinity;
    let pages = 0;
    let barren = 0;
    for (let page = 0; page < ctx.cfg.workday.max_pages_per_term && page * PAGE < total; page++) {
      const res = await ctx.http.json<WdPage>(`${api}/jobs`, {
        method: "POST",
        body: { appliedFacets: {}, limit: PAGE, offset: page * PAGE, searchText: term },
      });
      if (!Array.isArray(res.jobPostings)) throw new Error(`workday: no jobPostings in the response for "${term}"`);
      // Workday only reports `total` reliably on the first page.
      if (page === 0) total = typeof res.total === "number" ? res.total : res.jobPostings.length;
      pages++;
      let senior = 0;
      for (const p of res.jobPostings) {
        if (!p.externalPath || !p.title) continue;
        found.set(p.externalPath, p);
        if (ctx.senior(p.title)) senior++;
      }
      if (res.jobPostings.length < PAGE) break;
      // 🔴 Results are relevance-ranked with title matches first, but a big
      // tenant has hundreds of them: Medtronic's sixth page of "director" is
      // still 19 directors out of 20 (measured 2026-12-09). So keep paging
      // while pages still name senior levels, and stop after two in a row that
      // don't — that is the tail of description-only matches.
      barren = senior === 0 ? barren + 1 : 0;
      if (barren >= 2) break;
    }
    if (Number.isFinite(total) && pages * PAGE < total && barren < 2) {
      ctx.log(`  ${company.name}: "${term}" has ${total} results; stopped at the ${pages}-page cap with senior titles still coming — raise collect.workday.max_pages_per_term`);
    }
  }

  const jobs: JobPosting[] = [];
  for (const [externalPath, p] of found) {
    const title = p.title as string;
    if (!ctx.passes(title)) continue;
    const reqId = p.bulletFields?.find((b) => /\d/.test(b)) ?? externalPath.split("_").pop() ?? externalPath;
    const job = blankPosting(reqId, title, `${origin}/${site}${externalPath}`);
    job.location = p.locationsText?.trim() || null;
    job.posted_at = postedOnToDate(p.postedOn);
    Object.assign(job, workplaceFromText(`${p.remoteType ?? ""} ${p.locationsText ?? ""}`));

    const cacheKey = `${company.key}:${job.external_id}`;
    const cached = ctx.cache.get(cacheKey);
    if (cached) {
      // The list says "3 Locations"; the detail page named them.
      if (cached.location) job.location = cached.location;
      if (cached.posted_at) job.posted_at = cached.posted_at;
      applyCached(job, cached);
    } else {
      try {
        const d = await ctx.http.json<WdDetail>(`${api}${externalPath}`);
        const info = d.jobPostingInfo ?? {};
        const text = htmlToText(info.jobDescription);
        job.excerpt = excerpt(text, ctx.cfg.excerpt_chars);
        const locs = [info.location, ...(info.additionalLocations ?? [])].filter((s): s is string => !!s);
        if (locs.length) job.location = locs.join("; ");
        job.posted_at = isoDate(info.startDate) ?? job.posted_at;
        if (info.externalUrl) job.url = info.externalUrl;
        const wp = workplaceFromText(`${info.remoteType ?? ""} ${job.location ?? ""}`);
        if (wp.workplace) Object.assign(job, wp);
        const pay = parsePay(text);
        if (pay) Object.assign(job, { pay_min: pay.min, pay_max: pay.max, pay_currency: pay.currency, pay_text: pay.text });
        ctx.cache.set(cacheKey, job);
      } catch (err) {
        // One posting's detail failing costs that posting its pay and
        // description for this run, never the board.
        ctx.log(`  ${company.name}: detail failed for "${title}" — ${(err as Error).message}`);
      }
    }
    jobs.push(job);
  }
  return { method: "api", total: found.size, jobs };
};
