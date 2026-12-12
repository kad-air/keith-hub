// Server copy of the fretboard-notes record and settings: one JSON value in
// kv (`fretboard_notes`). The phone keeps its own copy in localStorage and
// the two are merged cell by cell (mergeStats), so practising offline or on
// two devices loses nothing.
import { getDb } from "@/lib/db";
import {
  mergeStats,
  normalizeQuiz,
  normalizeStats,
  type QuizSettings,
  type QuizStats,
} from "./noteQuiz";

const KEY = "fretboard_notes";

export type NoteQuizDoc = { stats: QuizStats; settings: QuizSettings };

export function getNoteQuiz(): NoteQuizDoc {
  const row = getDb().prepare(`SELECT value FROM kv WHERE key = ?`).get(KEY) as { value: string } | undefined;
  let raw: Record<string, unknown> = {};
  try {
    raw = row ? JSON.parse(row.value) : {};
  } catch {}
  return { stats: normalizeStats(raw.stats), settings: normalizeQuiz(raw.settings) };
}

/** Merge the incoming record into the stored one; settings are replaced. */
export function saveNoteQuiz(body: { stats?: unknown; settings?: unknown }): NoteQuizDoc {
  const cur = getNoteQuiz();
  const next: NoteQuizDoc = {
    stats: body.stats === undefined ? cur.stats : mergeStats(cur.stats, normalizeStats(body.stats)),
    settings: body.settings === undefined ? cur.settings : normalizeQuiz(body.settings),
  };
  getDb()
    .prepare(`INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(KEY, JSON.stringify(next));
  return next;
}

/** Wipe the record (the page's "Reset progress"); settings stay. */
export function resetNoteQuizStats(): NoteQuizDoc {
  const cur = getNoteQuiz();
  const next: NoteQuizDoc = { stats: normalizeStats({}), settings: cur.settings };
  getDb()
    .prepare(`INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(KEY, JSON.stringify(next));
  return next;
}
