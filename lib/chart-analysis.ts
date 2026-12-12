// The AI reading of a chord chart, and the house-layout rewrite.
//
// One Claude call per chart text reads what needs judgement — the key, the
// loop the song is built on, its sections, a strum pattern and feel, a tempo
// guess, whether it suits ska chops — and returns the chart rewritten in the
// house layout (lib/music/chartFormat.ts). Everything is validated before it
// is stored (`validateReading`, `guardStandardized`); a rewrite that changes a
// chord or a word is refused and the chart keeps its text.
//
// When it runs: right after a chart is created or edited (the API routes call
// `analyzeSoon`), on every poll cycle for any chart still without a fresh
// reading (`backfillChartAnalyses` — this is what reads the existing library),
// and on demand from the viewer's "Read again". Every call counts against a
// daily cap in kv, and the on-demand route is rate-limited per device.
//
// 🔴 A rewrite replaces chart text, so the previous text always goes to
// chart_versions first and "Restore" can put it back.

import Anthropic from "@anthropic-ai/sdk";
import { createHash, randomUUID } from "crypto";
import { getDb } from "@/lib/db";
import { getChart, type Chart } from "@/lib/charts";
import { isChordLine } from "@/lib/chord-wrap";
import { chordsInChart } from "@/lib/music/chords";
import { validateReading, type ChartReading } from "@/lib/music/chartTheory";
import { guardStandardized, sameText, tidyWhitespace } from "@/lib/music/chartFormat";

export const CHART_AI_MODEL = "claude-opus-5-5";
export const CHART_AI_DAILY_CAP_DEFAULT = 80;
/** Charts longer than this aren't sent (a chart is a few KB; this is a pasted novel). */
export const CHART_AI_MAX_CHARS = 40_000;
const MAX_ATTEMPTS = 3;

export type ChartAnalysisState =
  | { status: "none" }
  | { status: "ok"; reading: ChartReading; stale: boolean; updatedAt: string }
  | { status: "error"; error: string; attempts: number; stale: boolean; updatedAt: string };

type Row = {
  chart_id: string;
  content_hash: string;
  status: string;
  reading_json: string | null;
  error: string | null;
  attempts: number;
  updated_at: string;
};

export function chartHash(c: Pick<Chart, "title" | "artist" | "content">): string {
  return createHash("sha256").update(`${c.title}\n${c.artist ?? ""}\n${c.content}`).digest("hex");
}

export function getChartAnalysis(chart: Chart): ChartAnalysisState {
  const row = getDb().prepare(`SELECT * FROM chart_analysis WHERE chart_id = ?`).get(chart.id) as Row | undefined;
  if (!row) return { status: "none" };
  const stale = row.content_hash !== chartHash(chart);
  if (row.status === "ok" && row.reading_json) {
    const v = validateReading(JSON.parse(row.reading_json));
    if (v.ok) return { status: "ok", reading: v.reading, stale, updatedAt: row.updated_at };
  }
  return { status: "error", error: row.error ?? "unreadable", attempts: row.attempts, stale, updatedAt: row.updated_at };
}

function saveRow(chartId: string, hash: string, status: "ok" | "error", reading: ChartReading | null, error: string | null) {
  const db = getDb();
  const prev = db.prepare(`SELECT attempts, content_hash FROM chart_analysis WHERE chart_id = ?`).get(chartId) as
    | { attempts: number; content_hash: string }
    | undefined;
  const attempts = status === "ok" ? 0 : (prev && prev.content_hash === hash ? prev.attempts : 0) + 1;
  db.prepare(
    `INSERT INTO chart_analysis (chart_id, content_hash, status, reading_json, model, error, attempts, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(chart_id) DO UPDATE SET content_hash = excluded.content_hash, status = excluded.status,
       reading_json = excluded.reading_json, model = excluded.model, error = excluded.error,
       attempts = excluded.attempts, updated_at = excluded.updated_at`,
  ).run(chartId, hash, status, reading ? JSON.stringify(reading) : null, CHART_AI_MODEL, error, attempts, new Date().toISOString());
}

/** One call off today's allowance; false when it's spent. */
export function takeChartAiAllowance(cap: number, now = new Date()): boolean {
  const db = getDb();
  const k = `charts_ai_day:${now.toISOString().slice(0, 10)}`;
  let ok = false;
  db.transaction(() => {
    const row = db.prepare(`SELECT value FROM kv WHERE key = ?`).get(k) as { value: string } | undefined;
    const used = Number(row?.value ?? 0) || 0;
    if (used >= cap) return;
    db.prepare(`INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(k, String(used + 1));
    ok = true;
  })();
  db.prepare(`DELETE FROM kv WHERE key LIKE 'charts_ai_day:%' AND key < ?`).run(k);
  return ok;
}

const DAILY_CAP = () => Number(process.env.CHARTS_AI_DAILY_CAP) || CHART_AI_DAILY_CAP_DEFAULT;

export const hasChartAiKey = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

// ── The prompt ──────────────────────────────────────────────────────────────

const NOTE_ENUM = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"];

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "artist", "key", "capo", "tuning", "bpm", "timeSignature", "feel", "summary", "progression", "sections", "skaFit", "standardized"],
  properties: {
    title: { type: "string" },
    artist: { type: "string" },
    key: {
      type: "object",
      additionalProperties: false,
      required: ["tonic", "mode"],
      properties: { tonic: { type: "string", enum: NOTE_ENUM }, mode: { type: "string", enum: ["major", "minor"] } },
    },
    capo: { type: "integer" },
    tuning: { type: "string" },
    bpm: { type: ["integer", "null"] },
    timeSignature: { type: "string" },
    feel: { type: "string" },
    summary: { type: "string" },
    progression: { type: "array", items: { type: "string" } },
    sections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "chords", "strum"],
        properties: {
          name: { type: "string" },
          chords: { type: "array", items: { type: "string" } },
          strum: { type: ["string", "null"] },
        },
      },
    },
    skaFit: { type: "boolean" },
    standardized: { type: "string" },
  },
} as const;

export const CHART_AI_SYSTEM = `You read guitar chord charts (chords over lyrics, as pasted from a tab site or typed by hand) for a guitarist's practice app. The app draws chord diagrams itself and links the song into practice tools, so you supply only the musical reading and a tidied copy of the chart. Return JSON matching the schema.

Fields:
- title, artist: the song's real title and artist, cleaned of site junk ("Wonderwall Chords by Oasis" → title "Wonderwall", artist "Oasis"). Use the given title/artist when they are already clean; empty string for an artist you can't tell.
- key: the key the song is in AS WRITTEN in the chart (the chord shapes the player fingers), tonic and major/minor. Judge from the chords, where sections start and resolve, and what you know of the song.
- capo: the capo fret the chart asks for, 0 if none.
- tuning: "Standard" unless the chart says otherwise (e.g. "Drop D", "Half step down").
- bpm: the song's tempo if you know it or can judge it reasonably; null if you can't.
- timeSignature: e.g. "4/4", "3/4", "6/8".
- feel: a few words a guitarist can act on, e.g. "laid-back straight eighths", "driving punk downstrokes", "ska upstrokes", "swung shuffle".
- summary: one or two sentences on the harmony for a player, e.g. "A I–V–vi–IV loop in G throughout; the bridge leans on the IV and a borrowed bVII." No fluff.
- progression: the chord loop most of the song is built on, 2–8 chords, using chord names exactly as they are spelled in the chart.
- sections: each distinct section in order of first appearance (Intro, Verse, Pre-Chorus, Chorus, Bridge, Solo, Outro…), with its chords in order (names as spelled in the chart; one pass of the loop is enough) and a suggested strum: exactly 8 characters, one per eighth note of a 4/4 bar, each D (down), U (up) or - (no strum), e.g. "D-DU-UDU". Use null if a strum makes no sense (picked intro, 3/4 or 6/8 time, a riff).
- skaFit: true only if the song is ska, reggae, rocksteady, or a style where upbeat chops would sound right.
- standardized: the WHOLE chart rewritten in the house layout below.

House layout for "standardized":
- No title, artist, capo, tuning, key, "tabbed by", rating, or tab-site boilerplate lines; the app shows those separately. Drop them.
- Every section starts with a header alone on its line in square brackets: [Intro], [Verse 1], [Verse 2], [Pre-Chorus], [Chorus], [Bridge], [Solo], [Interlude], [Outro]. Number verses. Exactly one blank line before each header, none after it.
- Chords go on their own line directly above the lyric line they belong to, each chord starting above the syllable where it changes. Convert inline marks like "And all the [G]roads" into a chord line above the lyric, aligned to that syllable.
- Keep existing chord-over-lyric line pairs exactly as they are, character for character, including their spacing.
- Instrumental parts are chord lines on their own. Keep bar lines, repeat marks ("x2"), tablature lines and chord fingering lines ("Cadd9  x32033") as they are.
- Spaces only, no tab characters, no trailing spaces, never two blank lines in a row.
- NEVER add, remove, reorder, rename or respell a chord. NEVER change, add or reorder a lyric word. Only remove lines that are not part of the song (site junk, ads, credits). If the chart is already in this layout, return it unchanged.`;

function userContent(c: Chart): string {
  return JSON.stringify({
    title: c.title,
    artist: c.artist ?? "",
    chords_found: chordsInChart(c.content, isChordLine),
    chart: c.content,
  });
}

type RawResult = Record<string, unknown> & { title?: unknown; artist?: unknown; standardized?: unknown };

async function callModel(c: Chart): Promise<RawResult> {
  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: CHART_AI_MODEL,
    max_tokens: 16000,
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    // A safety-classifier decline (a violent lyric can trip one) re-runs on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: CHART_AI_SYSTEM,
    messages: [{ role: "user", content: userContent(c) }],
  });
  if (response.stop_reason === "refusal") throw new Error("the model declined this chart");
  if (response.stop_reason === "max_tokens") throw new Error("the reply was cut off");
  const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")?.text;
  if (!text) throw new Error("the reply had no text");
  return JSON.parse(text) as RawResult;
}

// ── Running it ──────────────────────────────────────────────────────────────

const inFlight = new Map<string, Promise<AnalyzeOutcome>>();

export type AnalyzeOutcome = ChartAnalysisState & { rewritten?: boolean; rewriteRefused?: string; skipped?: "no-key" | "allowance" };

/**
 * Read one chart (and apply the house layout when the rewrite passes the
 * guard). Without `force`, a fresh reading is returned as is. Never throws:
 * a failure is stored and returned as status "error".
 */
export async function analyzeChart(id: string, opts: { force?: boolean } = {}): Promise<AnalyzeOutcome> {
  const running = inFlight.get(id);
  if (running) return running;
  const p = run(id, !!opts.force).finally(() => inFlight.delete(id));
  inFlight.set(id, p);
  return p;
}

async function run(id: string, force: boolean): Promise<AnalyzeOutcome> {
  const chart = getChart(id);
  if (!chart) return { status: "error", error: "no such chart", attempts: 0, stale: false, updatedAt: new Date().toISOString() };
  const current = getChartAnalysis(chart);
  if (!force && current.status === "ok" && !current.stale) return current;
  if (!hasChartAiKey()) return { ...current, skipped: "no-key" };
  const hash = chartHash(chart);
  if (chart.content.length > CHART_AI_MAX_CHARS) {
    saveRow(id, hash, "error", null, "too long to read");
    return getChartAnalysis(chart);
  }
  if (!takeChartAiAllowance(DAILY_CAP())) return { ...current, skipped: "allowance" };

  let raw: RawResult;
  try {
    raw = await callModel(chart);
  } catch (err) {
    console.error(`[charts ai] ${id}:`, err);
    saveRow(id, hash, "error", null, err instanceof Error ? err.message : String(err));
    return getChartAnalysis(chart);
  }
  const v = validateReading(raw);
  if (!v.ok) {
    saveRow(id, hash, "error", null, v.error);
    return getChartAnalysis(chart);
  }

  // The house layout. Re-read the chart: an edit may have landed while the model ran.
  const now = getChart(id);
  if (!now || chartHash(now) !== hash) return getChartAnalysis(now ?? chart);
  let rewritten = false;
  let rewriteRefused: string | undefined;
  const cand = typeof raw.standardized === "string" ? tidyWhitespace(raw.standardized) : "";
  const title = typeof raw.title === "string" && raw.title.trim() && raw.title.length <= 120 ? raw.title.trim() : now.title;
  const artist = typeof raw.artist === "string" && raw.artist.length <= 120 ? raw.artist.trim() || now.artist : now.artist;
  let next = now;
  if (cand && !sameText(cand, now.content)) {
    const g = guardStandardized(now.content, cand);
    if (g.ok) {
      next = applyRewrite(now, { title, artist, content: cand }, "house layout");
      rewritten = true;
    } else {
      rewriteRefused = g.error;
      console.warn(`[charts ai] ${id}: layout rewrite refused — ${g.error}`);
    }
  }
  if (!rewritten && (title !== now.title || (artist ?? null) !== (now.artist ?? null))) {
    next = applyRewrite(now, { title, artist, content: now.content }, "tidied title");
  }
  saveRow(id, chartHash(next), "ok", v.reading, rewriteRefused ? `layout kept: ${rewriteRefused}` : null);
  return { ...getChartAnalysis(next), rewritten, rewriteRefused };
}

/** Replace a chart's text, keeping the old one in chart_versions. */
function applyRewrite(c: Chart, to: { title: string; artist: string | null; content: string }, reason: string): Chart {
  const db = getDb();
  const ts = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`INSERT INTO chart_versions (id, chart_id, title, artist, content, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      randomUUID(), c.id, c.title, c.artist, c.content, reason, ts,
    );
    db.prepare(`UPDATE charts SET title = ?, artist = ?, content = ?, updated_at = ? WHERE id = ?`).run(to.title, to.artist || null, to.content, ts, c.id);
  })();
  return getChart(c.id)!;
}

export type ChartVersion = { id: string; title: string; artist: string | null; reason: string; createdAt: string };

export function listChartVersions(chartId: string): ChartVersion[] {
  return (
    getDb()
      .prepare(`SELECT id, title, artist, reason, created_at FROM chart_versions WHERE chart_id = ? ORDER BY created_at DESC`)
      .all(chartId) as { id: string; title: string; artist: string | null; reason: string; created_at: string }[]
  ).map((r) => ({ id: r.id, title: r.title, artist: r.artist, reason: r.reason, createdAt: r.created_at }));
}

/**
 * Put an earlier text back (the current one is kept as a version too). The
 * reading is marked fresh for the restored text with the layout rewrite
 * skipped, so the next tick doesn't simply rewrite it again.
 */
export function restoreChartVersion(chartId: string, versionId: string): Chart | null {
  const db = getDb();
  const v = db.prepare(`SELECT * FROM chart_versions WHERE id = ? AND chart_id = ?`).get(versionId, chartId) as
    | { title: string; artist: string | null; content: string }
    | undefined;
  const c = getChart(chartId);
  if (!v || !c) return null;
  const next = applyRewrite(c, v, "restored an earlier version");
  const prev = getChartAnalysis(c);
  if (prev.status === "ok") saveRow(chartId, chartHash(next), "ok", prev.reading, "layout kept: restored by hand");
  return next;
}

/** Fire-and-forget after a create or edit. */
export function analyzeSoon(id: string): void {
  if (!hasChartAiKey()) return;
  void analyzeChart(id).catch((err) => console.error(`[charts ai] ${id}:`, err));
}

let backfilling = false;

/**
 * Read every chart that has no fresh reading yet (the existing library on
 * first deploy, anything edited since), a few per poll cycle, one at a time.
 */
export async function backfillChartAnalyses(limit = 8): Promise<number> {
  if (backfilling || !hasChartAiKey()) return 0;
  backfilling = true;
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT c.id, c.title, c.artist, c.content, a.content_hash, a.status, a.attempts
         FROM charts c LEFT JOIN chart_analysis a ON a.chart_id = c.id ORDER BY c.created_at ASC`,
      )
      .all() as { id: string; title: string; artist: string | null; content: string; content_hash: string | null; status: string | null; attempts: number | null }[];
    let n = 0;
    for (const r of rows) {
      if (n >= limit) break;
      const fresh = r.content_hash === chartHash(r);
      if (fresh && r.status === "ok") continue;
      if (fresh && r.status === "error" && (r.attempts ?? 0) >= MAX_ATTEMPTS) continue;
      const out = await analyzeChart(r.id);
      n++;
      if (out.skipped) break; // out of today's allowance

    }
    if (n) console.log(`[charts ai] read ${n} chart(s)`);
    return n;
  } finally {
    backfilling = false;
  }
}
