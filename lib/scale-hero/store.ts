// Scale Hero persistence: the seeded ladder, saved runs, best-per-level
// progress. Every function takes the database handle, so the build check
// drives the real functions against a throwaway database.
//
// 🔴 The server recomputes accuracy and stars from the grade COUNTS; it never
// trusts the client's own figures. A run for a level must have exactly as many
// notes as that level's chart.

import type Database from "better-sqlite3";
import { GRADE_WEIGHT, starsFor } from "./judge.ts";
import { LEVELS, levelById, levelChart, unlockedLevels, type LevelDef } from "./levels.ts";

type DB = Database.Database;

export function seedLevels(db: DB, now = new Date().toISOString()): void {
  const up = db.prepare(
    `INSERT INTO scale_levels (id, title, def_json, seeded_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, def_json = excluded.def_json
     WHERE scale_levels.def_json IS NOT excluded.def_json OR scale_levels.title IS NOT excluded.title`,
  );
  db.transaction(() => {
    for (const l of LEVELS) up.run(l.id, l.title, JSON.stringify(l), now);
  })();
}

export type LevelProgress = {
  bestStars: number;
  bestAccuracy: number;
  bestScore: number;
  plays: number;
  firstStarredAt: string | null;
  lastPlayedAt: string;
};

export type LadderRow = { level: LevelDef; progress: LevelProgress | null; unlocked: boolean };

export function getLadder(db: DB): LadderRow[] {
  seedLevels(db);
  const rows = db
    .prepare(
      `SELECT level_id, best_stars, best_accuracy, best_score, plays, first_starred_at, last_played_at FROM scale_progress`,
    )
    .all() as {
    level_id: number;
    best_stars: number;
    best_accuracy: number;
    best_score: number;
    plays: number;
    first_starred_at: string | null;
    last_played_at: string;
  }[];
  const by = new Map(rows.map((r) => [r.level_id, r]));
  const stars: Record<number, number> = {};
  for (const r of rows) stars[r.level_id] = r.best_stars;
  const open = unlockedLevels(stars);
  return LEVELS.map((level) => {
    const r = by.get(level.id);
    return {
      level,
      unlocked: open.has(level.id),
      progress: r
        ? {
            bestStars: r.best_stars,
            bestAccuracy: r.best_accuracy,
            bestScore: r.best_score,
            plays: r.plays,
            firstStarredAt: r.first_starred_at,
            lastPlayedAt: r.last_played_at,
          }
        : null,
    };
  });
}

export type RunInput = {
  clientId: string;
  kind: "level" | "free";
  levelId: number | null;
  pattern: Record<string, unknown>;
  bpm: number;
  okMs: number;
  exactOctave: boolean;
  counts: { perfect: number; good: number; ok: number; miss: number };
  extras: number;
  score: number;
  maxCombo: number;
  meanOffsetMs: number | null;
  trouble: { string: number; fret: number; midi: number; misses: number; oks: number }[];
  latencyMs: number;
  playedAt: string;
};

const int = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null;

export function validateRun(x: unknown): { ok: true; run: RunInput } | { ok: false; error: string } {
  if (!x || typeof x !== "object") return { ok: false, error: "run must be an object" };
  const o = x as Record<string, unknown>;
  const fail = (error: string) => ({ ok: false as const, error });
  if (typeof o.clientId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(o.clientId)) return fail("clientId");
  if (o.kind !== "level" && o.kind !== "free") return fail("kind");
  const levelId = o.levelId === null || o.levelId === undefined ? null : int(o.levelId, 1, 999);
  if (o.kind === "level" && (levelId === null || !levelById(levelId))) return fail("unknown level");
  if (!o.pattern || typeof o.pattern !== "object" || JSON.stringify(o.pattern).length > 2000) return fail("pattern");
  const bpm = int(o.bpm, 20, 400);
  const okMs = int(o.okMs, 20, 500);
  if (bpm === null || okMs === null) return fail("bpm/okMs");
  if (typeof o.exactOctave !== "boolean") return fail("exactOctave");
  const c = o.counts as Record<string, unknown> | undefined;
  const counts = c && {
    perfect: int(c.perfect, 0, 10000),
    good: int(c.good, 0, 10000),
    ok: int(c.ok, 0, 10000),
    miss: int(c.miss, 0, 10000),
  };
  if (!counts || Object.values(counts).some((v) => v === null)) return fail("counts");
  const total = counts.perfect! + counts.good! + counts.ok! + counts.miss!;
  if (total === 0) return fail("a run with no notes");
  if (o.kind === "level" && total !== levelChart(levelById(levelId!)!).length) return fail("counts don't match the level");
  const extras = int(o.extras, 0, 100000);
  const score = int(o.score, 0, 100000000);
  const maxCombo = int(o.maxCombo, 0, total);
  if (extras === null || score === null || maxCombo === null) return fail("extras/score/maxCombo");
  const mean = o.meanOffsetMs === null || o.meanOffsetMs === undefined ? null : int(o.meanOffsetMs, -1000, 1000);
  if (o.meanOffsetMs !== null && o.meanOffsetMs !== undefined && mean === null) return fail("meanOffsetMs");
  if (!Array.isArray(o.trouble) || o.trouble.length > 10) return fail("trouble");
  const trouble = o.trouble.map((t) => {
    const r = t as Record<string, unknown>;
    return {
      string: int(r.string, 1, 6),
      fret: int(r.fret, 0, 24),
      midi: int(r.midi, 0, 127),
      misses: int(r.misses, 0, 10000),
      oks: int(r.oks, 0, 10000),
    };
  });
  if (trouble.some((t) => Object.values(t).some((v) => v === null))) return fail("trouble");
  const latencyMs = int(o.latencyMs, 0, 1000);
  if (latencyMs === null) return fail("latencyMs");
  const playedAt = typeof o.playedAt === "string" && !Number.isNaN(Date.parse(o.playedAt)) ? new Date(o.playedAt).toISOString() : null;
  if (!playedAt) return fail("playedAt");
  return {
    ok: true,
    run: {
      clientId: o.clientId,
      kind: o.kind,
      levelId: o.kind === "level" ? levelId : null,
      pattern: o.pattern as Record<string, unknown>,
      bpm,
      okMs,
      exactOctave: o.exactOctave,
      counts: counts as RunInput["counts"],
      extras,
      score,
      maxCombo,
      meanOffsetMs: mean,
      trouble: trouble as RunInput["trouble"],
      latencyMs,
      playedAt,
    },
  };
}

export function accuracyOf(c: RunInput["counts"]): number {
  const total = c.perfect + c.good + c.ok + c.miss;
  const w = c.perfect * GRADE_WEIGHT.perfect + c.good * GRADE_WEIGHT.good + c.ok * GRADE_WEIGHT.ok;
  return Math.round((1000 * w) / total) / 10;
}

export type RecordResult = {
  id: number;
  duplicate: boolean;
  accuracy: number;
  stars: number;
  /** A level that this run opened, if any. */
  unlocked: number | null;
  newBest: boolean;
};

/** Store a validated run; idempotent on clientId (an outbox may resend it). */
export function recordRun(db: DB, run: RunInput): RecordResult {
  seedLevels(db);
  const accuracy = accuracyOf(run.counts);
  const stars = starsFor(accuracy);
  const existing = db.prepare(`SELECT id FROM scale_runs WHERE client_id = ?`).get(run.clientId) as { id: number } | undefined;
  if (existing) return { id: existing.id, duplicate: true, accuracy, stars, unlocked: null, newBest: false };
  return db.transaction((): RecordResult => {
    const before = run.levelId !== null ? openLevels(db) : null;
    const info = db
      .prepare(
        `INSERT INTO scale_runs (client_id, kind, level_id, pattern_json, bpm, ok_ms, exact_octave, notes, perfect, good, ok, miss,
           extras, accuracy, stars, score, max_combo, mean_offset_ms, trouble_json, latency_ms, played_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        run.clientId,
        run.kind,
        run.levelId,
        JSON.stringify(run.pattern),
        run.bpm,
        run.okMs,
        run.exactOctave ? 1 : 0,
        run.counts.perfect + run.counts.good + run.counts.ok + run.counts.miss,
        run.counts.perfect,
        run.counts.good,
        run.counts.ok,
        run.counts.miss,
        run.extras,
        accuracy,
        stars,
        run.score,
        run.maxCombo,
        run.meanOffsetMs,
        JSON.stringify(run.trouble),
        run.latencyMs,
        run.playedAt,
      );
    let newBest = false;
    let unlocked: number | null = null;
    if (run.levelId !== null) {
      const prev = db.prepare(`SELECT best_stars, best_accuracy FROM scale_progress WHERE level_id = ?`).get(run.levelId) as
        | { best_stars: number; best_accuracy: number }
        | undefined;
      newBest = !prev || accuracy > prev.best_accuracy;
      db.prepare(
        `INSERT INTO scale_progress (level_id, best_stars, best_accuracy, best_score, plays, first_starred_at, last_played_at)
         VALUES (@level, @stars, @acc, @score, 1, @starred, @at)
         ON CONFLICT(level_id) DO UPDATE SET
           best_stars = MAX(best_stars, @stars),
           best_accuracy = MAX(best_accuracy, @acc),
           best_score = MAX(best_score, @score),
           plays = plays + 1,
           first_starred_at = COALESCE(first_starred_at, @starred),
           last_played_at = MAX(last_played_at, @at)`,
      ).run({
        level: run.levelId,
        stars,
        acc: accuracy,
        score: run.score,
        starred: stars >= 1 ? run.playedAt : null,
        at: run.playedAt,
      });
      const after = openLevels(db);
      for (const id of after) if (!before!.has(id)) unlocked = id;
    }
    return { id: Number(info.lastInsertRowid), duplicate: false, accuracy, stars, unlocked, newBest };
  })();
}

function openLevels(db: DB): Set<number> {
  const rows = db.prepare(`SELECT level_id, best_stars FROM scale_progress`).all() as { level_id: number; best_stars: number }[];
  return unlockedLevels(Object.fromEntries(rows.map((r) => [r.level_id, r.best_stars])));
}

export type RunRow = {
  id: number;
  kind: string;
  levelId: number | null;
  bpm: number;
  accuracy: number;
  stars: number;
  score: number;
  playedAt: string;
};

export function recentRuns(db: DB, limit = 20): RunRow[] {
  return (
    db
      .prepare(
        `SELECT id, kind, level_id, bpm, accuracy, stars, score, played_at FROM scale_runs ORDER BY played_at DESC, id DESC LIMIT ?`,
      )
      .all(limit) as { id: number; kind: string; level_id: number | null; bpm: number; accuracy: number; stars: number; score: number; played_at: string }[]
  ).map((r) => ({
    id: r.id,
    kind: r.kind,
    levelId: r.level_id,
    bpm: r.bpm,
    accuracy: r.accuracy,
    stars: r.stars,
    score: r.score,
    playedAt: r.played_at,
  }));
}
