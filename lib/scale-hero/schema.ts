// Scale Hero's tables. Executed by lib/db.ts at boot and by the build check
// against a throwaway database. CREATE IF NOT EXISTS only: additive changes
// go in as migrations beside this.

export const SCALE_HERO_SCHEMA = `
  -- The ladder, seeded from lib/scale-hero/levels.ts (idempotent).
  CREATE TABLE IF NOT EXISTS scale_levels (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    def_json TEXT NOT NULL,
    seeded_at TEXT NOT NULL
  );

  -- Best result per level; a row appears on the first saved run.
  CREATE TABLE IF NOT EXISTS scale_progress (
    level_id INTEGER PRIMARY KEY REFERENCES scale_levels(id),
    best_stars INTEGER NOT NULL DEFAULT 0,
    best_accuracy REAL NOT NULL DEFAULT 0,
    best_score INTEGER NOT NULL DEFAULT 0,
    plays INTEGER NOT NULL DEFAULT 0,
    first_starred_at TEXT,
    last_played_at TEXT NOT NULL
  );

  -- Every played (not demo) run.
  CREATE TABLE IF NOT EXISTS scale_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id TEXT UNIQUE,
    kind TEXT NOT NULL,
    level_id INTEGER,
    pattern_json TEXT NOT NULL,
    bpm INTEGER NOT NULL,
    ok_ms INTEGER NOT NULL,
    exact_octave INTEGER NOT NULL,
    notes INTEGER NOT NULL,
    perfect INTEGER NOT NULL,
    good INTEGER NOT NULL,
    ok INTEGER NOT NULL,
    miss INTEGER NOT NULL,
    extras INTEGER NOT NULL,
    accuracy REAL NOT NULL,
    stars INTEGER NOT NULL,
    score INTEGER NOT NULL,
    max_combo INTEGER NOT NULL,
    mean_offset_ms INTEGER,
    trouble_json TEXT NOT NULL,
    latency_ms INTEGER NOT NULL,
    played_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS scale_runs_played ON scale_runs(played_at);

  -- Speed ladder: one row per pattern with its best CLEAN tempo, and every
  -- pass of every session as its history.
  CREATE TABLE IF NOT EXISTS speed_bests (
    pattern_key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    pattern_json TEXT NOT NULL,
    best_bpm INTEGER NOT NULL,
    achieved_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS speed_passes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    pattern_key TEXT NOT NULL,
    pass_no INTEGER NOT NULL,
    bpm INTEGER NOT NULL,
    accuracy REAL NOT NULL,
    misses INTEGER NOT NULL,
    clean INTEGER NOT NULL,
    played_at TEXT NOT NULL,
    UNIQUE (session_id, pass_no)
  );
  CREATE INDEX IF NOT EXISTS speed_passes_pattern ON speed_passes(pattern_key, played_at);

  -- Improvised runs over a backing track (tiers 11-13): the note log as
  -- played and the score the SERVER computed from it.
  CREATE TABLE IF NOT EXISTS solo_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id TEXT UNIQUE,
    tier TEXT NOT NULL,
    level_id INTEGER,
    progression TEXT NOT NULL,
    key TEXT NOT NULL,
    bpm INTEGER NOT NULL,
    loops INTEGER NOT NULL,
    bars_per_chord INTEGER NOT NULL,
    spec_json TEXT NOT NULL,
    notes_json TEXT NOT NULL,
    note_count INTEGER NOT NULL,
    score REAL NOT NULL,
    stars INTEGER NOT NULL,
    breakdown_json TEXT NOT NULL,
    latency_ms INTEGER NOT NULL,
    played_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS solo_runs_played ON solo_runs(played_at);
`;
