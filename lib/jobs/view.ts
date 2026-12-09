// Jobs — the page's read model: every stored role with its fit worked out
// against the CURRENT config, plus the status block. One function, used by the
// server-rendered page and by GET /api/jobs, so the two can't disagree.
import type Database from "better-sqlite3";
import type { JobsConfig } from "./config.ts";
import { overallFit } from "./fit.ts";
import { hoursSinceLastRun, lastRolesPush } from "./notify.ts";
import type { RolesPushRecord } from "./notify.ts";
import { formatPay } from "./pay.ts";
import { lastFullRun, lastRun, listBoards, listJobs } from "./store.ts";
import type { JobRow, RunRow } from "./store.ts";
import type { Fit } from "./types.ts";

export type JobView = {
  id: string;
  company: string;
  group: string | null;
  utah: boolean;
  platform: string;
  title: string;
  url: string;
  location: string | null;
  remote: boolean | null;
  workplace: "remote" | "hybrid" | "onsite" | null;
  pay: string | null;
  payMax: number | null;
  fit: Fit;
  score: number | null;
  reason: string | null;
  flag: string | null;
  postedAt: string | null;
  firstSeenAt: string;
  /** Appeared after its board's baseline, within the last NEW_DAYS. */
  isNew: boolean;
  goneAt: string | null;
  savedAt: string | null;
  dismissedAt: string | null;
  appliedAt: string | null;
  /** 'held' = would have been pushed had role alerts been on. */
  notifyState: string | null;
};

export type PlatformStatus = { platform: string; companies: number; ok: number; failed: number; unread: number; candidates: number };
/** A board that read fine but listed no postings at all — often a company that has moved its jobs. */
export type EmptyBoard = { company: string; platform: string; url: string };
export type FailedBoard = { company: string; platform: string; url: string; error: string; failures: number; lastOkAt: string | null };

export type JobsStatus = {
  lastRun: (Pick<RunRow, "id" | "status" | "received_at" | "started_at" | "finished_at" | "host" | "fatal" | "boards_total" | "boards_ok" | "boards_failed" | "candidates" | "new_count" | "gone_count"> & { partial: boolean }) | null;
  lastFullRunAt: string | null;
  hoursSinceLastRun: number | null;
  stale: boolean;
  platforms: PlatformStatus[];
  failedBoards: FailedBoard[];
  emptyBoards: EmptyBoard[];
  companies: number;
  unscored: number;
  scoreError: string | null;
  alerts: { roles: boolean; health: boolean; fits: string[] };
  /** Is a device subscribed to pushes at all? Without one, every alert goes nowhere. */
  pushSubscribed: boolean;
  lastRolesPush: RolesPushRecord | null;
  thresholds: { likelyMin: number; possibleMin: number; minScore: number };
  model: string;
};

export type JobsPageData = { jobs: JobView[]; status: JobsStatus };

export const NEW_DAYS = 7;

export function toJobView(row: JobRow, config: JobsConfig, now: Date, meta?: { group: string; utah: boolean }): JobView {
  const fresh = row.baseline === 0 && now.getTime() - Date.parse(row.first_seen_at) < NEW_DAYS * 86_400_000;
  return {
    id: row.id,
    company: row.company,
    group: meta?.group ?? null,
    utah: meta?.utah ?? false,
    platform: row.platform,
    title: row.title,
    url: row.url,
    location: row.location,
    remote: row.remote === null ? null : row.remote === 1,
    workplace: row.workplace as JobView["workplace"],
    pay: formatPay(row.pay_min, row.pay_max, row.pay_currency),
    payMax: row.pay_max,
    fit: overallFit(row, config.fit, config.scoring.min_score),
    score: row.score,
    reason: row.score_reason,
    flag: row.score_flag,
    postedAt: row.posted_at,
    firstSeenAt: row.first_seen_at,
    isNew: fresh && row.gone_at === null,
    goneAt: row.gone_at,
    savedAt: row.saved_at,
    dismissedAt: row.dismissed_at,
    appliedAt: row.applied_at,
    notifyState: row.notify_state,
  };
}

export function getJobsPageData(db: Database.Database, config: JobsConfig, now = new Date()): JobsPageData {
  const byKey = new Map(config.companies.map((c) => [c.key, c]));
  const cutoff = now.getTime() - config.removed_days * 86_400_000;
  const jobs = listJobs(db)
    // A removed posting stays listed for removed_days, or for as long as it is saved / applied to.
    .filter((r) => r.gone_at === null || r.saved_at !== null || r.applied_at !== null || Date.parse(r.gone_at) >= cutoff)
    .map((r) => {
      const c = byKey.get(r.company_key);
      return toJobView(r, config, now, c ? { group: c.group, utah: c.utah } : undefined);
    });

  const boards = new Map(listBoards(db).map((b) => [b.company_key, b]));
  const platforms = new Map<string, PlatformStatus>();
  const failedBoards: FailedBoard[] = [];
  const emptyBoards: EmptyBoard[] = [];
  for (const c of config.companies) {
    if (!c.enabled) continue;
    const p = platforms.get(c.platform) ?? { platform: c.platform, companies: 0, ok: 0, failed: 0, unread: 0, candidates: 0 };
    p.companies++;
    const b = boards.get(c.key);
    if (!b) p.unread++;
    else if (b.last_status === "ok") {
      p.ok++;
      p.candidates += b.last_candidates ?? 0;
      if (b.last_total === 0) emptyBoards.push({ company: c.name, platform: c.platform, url: c.url });
    } else {
      p.failed++;
      failedBoards.push({ company: c.name, platform: c.platform, url: c.url, error: b.last_error ?? "failed", failures: b.consecutive_failures, lastOkAt: b.last_ok_at });
    }
    platforms.set(c.platform, p);
  }

  const run = lastRun(db);
  const hours = hoursSinceLastRun(run, now);
  const unscored = db.prepare(`SELECT COUNT(*) AS n, MAX(score_error) AS err FROM jobs WHERE scored_at IS NULL AND gone_at IS NULL`).get() as { n: number; err: string | null };

  return {
    jobs,
    status: {
      lastRun: run
        ? {
            id: run.id, status: run.status, received_at: run.received_at, started_at: run.started_at, finished_at: run.finished_at, host: run.host, fatal: run.fatal,
            boards_total: run.boards_total, boards_ok: run.boards_ok, boards_failed: run.boards_failed, candidates: run.candidates, new_count: run.new_count, gone_count: run.gone_count,
            partial: run.partial === 1,
          }
        : null,
      lastFullRunAt: lastFullRun(db)?.received_at ?? null,
      hoursSinceLastRun: hours,
      stale: hours !== null && hours >= config.notify.stale_hours,
      platforms: [...platforms.values()].sort((a, b) => b.companies - a.companies || a.platform.localeCompare(b.platform)),
      failedBoards: failedBoards.sort((a, b) => a.company.localeCompare(b.company)),
      emptyBoards: emptyBoards.sort((a, b) => a.company.localeCompare(b.company)),
      companies: config.companies.filter((c) => c.enabled).length,
      unscored: unscored.n,
      scoreError: unscored.n > 0 ? unscored.err : null,
      alerts: { roles: config.notify.roles, health: config.notify.health, fits: config.notify.fits },
      pushSubscribed: db.prepare(`SELECT 1 FROM kv WHERE key = 'push_subscription'`).get() !== undefined,
      lastRolesPush: lastRolesPush(db),
      thresholds: { likelyMin: config.fit.likely_min, possibleMin: config.fit.possible_min, minScore: config.scoring.min_score },
      model: config.scoring.model,
    },
  };
}
