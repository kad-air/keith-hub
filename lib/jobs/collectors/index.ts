// Jobs collectors — the registry, and the one function that reads a board.
// Node built-ins only.
//
// 🔴 collectBoard NEVER throws. Whatever a collector does — a 404, a changed
// page, a bug, a hang — comes back as a BoardResult with ok:false and the
// reason, and the run moves on to the next board. That is the "one broken
// board must never kill a run" rule, and check:jobs pins it.
import type { BoardResult, CollectorKind, Company } from "../types.ts";
import { avature, eightfold, oracle } from "./enterprise.ts";
import { dassault, jobvite, kula, page, pinpoint, radancy, rippling, successfactors, teamtailor, ukg, wordpress } from "./others.ts";
import { ashby, greenhouse, lever, smartrecruiters, workable } from "./public.ts";
import type { CollectContext, Collector } from "./runtime.ts";
import { workday } from "./workday.ts";

export const COLLECTORS: Record<CollectorKind, Collector> = {
  greenhouse,
  lever,
  ashby,
  smartrecruiters,
  workable,
  workday,
  oracle,
  eightfold,
  avature,
  teamtailor,
  jobvite,
  ukg,
  rippling,
  wordpress,
  pinpoint,
  kula,
  radancy,
  successfactors,
  dassault,
  page,
};

function describe(err: unknown): string {
  const e = err as Error;
  const msg = (e?.message ?? String(err)).replace(/\s+/g, " ").trim();
  return msg.slice(0, 500) || "failed";
}

export async function collectBoard(company: Company, ctx: CollectContext, timeoutMs = 12 * 60_000): Promise<BoardResult> {
  const started = Date.now();
  // A counter of this board's own requests (other boards run alongside).
  const http = ctx.http.scoped();
  const scopedCtx: CollectContext = { ...ctx, http };
  const base = { key: company.key, company: company.name, platform: company.platform, collector: company.collector };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const collector = COLLECTORS[company.collector];
    if (!collector) throw new Error(`no collector named "${company.collector}"`);
    const result = await Promise.race([
      collector(company, scopedCtx),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`gave up after ${Math.round(timeoutMs / 60_000)} minutes`)), timeoutMs);
      }),
    ]);
    // One posting can be listed twice (two locations, two searches); keep the first.
    const seen = new Set<string>();
    const jobs = result.jobs.filter((j) => {
      if (!j.external_id || !j.title || !j.url || seen.has(j.external_id)) return false;
      seen.add(j.external_id);
      return true;
    });
    return { ...base, ok: true, error: null, method: result.method, total: result.total, duration_ms: Date.now() - started, requests: http.stats.requests, jobs };
  } catch (err) {
    return { ...base, ok: false, error: describe(err), method: null, total: null, duration_ms: Date.now() - started, requests: http.stats.requests, jobs: [] };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
