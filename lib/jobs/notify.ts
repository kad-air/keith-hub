// Jobs — every push the section sends, and the decision behind each.
//
// Two kinds, deliberately separate switches in config/jobs.yml (`notify:`):
//
//   ROLES (`notify.roles`) — new roles worth a look. One push per settle, never
//   one per role: "3 new roles — Head of Software Product at Lila Sciences; …".
//   A role is in it only if it is new (not a board's baseline), scored, still
//   open, not already acted on, and its fit is in `notify.fits`. Nothing new =
//   no push at all. With the switch off the same roles are marked 'held' and
//   the status section says what the push would have been — that is how the
//   filter gets tuned before alerts go live.
//
//   HEALTH (`notify.health`) — so the collector can't die quietly: a run that
//   failed outright, a run where most boards failed, or no run at all for
//   `notify.stale_hours` (once a day while it lasts).
//
// 🔴 `push` is injected everywhere. The routes pass lib/push.ts's sendPush;
// check:jobs passes a recorder, so no test can ever reach a real device.
import type Database from "better-sqlite3";
import type { JobsConfig } from "./config.ts";
import { overallFit } from "./fit.ts";
import { MAX_ATTEMPTS } from "./score.ts";
import { kvGet, kvSet, lastRun } from "./store.ts";
import type { IngestOutcome, JobRow, RunRow } from "./store.ts";

export type PushPayload = { title: string; body: string; url?: string };
export type PushFn = (payload: PushPayload) => Promise<boolean>;

export const JOBS_URL = "/jobs";
const KV_LAST_ROLES = "jobs_last_roles_push";
const KV_STALE_DAY = "jobs_stale_alert_day";

export type RolesPushRecord = {
  at: string;
  /** true = a push was sent; false = alerts were off (or no device subscribed) and this is what it would have said. */
  sent: boolean;
  reason: "sent" | "alerts-off" | "no-subscription";
  title: string;
  body: string;
  ids: string[];
};

const FIT_ORDER = { likely: 0, possible: 1, unknown: 2 } as const;

/** "3 new roles" + "Head of Software Product at Lila Sciences; … and 1 more". */
export function composeRolesPush(jobs: Array<Pick<JobRow, "title" | "company">>): PushPayload {
  const n = jobs.length;
  const names = jobs.slice(0, 3).map((j) => `${j.title.trim()} at ${j.company}`);
  const more = n > 3 ? ` and ${n - 3} more` : "";
  return {
    title: n === 1 ? "1 new role" : `${n} new roles`,
    body: `${names.join("; ")}${more}`,
    url: JOBS_URL,
  };
}

export type SettleOutcome = { notifiable: number; sent: boolean; record: RolesPushRecord | null; skipped: number };

/**
 * Decide every role that is waiting on a notification verdict. Called after
 * each scoring pass; a role still unscored (and still being retried) waits for
 * the next one, so a slow scorer delays a push rather than splitting it.
 */
export async function settleRoleNotifications(db: Database.Database, config: JobsConfig, push: PushFn, now = new Date()): Promise<SettleOutcome> {
  const waiting = db
    .prepare(`SELECT * FROM jobs WHERE notify_state IS NULL AND (scored_at IS NOT NULL OR score_attempts >= ?)`)
    .all(MAX_ATTEMPTS) as JobRow[];
  const ts = now.toISOString();
  const mark = db.prepare(`UPDATE jobs SET notify_state = ?, notified_at = ? WHERE id = ?`);
  const wanted = new Set<string>(config.notify.fits);

  const notifiable: Array<JobRow & { fit: keyof typeof FIT_ORDER }> = [];
  const skipped: JobRow[] = [];
  for (const job of waiting) {
    const fit = overallFit(job, config.fit, config.scoring.min_score);
    const actedOn = job.dismissed_at !== null || job.applied_at !== null;
    if (job.gone_at === null && !actedOn && wanted.has(fit)) notifiable.push({ ...job, fit: fit as keyof typeof FIT_ORDER });
    else skipped.push(job);
  }
  notifiable.sort((a, b) => FIT_ORDER[a.fit] - FIT_ORDER[b.fit] || (b.score ?? 0) - (a.score ?? 0));

  let record: RolesPushRecord | null = null;
  let sent = false;
  if (notifiable.length > 0) {
    const payload = composeRolesPush(notifiable);
    let reason: RolesPushRecord["reason"] = "alerts-off";
    if (config.notify.roles) {
      sent = await push(payload);
      reason = sent ? "sent" : "no-subscription";
    }
    record = { at: ts, sent, reason, title: payload.title, body: payload.body, ids: notifiable.map((j) => j.id) };
  }
  db.transaction(() => {
    for (const j of skipped) mark.run("skipped", null, j.id);
    for (const j of notifiable) mark.run(sent ? "sent" : "held", sent ? ts : null, j.id);
    if (record) kvSet(db, KV_LAST_ROLES, JSON.stringify(record));
  })();
  if (record) console.log(`[jobs] roles push ${record.reason}: ${record.title} — ${record.body}`);
  return { notifiable: notifiable.length, sent, record, skipped: skipped.length };
}

export function lastRolesPush(db: Database.Database): RolesPushRecord | null {
  const raw = kvGet(db, KV_LAST_ROLES);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as RolesPushRecord;
  } catch {
    return null;
  }
}

/** The health push for a run that just arrived, or null when the run was healthy. */
export function composeRunHealthPush(outcome: Pick<IngestOutcome, "status" | "boardsOk" | "boardsFailed" | "failedBoards">, fatal: string | null): PushPayload | null {
  const total = outcome.boardsOk + outcome.boardsFailed;
  if (outcome.status === "failed") {
    const why = fatal ? fatal.split("\n")[0].slice(0, 140) : total === 0 ? "the collector reported no boards" : `all ${total} boards failed`;
    return { title: "Jobs run failed", body: why, url: JOBS_URL };
  }
  if (outcome.status === "degraded") {
    const names = outcome.failedBoards.slice(0, 4).map((b) => b.company).join(", ");
    return {
      title: `Jobs: ${outcome.boardsFailed} of ${total} boards failing`,
      body: `${names}${outcome.failedBoards.length > 4 ? "…" : ""}`,
      url: JOBS_URL,
    };
  }
  return null;
}

export async function notifyRunHealth(
  config: JobsConfig,
  outcome: Pick<IngestOutcome, "status" | "boardsOk" | "boardsFailed" | "failedBoards">,
  fatal: string | null,
  push: PushFn,
): Promise<boolean> {
  if (!config.notify.health) return false;
  const payload = composeRunHealthPush(outcome, fatal);
  if (!payload) return false;
  console.log(`[jobs] health push: ${payload.title} — ${payload.body}`);
  return push(payload);
}

function localDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Hours since the hub last heard from the collector, or null before the first run. */
export function hoursSinceLastRun(run: RunRow | null, now = new Date()): number | null {
  if (!run) return null;
  return (now.getTime() - Date.parse(run.received_at)) / 3_600_000;
}

/**
 * The quiet-collector alarm: nothing received for `stale_hours`. Fires at most
 * once per local day, and never before the first run (an uninstalled collector
 * is not a broken one).
 */
export async function checkStale(db: Database.Database, config: JobsConfig, push: PushFn, now = new Date()): Promise<boolean> {
  if (!config.notify.health) return false;
  const hours = hoursSinceLastRun(lastRun(db), now);
  if (hours === null || hours < config.notify.stale_hours) return false;
  const today = localDay(now);
  if (kvGet(db, KV_STALE_DAY) === today) return false;
  kvSet(db, KV_STALE_DAY, today);
  const days = Math.floor(hours / 24);
  const ago = days >= 2 ? `${days} days` : `${Math.round(hours)} hours`;
  console.log(`[jobs] health push: collector quiet for ${ago}`);
  return push({ title: "Jobs collector has gone quiet", body: `No run received for ${ago}. Check the Mac Mini.`, url: JOBS_URL });
}
