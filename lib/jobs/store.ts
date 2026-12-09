// Jobs — the hub's storage: taking in a collector run, and the reads/actions
// behind the page. Every function takes the database, so check:jobs drives the
// real code against a throwaway file.
//
// The ingest rules, each pinned by check:jobs:
//   - 🔴 A board that failed this run changes NOTHING about its roles. Only a
//     successful read can add a role, refresh one, or count one as missing.
//   - A role must be missing from TWO consecutive successful reads of its
//     board before it is marked removed (gone_at), and it comes back (gone_at
//     cleared, same row, same state) if the board lists it again.
//   - The first successful read of a board is its BASELINE: every role it
//     lists is stored but can never notify. That covers the first run ever,
//     a company added later, and a board that was broken on day one.
//   - A company dropped from the watchlist has its board row removed and its
//     roles marked removed on the next full run. A partial run (`--only`)
//     leaves every board it didn't visit alone.
import type Database from "better-sqlite3";
import { overallFit } from "./fit.ts";
import type { FitThresholds } from "./fit.ts";
import type { BoardResult, Fit, IngestPayload, JobPosting } from "./types.ts";

export type JobRow = {
  id: string;
  company_key: string;
  company: string;
  platform: string;
  external_id: string;
  title: string;
  url: string;
  location: string | null;
  remote: number | null;
  workplace: string | null;
  pay_min: number | null;
  pay_max: number | null;
  pay_currency: string | null;
  pay_text: string | null;
  posted_at: string | null;
  department: string | null;
  excerpt: string | null;
  first_seen_at: string;
  last_seen_at: string;
  first_run_id: number;
  baseline: number;
  missing_runs: number;
  gone_at: string | null;
  score: number | null;
  score_reason: string | null;
  score_flag: string | null;
  score_model: string | null;
  scored_at: string | null;
  score_attempts: number;
  score_error: string | null;
  notify_state: string | null;
  notified_at: string | null;
  saved_at: string | null;
  dismissed_at: string | null;
  applied_at: string | null;
};

export type RunRow = {
  id: number;
  started_at: string;
  finished_at: string;
  received_at: string;
  host: string | null;
  version: string | null;
  partial: number;
  fatal: string | null;
  status: "ok" | "degraded" | "failed";
  boards_total: number;
  boards_ok: number;
  boards_failed: number;
  candidates: number;
  new_count: number;
  gone_count: number;
};

export type BoardRow = {
  company_key: string;
  company: string;
  platform: string;
  collector: string;
  first_ok_run_id: number | null;
  last_run_id: number;
  last_ok_at: string | null;
  last_status: "ok" | "failed";
  last_error: string | null;
  last_method: string | null;
  last_total: number | null;
  last_candidates: number | null;
  last_duration_ms: number | null;
  consecutive_failures: number;
};

export class IngestRejection extends Error {}

/** Runs a role must be absent from (on successful reads) before it counts as removed. */
export const MISSING_RUNS_BEFORE_GONE = 2;

const cap = (s: string | null | undefined, n: number): string | null => {
  if (s === null || s === undefined) return null;
  const t = String(s).trim();
  return t ? t.slice(0, n) : null;
};
const int = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

function checkPosting(p: unknown, where: string): JobPosting {
  if (typeof p !== "object" || p === null) throw new IngestRejection(`${where}: not an object`);
  const j = p as Record<string, unknown>;
  for (const f of ["external_id", "title", "url"]) {
    if (typeof j[f] !== "string" || !(j[f] as string).trim()) throw new IngestRejection(`${where}: missing ${f}`);
  }
  if (!/^https?:\/\//i.test(j.url as string)) throw new IngestRejection(`${where}: url is not http(s)`);
  return j as unknown as JobPosting;
}

/** Shape-check an ingest body. Throws IngestRejection naming what is wrong. */
export function validatePayload(body: unknown): IngestPayload {
  if (typeof body !== "object" || body === null) throw new IngestRejection("body is not an object");
  const b = body as Record<string, unknown>;
  if (b.v !== 1) throw new IngestRejection(`unsupported payload version ${JSON.stringify(b.v)} (this hub reads v1)`);
  const run = b.run as Record<string, unknown> | undefined;
  if (!run || typeof run.started_at !== "string" || typeof run.finished_at !== "string") {
    throw new IngestRejection("run.started_at / run.finished_at missing");
  }
  if (Number.isNaN(Date.parse(run.started_at)) || Number.isNaN(Date.parse(run.finished_at))) {
    throw new IngestRejection("run timestamps are not dates");
  }
  if (!Array.isArray(b.boards)) throw new IngestRejection("boards is not a list");
  const keys = new Set<string>();
  (b.boards as unknown[]).forEach((raw, i) => {
    const board = raw as Record<string, unknown>;
    if (typeof board?.key !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(board.key)) throw new IngestRejection(`boards[${i}].key is not a company key`);
    if (keys.has(board.key)) throw new IngestRejection(`boards: "${board.key}" appears twice`);
    keys.add(board.key);
    if (typeof board.company !== "string" || typeof board.ok !== "boolean") throw new IngestRejection(`boards[${i}] (${board.key}): company/ok missing`);
    if (!Array.isArray(board.jobs)) throw new IngestRejection(`boards[${i}] (${board.key}): jobs is not a list`);
    const ids = new Set<string>();
    (board.jobs as unknown[]).forEach((p, n) => {
      const job = checkPosting(p, `boards[${i}] (${board.key}).jobs[${n}]`);
      if (ids.has(job.external_id)) throw new IngestRejection(`boards[${i}] (${board.key}): posting ${job.external_id} appears twice`);
      ids.add(job.external_id);
    });
  });
  return body as IngestPayload;
}

export type IngestOutcome = {
  runId: number;
  status: RunRow["status"];
  boardsOk: number;
  boardsFailed: number;
  candidates: number;
  /** Roles first seen this run, baseline or not. */
  newCount: number;
  /** Of those, the ones that can notify (not baseline). */
  freshCount: number;
  goneCount: number;
  failedBoards: Array<{ key: string; company: string; error: string }>;
};

/**
 * Take in one collector run. One transaction: a payload that throws half way
 * leaves the previous state untouched.
 */
export function ingestRun(
  db: Database.Database,
  payload: IngestPayload,
  opts: { failingFraction: number; now?: Date },
): IngestOutcome {
  const now = (opts.now ?? new Date()).toISOString();
  const boards = payload.boards;
  const okBoards = boards.filter((b) => b.ok);
  const failed = boards.filter((b) => !b.ok);
  const fatal = payload.run.fatal ?? null;
  const partial = payload.run.partial ? 1 : 0;
  let status: RunRow["status"] = "ok";
  if (fatal || okBoards.length === 0) status = "failed";
  else if (failed.length / boards.length >= opts.failingFraction) status = "degraded";

  const tx = db.transaction((): IngestOutcome => {
    const runId = Number(
      db
        .prepare(
          `INSERT INTO jobs_runs (started_at, finished_at, received_at, host, version, partial, fatal, status, boards_total, boards_ok, boards_failed)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(payload.run.started_at, payload.run.finished_at, now, cap(payload.run.host, 120), cap(payload.run.version, 80), partial, cap(fatal, 2000), status, boards.length, okBoards.length, failed.length).lastInsertRowid,
    );

    const getBoard = db.prepare(`SELECT * FROM jobs_boards WHERE company_key = ?`);
    const upsertBoardOk = db.prepare(
      `INSERT INTO jobs_boards (company_key, company, platform, collector, first_ok_run_id, last_run_id, last_ok_at, last_status, last_error, last_method, last_total, last_candidates, last_duration_ms, consecutive_failures)
       VALUES (@key, @company, @platform, @collector, @run, @run, @now, 'ok', NULL, @method, @total, @candidates, @ms, 0)
       ON CONFLICT(company_key) DO UPDATE SET company = @company, platform = @platform, collector = @collector,
         first_ok_run_id = COALESCE(jobs_boards.first_ok_run_id, @run), last_run_id = @run, last_ok_at = @now, last_status = 'ok',
         last_error = NULL, last_method = @method, last_total = @total, last_candidates = @candidates, last_duration_ms = @ms, consecutive_failures = 0`,
    );
    const upsertBoardFailed = db.prepare(
      `INSERT INTO jobs_boards (company_key, company, platform, collector, first_ok_run_id, last_run_id, last_ok_at, last_status, last_error, last_method, last_total, last_candidates, last_duration_ms, consecutive_failures)
       VALUES (@key, @company, @platform, @collector, NULL, @run, NULL, 'failed', @error, NULL, NULL, NULL, @ms, 1)
       ON CONFLICT(company_key) DO UPDATE SET company = @company, platform = @platform, collector = @collector,
         last_run_id = @run, last_status = 'failed', last_error = @error, last_duration_ms = @ms,
         consecutive_failures = jobs_boards.consecutive_failures + 1`,
    );
    const getJob = db.prepare(`SELECT id, gone_at FROM jobs WHERE id = ?`);
    const insertJob = db.prepare(
      `INSERT INTO jobs (id, company_key, company, platform, external_id, title, url, location, remote, workplace, pay_min, pay_max, pay_currency, pay_text,
         posted_at, department, excerpt, first_seen_at, last_seen_at, first_run_id, baseline, notify_state)
       VALUES (@id, @key, @company, @platform, @external_id, @title, @url, @location, @remote, @workplace, @pay_min, @pay_max, @pay_currency, @pay_text,
         @posted_at, @department, @excerpt, @now, @now, @run, @baseline, @notify_state)`,
    );
    // A refresh never blanks something a past run knew: a detail fetch that
    // failed today must not erase yesterday's pay range or description.
    const updateJob = db.prepare(
      `UPDATE jobs SET company = @company, platform = @platform, title = @title, url = @url,
         location = COALESCE(@location, location), remote = COALESCE(@remote, remote), workplace = COALESCE(@workplace, workplace),
         pay_min = COALESCE(@pay_min, pay_min), pay_max = COALESCE(@pay_max, pay_max), pay_currency = COALESCE(@pay_currency, pay_currency),
         pay_text = COALESCE(@pay_text, pay_text), posted_at = COALESCE(@posted_at, posted_at), department = COALESCE(@department, department),
         excerpt = COALESCE(@excerpt, excerpt), last_seen_at = @now, missing_runs = 0, gone_at = NULL
       WHERE id = @id`,
    );
    const openIds = db.prepare(`SELECT id FROM jobs WHERE company_key = ? AND gone_at IS NULL`);
    const markMissing = db.prepare(`UPDATE jobs SET missing_runs = missing_runs + 1 WHERE id = ?`);
    const markGone = db.prepare(`UPDATE jobs SET gone_at = ? WHERE id = ? AND missing_runs >= ${MISSING_RUNS_BEFORE_GONE} AND gone_at IS NULL`);

    let candidates = 0;
    let newCount = 0;
    let freshCount = 0;
    let goneCount = 0;

    for (const b of boards) {
      const base = { key: b.key, company: cap(b.company, 200), platform: cap(b.platform, 80) ?? "", collector: cap(b.collector, 40) ?? "", run: runId, now, ms: int(b.duration_ms) };
      if (!b.ok) {
        upsertBoardFailed.run({ ...base, error: cap(b.error, 600) ?? "failed (no message)" });
        continue;
      }
      const before = getBoard.get(b.key) as BoardRow | undefined;
      const isBaseline = !before || before.first_ok_run_id === null;
      upsertBoardOk.run({ ...base, method: cap(b.method, 40), total: int(b.total), candidates: b.jobs.length });
      candidates += b.jobs.length;

      const seen = new Set<string>();
      for (const j of b.jobs) {
        const id = `${b.key}:${j.external_id}`;
        seen.add(id);
        const row = {
          id,
          key: b.key,
          company: base.company,
          platform: base.platform,
          external_id: j.external_id,
          title: cap(j.title, 300),
          url: cap(j.url, 1000),
          location: cap(j.location, 400),
          remote: j.remote === true ? 1 : j.remote === false ? 0 : null,
          workplace: j.workplace === "remote" || j.workplace === "hybrid" || j.workplace === "onsite" ? j.workplace : null,
          pay_min: int(j.pay_min),
          pay_max: int(j.pay_max),
          pay_currency: cap(j.pay_currency, 8),
          pay_text: cap(j.pay_text, 200),
          posted_at: j.posted_at && !Number.isNaN(Date.parse(j.posted_at)) ? j.posted_at : null,
          department: cap(j.department, 200),
          excerpt: cap(j.excerpt, 6000),
          now,
          run: runId,
          baseline: isBaseline ? 1 : 0,
          // A partial run (`--only`, by hand) never pushes: what it finds is held.
          notify_state: isBaseline ? "baseline" : partial ? "held" : null,
        };
        if (getJob.get(id)) {
          updateJob.run(row);
        } else {
          insertJob.run(row);
          newCount++;
          if (!isBaseline) freshCount++;
        }
      }
      for (const { id } of openIds.all(b.key) as Array<{ id: string }>) {
        if (seen.has(id)) continue;
        markMissing.run(id);
        goneCount += markGone.run(now, id).changes;
      }
    }

    // A full run names every board on the watchlist; one that is no longer
    // named has left the watchlist.
    if (!partial && !fatal && boards.length > 0) {
      const named = new Set(boards.map((b) => b.key));
      for (const { company_key } of db.prepare(`SELECT company_key FROM jobs_boards`).all() as Array<{ company_key: string }>) {
        if (named.has(company_key)) continue;
        goneCount += db.prepare(`UPDATE jobs SET gone_at = ? WHERE company_key = ? AND gone_at IS NULL`).run(now, company_key).changes;
        db.prepare(`DELETE FROM jobs_boards WHERE company_key = ?`).run(company_key);
      }
    }

    db.prepare(`UPDATE jobs_runs SET candidates = ?, new_count = ?, gone_count = ? WHERE id = ?`).run(candidates, newCount, goneCount, runId);
    return {
      runId,
      status,
      boardsOk: okBoards.length,
      boardsFailed: failed.length,
      candidates,
      newCount,
      freshCount,
      goneCount,
      failedBoards: failed.map((b: BoardResult) => ({ key: b.key, company: b.company, error: b.error ?? "failed" })),
    };
  });
  return tx();
}

// ── Reads ───────────────────────────────────────────────────────────────────

export function getJob(db: Database.Database, id: string): JobRow | null {
  return (db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id) as JobRow | undefined) ?? null;
}

export function listJobs(db: Database.Database): JobRow[] {
  return db.prepare(`SELECT * FROM jobs`).all() as JobRow[];
}

export function lastRun(db: Database.Database): RunRow | null {
  return (db.prepare(`SELECT * FROM jobs_runs ORDER BY id DESC LIMIT 1`).get() as RunRow | undefined) ?? null;
}

/** The last run that read every board (what the status section describes). */
export function lastFullRun(db: Database.Database): RunRow | null {
  return (db.prepare(`SELECT * FROM jobs_runs WHERE partial = 0 ORDER BY id DESC LIMIT 1`).get() as RunRow | undefined) ?? null;
}

export function listBoards(db: Database.Database): BoardRow[] {
  return db.prepare(`SELECT * FROM jobs_boards ORDER BY company COLLATE NOCASE`).all() as BoardRow[];
}

export type JobAction = "save" | "unsave" | "dismiss" | "undismiss" | "applied" | "unapplied";
export const JOB_ACTIONS: JobAction[] = ["save", "unsave", "dismiss", "undismiss", "applied", "unapplied"];

/**
 * Save / dismiss / mark applied. Saving or applying clears a dismissal (they
 * are a change of mind); dismissing clears a save but never an application —
 * "I applied" is a fact, not a preference.
 */
export function applyJobAction(db: Database.Database, id: string, action: JobAction, now = new Date()): JobRow | null {
  const ts = now.toISOString();
  const sql: Record<JobAction, string> = {
    save: `UPDATE jobs SET saved_at = COALESCE(saved_at, @ts), dismissed_at = NULL WHERE id = @id`,
    unsave: `UPDATE jobs SET saved_at = NULL WHERE id = @id`,
    dismiss: `UPDATE jobs SET dismissed_at = COALESCE(dismissed_at, @ts), saved_at = NULL WHERE id = @id`,
    undismiss: `UPDATE jobs SET dismissed_at = NULL WHERE id = @id`,
    applied: `UPDATE jobs SET applied_at = COALESCE(applied_at, @ts), dismissed_at = NULL WHERE id = @id`,
    unapplied: `UPDATE jobs SET applied_at = NULL WHERE id = @id`,
  };
  const res = db.prepare(sql[action]).run({ id, ts });
  return res.changes ? getJob(db, id) : null;
}

export function fitOf(job: Pick<JobRow, "pay_max" | "pay_currency" | "score">, t: FitThresholds, minScore: number): Fit {
  return overallFit(job, t, minScore);
}

// ── kv helpers (shared with scoring / notify) ───────────────────────────────

export function kvGet(db: Database.Database, key: string): string | null {
  const row = db.prepare(`SELECT value FROM kv WHERE key = ?`).get(key) as { value: string } | undefined;
  return row?.value ?? null;
}
export function kvSet(db: Database.Database, key: string, value: string): void {
  db.prepare(`INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)`).run(key, value);
}
