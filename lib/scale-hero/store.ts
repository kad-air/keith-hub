// Scale Hero persistence: the seeded ladder, saved runs, best-per-level
// progress. Every function takes the database handle, so the build check
// drives the real functions against a throwaway database.
//
// 🔴 The server recomputes accuracy and stars from the grade COUNTS; it never
// trusts the client's own figures. A run for a level must have exactly as many
// notes as that level's chart.

import type Database from "better-sqlite3";
import { GRADE_WEIGHT, starsFor } from "./judge.ts";
import { isClean } from "./speed.ts";
import { LEVELS, levelById, levelChart, levelImprovSpec, unlockedLevels, type LevelDef } from "./levels.ts";
import { scoreImprov, type ImprovResult, type ImprovSpec, type PlayedNote } from "./improv.ts";
import { parseRoman, keyPc } from "../music/roman.ts";
import { SCALES, type ScaleId } from "./patterns.ts";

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
    const { newBest, unlocked } =
      run.levelId !== null ? bumpProgress(db, run.levelId, stars, accuracy, run.score, run.playedAt, before!) : { newBest: false, unlocked: null };
    return { id: Number(info.lastInsertRowid), duplicate: false, accuracy, stars, unlocked, newBest };
  })();
}

/** Fold one run into a level's best-of row; says whether it was a best and what it opened. */
function bumpProgress(
  db: DB,
  levelId: number,
  stars: number,
  accuracy: number,
  score: number,
  playedAt: string,
  before: Set<number>,
): { newBest: boolean; unlocked: number | null } {
  const prev = db.prepare(`SELECT best_stars, best_accuracy FROM scale_progress WHERE level_id = ?`).get(levelId) as
    | { best_stars: number; best_accuracy: number }
    | undefined;
  const newBest = !prev || accuracy > prev.best_accuracy;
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
  ).run({ level: levelId, stars, acc: accuracy, score, starred: stars >= 1 ? playedAt : null, at: playedAt });
  let unlocked: number | null = null;
  for (const id of openLevels(db)) if (!before.has(id)) unlocked = id;
  return { newBest, unlocked };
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
        `SELECT id, kind, level_id, bpm, accuracy, stars, score, played_at FROM scale_runs
         UNION ALL
         SELECT id, 'improv' AS kind, level_id, bpm, score AS accuracy, stars, CAST(ROUND(score * 100) AS INTEGER) AS score, played_at FROM solo_runs
         ORDER BY played_at DESC, id DESC LIMIT ?`,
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

// ---------------------------------------------------------------------------
// Speed ladder

export type SpeedSessionInput = {
  sessionId: string;
  patternKey: string;
  label: string;
  pattern: Record<string, unknown>;
  passes: { bpm: number; accuracy: number; misses: number; playedAt: string }[];
};

export function validateSpeedSession(x: unknown): { ok: true; s: SpeedSessionInput } | { ok: false; error: string } {
  if (!x || typeof x !== "object") return { ok: false, error: "session must be an object" };
  const o = x as Record<string, unknown>;
  const fail = (error: string) => ({ ok: false as const, error });
  if (typeof o.sessionId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(o.sessionId)) return fail("sessionId");
  if (typeof o.patternKey !== "string" || o.patternKey.length < 3 || o.patternKey.length > 200) return fail("patternKey");
  if (typeof o.label !== "string" || o.label.length < 1 || o.label.length > 200) return fail("label");
  if (!o.pattern || typeof o.pattern !== "object" || JSON.stringify(o.pattern).length > 2000) return fail("pattern");
  if (!Array.isArray(o.passes) || o.passes.length < 1 || o.passes.length > 200) return fail("passes");
  const passes: SpeedSessionInput["passes"] = [];
  for (const p of o.passes) {
    const r = p as Record<string, unknown>;
    const bpm = int(r.bpm, 20, 400);
    const misses = int(r.misses, 0, 10000);
    const acc = typeof r.accuracy === "number" && r.accuracy >= 0 && r.accuracy <= 100 ? r.accuracy : null;
    const at = typeof r.playedAt === "string" && !Number.isNaN(Date.parse(r.playedAt)) ? new Date(r.playedAt).toISOString() : null;
    if (bpm === null || misses === null || acc === null || !at) return fail("a pass");
    passes.push({ bpm, accuracy: acc, misses, playedAt: at });
  }
  return { ok: true, s: { sessionId: o.sessionId, patternKey: o.patternKey, label: o.label, pattern: o.pattern as Record<string, unknown>, passes } };
}

export type SpeedResult = { best: number | null; previousBest: number | null; newBest: boolean };

/** Store a session's passes (idempotent per session + pass) and re-derive the best. */
export function recordSpeedSession(db: DB, s: SpeedSessionInput): SpeedResult {
  return db.transaction((): SpeedResult => {
    const prev = db.prepare(`SELECT best_bpm FROM speed_bests WHERE pattern_key = ?`).get(s.patternKey) as { best_bpm: number } | undefined;
    const ins = db.prepare(
      `INSERT OR IGNORE INTO speed_passes (session_id, pattern_key, pass_no, bpm, accuracy, misses, clean, played_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    s.passes.forEach((p, i) =>
      ins.run(s.sessionId, s.patternKey, i + 1, p.bpm, p.accuracy, p.misses, isClean(p.accuracy, p.misses) ? 1 : 0, p.playedAt),
    );
    const best = db
      .prepare(
        `SELECT bpm, MIN(played_at) AS at FROM speed_passes WHERE pattern_key = ? AND clean = 1
         GROUP BY bpm ORDER BY bpm DESC LIMIT 1`,
      )
      .get(s.patternKey) as { bpm: number; at: string } | undefined;
    if (best) {
      db.prepare(
        `INSERT INTO speed_bests (pattern_key, label, pattern_json, best_bpm, achieved_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(pattern_key) DO UPDATE SET label = excluded.label, pattern_json = excluded.pattern_json,
           best_bpm = excluded.best_bpm, achieved_at = excluded.achieved_at`,
      ).run(s.patternKey, s.label, JSON.stringify(s.pattern), best.bpm, best.at);
    }
    const b = best?.bpm ?? null;
    const p = prev?.best_bpm ?? null;
    return { best: b, previousBest: p, newBest: b !== null && (p === null || b > p) };
  })();
}

export type SpeedBest = {
  patternKey: string;
  label: string;
  pattern: Record<string, unknown>;
  bestBpm: number;
  achievedAt: string;
  /** Per session: the highest clean tempo, oldest first. */
  history: { at: string; bpm: number }[];
};

export function getSpeedBests(db: DB): SpeedBest[] {
  const bests = db.prepare(`SELECT pattern_key, label, pattern_json, best_bpm, achieved_at FROM speed_bests ORDER BY achieved_at DESC`).all() as {
    pattern_key: string;
    label: string;
    pattern_json: string;
    best_bpm: number;
    achieved_at: string;
  }[];
  const hist = db.prepare(
    `SELECT MIN(played_at) AS at, MAX(bpm) AS bpm FROM speed_passes WHERE pattern_key = ? AND clean = 1
     GROUP BY session_id ORDER BY at`,
  );
  return bests.map((b) => ({
    patternKey: b.pattern_key,
    label: b.label,
    pattern: JSON.parse(b.pattern_json),
    bestBpm: b.best_bpm,
    achievedAt: b.achieved_at,
    history: hist.all(b.pattern_key) as { at: string; bpm: number }[],
  }));
}

export function bestFor(db: DB, patternKey: string): number | null {
  const r = db.prepare(`SELECT best_bpm FROM speed_bests WHERE pattern_key = ?`).get(patternKey) as { best_bpm: number } | undefined;
  return r?.best_bpm ?? null;
}

/** When anything was played (runs and speed passes), newest first, for the streak. */
export function activityTimes(db: DB, since: string): string[] {
  return (
    db
      .prepare(
        `SELECT played_at AS t FROM scale_runs WHERE played_at >= ?
         UNION ALL SELECT played_at AS t FROM speed_passes WHERE played_at >= ?
         UNION ALL SELECT played_at AS t FROM solo_runs WHERE played_at >= ?
         ORDER BY t DESC LIMIT 5000`,
      )
      .all(since, since, since) as { t: string }[]
  ).map((r) => r.t);
}

// ---------------------------------------------------------------------------
// Improvisation (tiers 11-12; 13 joins in phase 7)

export type ImprovRunInput = {
  clientId: string;
  levelId: number | null;
  spec: ImprovSpec;
  notes: PlayedNote[];
  latencyMs: number;
  playedAt: string;
};

export const MAX_SOLO_NOTES = 4000;

/** Validate an improvised run. A level run takes its spec from the level, never the client. */
export function validateImprovRun(x: unknown): { ok: true; run: ImprovRunInput } | { ok: false; error: string } {
  if (!x || typeof x !== "object") return { ok: false, error: "run must be an object" };
  const o = x as Record<string, unknown>;
  const fail = (error: string) => ({ ok: false as const, error });
  if (typeof o.clientId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(o.clientId)) return fail("clientId");
  const levelId = o.levelId === null || o.levelId === undefined ? null : int(o.levelId, 1, 999);
  let spec: ImprovSpec | null = null;
  if (levelId !== null) {
    const l = levelById(levelId);
    spec = l ? levelImprovSpec(l) : null;
    if (!spec) return fail("not an improvisation level");
  } else {
    const p = (o.spec ?? {}) as Record<string, unknown>;
    const tier = p.tier === "key" || p.tier === "changes" || p.tier === "solo" ? p.tier : null;
    const bpm = int(p.bpm, 30, 240);
    const loops = int(p.loops, 1, 16);
    const bpc = int(p.barsPerChord, 1, 4);
    if (!tier || bpm === null || loops === null || bpc === null) return fail("spec");
    if (typeof p.progression !== "string" || p.progression.length > 200 || !parseRoman(p.progression)) return fail("progression");
    if (typeof p.key !== "string" || keyPc(p.key) < 0) return fail("key");
    const roman = parseRoman(p.progression)!;
    if (roman.length * loops * bpc > 256) return fail("too long");
    if (p.scale !== undefined && (typeof p.scale !== "string" || !(p.scale in SCALES))) return fail("scale");
    spec = { tier, progression: p.progression, key: p.key, bpm, loops, barsPerChord: bpc, scale: p.scale as ScaleId | undefined };
  }
  if (!Array.isArray(o.notes) || o.notes.length > MAX_SOLO_NOTES) return fail("notes");
  const notes: PlayedNote[] = [];
  for (const n of o.notes) {
    const r = n as Record<string, unknown>;
    const t = typeof r.t === "number" && Number.isFinite(r.t) && r.t > -10 && r.t < 3600 ? r.t : null;
    const d = typeof r.d === "number" && Number.isFinite(r.d) && r.d >= 0 && r.d < 60 ? r.d : null;
    const midi = int(r.midi, 20, 110);
    if (t === null || d === null || midi === null) return fail("a note");
    notes.push({ t: Math.round(t * 1000) / 1000, d: Math.round(d * 1000) / 1000, midi });
  }
  const latencyMs = int(o.latencyMs, -100, 1000);
  if (latencyMs === null) return fail("latencyMs");
  const playedAt = typeof o.playedAt === "string" && !Number.isNaN(Date.parse(o.playedAt)) ? new Date(o.playedAt).toISOString() : null;
  if (!playedAt) return fail("playedAt");
  return { ok: true, run: { clientId: o.clientId, levelId, spec, notes, latencyMs, playedAt } };
}

export type ImprovRecordResult = {
  id: number;
  duplicate: boolean;
  score: number;
  stars: number;
  result: ImprovResult;
  unlocked: number | null;
  newBest: boolean;
};

/** Score the note log here and store it; idempotent on clientId. */
export function recordImprovRun(db: DB, run: ImprovRunInput): ImprovRecordResult {
  seedLevels(db);
  const result = scoreImprov(run.spec, run.notes);
  const score = result.score;
  const stars = starsFor(score);
  const existing = db.prepare(`SELECT id FROM solo_runs WHERE client_id = ?`).get(run.clientId) as { id: number } | undefined;
  if (existing) return { id: existing.id, duplicate: true, score, stars, result, unlocked: null, newBest: false };
  return db.transaction((): ImprovRecordResult => {
    const before = openLevels(db);
    const info = db
      .prepare(
        `INSERT INTO solo_runs (client_id, tier, level_id, progression, key, bpm, loops, bars_per_chord, spec_json, notes_json,
           note_count, score, stars, breakdown_json, latency_ms, played_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        run.clientId,
        run.spec.tier,
        run.levelId,
        run.spec.progression,
        run.spec.key,
        run.spec.bpm,
        run.spec.loops,
        run.spec.barsPerChord,
        JSON.stringify(run.spec),
        JSON.stringify(run.notes),
        run.notes.length,
        score,
        stars,
        JSON.stringify(result.breakdown),
        run.latencyMs,
        run.playedAt,
      );
    const { newBest, unlocked } =
      run.levelId !== null
        ? bumpProgress(db, run.levelId, stars, score, Math.round(score * 100), run.playedAt, before)
        : { newBest: false, unlocked: null };
    return { id: Number(info.lastInsertRowid), duplicate: false, score, stars, result, unlocked, newBest };
  })();
}
