// Fretboard notes: the pure engine behind /practice/notes.
//
// Two kinds of question, both about one (string, note) cell of the neck:
//   find — "Find G on the A string": tap a fret on that string, or play it
//          into the mic.
//   name — a dot on the neck: "What note is this?", pick it from twelve.
//
// Every answer updates that cell's record, and the next question is drawn
// with weights that favour the cells you miss, the ones you're slow on, and
// the ones you haven't seen. Nothing here touches the DOM, storage or the
// clock — `now` and the random source are passed in — so
// scripts/check-note-quiz.ts drives the real module with plain node.
//
// Imports NOTHING (the pages.ts lesson: a pure module that drags a
// dependency drags it into the client bundle too).

export type StringNum = 1 | 2 | 3 | 4 | 5 | 6;
export const STRINGS: readonly StringNum[] = [1, 2, 3, 4, 5, 6];

/** Standard tuning as MIDI, string 1 (high e) to 6 (low E). */
export const OPEN_MIDI: Record<StringNum, number> = { 1: 64, 2: 59, 3: 55, 4: 50, 5: 45, 6: 40 };

/** How strings are named in a question: "the A string", "the high e string". */
export const STRING_NAMES: Record<StringNum, string> = {
  1: "high e",
  2: "B",
  3: "G",
  4: "D",
  5: "A",
  6: "low E",
};

const SHARP = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const FLAT = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
export const NATURAL_PCS: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

export const pcOf = (midi: number): number => ((Math.round(midi) % 12) + 12) % 12;
export const isNatural = (pc: number): boolean => NATURAL_PCS.includes(pc);

/** "G", or "F♯ / G♭" for an accidental. */
export function pcLabel(pc: number): string {
  return isNatural(pc) ? SHARP[pc] : `${SHARP[pc]} / ${FLAT[pc]}`;
}
/** Short form for a button: "G", "F♯". */
export function pcShort(pc: number): string {
  return SHARP[pc];
}

export function midiAt(string: StringNum, fret: number): number {
  return OPEN_MIDI[string] + fret;
}

/** Every fret in [minFret, maxFret] on `string` where pitch class `pc` lands. */
export function fretsFor(string: StringNum, pc: number, minFret: number, maxFret: number): number[] {
  const out: number[] = [];
  for (let f = minFret; f <= maxFret; f++) if (pcOf(midiAt(string, f)) === pc) out.push(f);
  return out;
}

// ---------------------------------------------------------------- settings

export type QuizMode = "find" | "name" | "mix";

export type QuizSettings = {
  mode: QuizMode;
  /** Strings in play. Never empty. */
  strings: StringNum[];
  /** Neck window. minFret 0 includes open strings. */
  minFret: number;
  maxFret: number;
  /** Naturals only (no sharps or flats) — the beginner setting. */
  naturalsOnly: boolean;
};

export const DEFAULT_QUIZ: QuizSettings = {
  mode: "find",
  strings: [6, 5],
  minFret: 0,
  maxFret: 12,
  naturalsOnly: true,
};

/** Accept anything; return complete, sane settings. */
export function normalizeQuiz(raw: unknown): QuizSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_QUIZ;
  const mode: QuizMode = r.mode === "name" || r.mode === "mix" ? r.mode : "find";
  const strings = Array.isArray(r.strings)
    ? STRINGS.filter((s) => (r.strings as unknown[]).includes(s))
    : d.strings;
  const int = (v: unknown, lo: number, hi: number, def: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def;
  let minFret = int(r.minFret, 0, 22, d.minFret);
  let maxFret = int(r.maxFret, 0, 22, d.maxFret);
  if (maxFret < minFret) [minFret, maxFret] = [maxFret, minFret];
  return {
    mode,
    strings: strings.length ? strings : d.strings,
    minFret,
    maxFret,
    naturalsOnly: typeof r.naturalsOnly === "boolean" ? r.naturalsOnly : d.naturalsOnly,
  };
}

// ---------------------------------------------------------------- cells

/** One (string, pitch class) cell: "G on the A string". */
export type Cell = { string: StringNum; pc: number };
export const cellKey = (c: Cell): string => `${c.string}:${c.pc}`;

/** The cells the settings put in play: every note that lands inside the window on a chosen string. */
export function cellsInPlay(s: QuizSettings): Cell[] {
  const out: Cell[] = [];
  for (const string of s.strings) {
    for (let pc = 0; pc < 12; pc++) {
      if (s.naturalsOnly && !isNatural(pc)) continue;
      if (fretsFor(string, pc, s.minFret, s.maxFret).length) out.push({ string, pc });
    }
  }
  return out;
}

// ---------------------------------------------------------------- records

export type CellRecord = {
  /** Questions answered. */
  n: number;
  /** Answered right first time. */
  right: number;
  /** Current run of right-first-time answers. */
  streak: number;
  /** Recent accuracy, an exponential average (0..1). */
  acc: number;
  /** Recent time to a right answer, ms, exponential average; null until one. */
  ms: number | null;
  /** When last asked (epoch ms). */
  at: number;
};

export type QuizStats = {
  version: 1;
  cells: Record<string, CellRecord>;
  /** Total questions answered, all time. */
  total: number;
};

export const emptyStats = (): QuizStats => ({ version: 1, cells: {}, total: 0 });

/** Weight of the newest answer in the running averages. */
export const ALPHA = 0.3;
/** At or under this, an answer counts as quick. */
export const FAST_MS = 2500;
/** At or over this, an answer is as slow as it gets for mastery. */
export const SLOW_MS = 8000;

/**
 * Record one answer. `right` = right first time (a miss followed by the
 * right answer is still a miss — that's the honest reading of "knows it").
 * `ms` is the time from the question appearing to the right answer.
 */
export function recordAnswer(
  stats: QuizStats,
  cell: Cell,
  right: boolean,
  ms: number,
  now: number,
): QuizStats {
  const key = cellKey(cell);
  const prev = stats.cells[key];
  const hit = right ? 1 : 0;
  const rec: CellRecord = prev
    ? {
        n: prev.n + 1,
        right: prev.right + hit,
        streak: right ? prev.streak + 1 : 0,
        acc: prev.acc + ALPHA * (hit - prev.acc),
        ms: right ? (prev.ms === null ? ms : prev.ms + ALPHA * (ms - prev.ms)) : prev.ms,
        at: now,
      }
    : { n: 1, right: hit, streak: hit, acc: hit, ms: right ? ms : null, at: now };
  return { version: 1, cells: { ...stats.cells, [key]: rec }, total: stats.total + 1 };
}

/**
 * How well a cell is known, 0..1: recent accuracy times a speed factor
 * (1 at FAST_MS or quicker, 0.5 at SLOW_MS or slower), shrunk toward zero
 * while there are fewer than three answers so one lucky tap isn't "known".
 * null = never asked.
 */
export function mastery(rec: CellRecord | undefined): number | null {
  if (!rec || rec.n === 0) return null;
  const t = rec.ms === null ? SLOW_MS : rec.ms;
  const speed = 1 - 0.5 * Math.min(1, Math.max(0, (t - FAST_MS) / (SLOW_MS - FAST_MS)));
  const confidence = Math.min(1, rec.n / 3);
  return rec.acc * speed * confidence;
}

/** Everything in play, weakest first (never-asked cells count as weakest). */
export function weakest(stats: QuizStats, cells: Cell[]): { cell: Cell; m: number | null }[] {
  return cells
    .map((cell) => ({ cell, m: mastery(stats.cells[cellKey(cell)]) }))
    .sort((a, b) => (a.m ?? -1) - (b.m ?? -1) || a.cell.string - b.cell.string || a.cell.pc - b.cell.pc);
}

// ---------------------------------------------------------------- picking

/** A never-asked cell's weight: well above a known one, a bit above a shaky one. */
export const UNSEEN_WEIGHT = 3;

/**
 * Pick weight for a cell: (1 − mastery)² × 4 + 0.15, so a cell you know
 * still turns up now and then (0.15) while a cell you miss is asked many
 * times as often (up to 4.15). The last cell asked is excluded by the
 * caller, so the same question never comes twice in a row.
 */
export function weightOf(rec: CellRecord | undefined): number {
  const m = mastery(rec);
  if (m === null) return UNSEEN_WEIGHT;
  return (1 - m) ** 2 * 4 + 0.15;
}

export type Question =
  | { kind: "find"; cell: Cell; /** Every fret that answers it, inside the window. */ frets: number[] }
  | { kind: "name"; cell: Cell; /** The fret the dot sits on. */ fret: number };

/**
 * The next question. `rand` returns [0, 1). `last` is the previous
 * question's cell, skipped whenever anything else is in play.
 */
export function nextQuestion(
  stats: QuizStats,
  s: QuizSettings,
  rand: () => number,
  last: Cell | null = null,
): Question | null {
  let cells = cellsInPlay(s);
  if (!cells.length) return null;
  if (last && cells.length > 1) cells = cells.filter((c) => cellKey(c) !== cellKey(last));
  const weights = cells.map((c) => weightOf(stats.cells[cellKey(c)]));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  let i = 0;
  for (; i < cells.length - 1; i++) {
    r -= weights[i];
    if (r < 0) break;
  }
  const cell = cells[i];
  const frets = fretsFor(cell.string, cell.pc, s.minFret, s.maxFret);
  const kind = s.mode === "mix" ? (rand() < 0.5 ? "find" : "name") : s.mode;
  if (kind === "find") return { kind, cell, frets };
  return { kind, cell, fret: frets[Math.floor(rand() * frets.length) % frets.length] };
}

// ---------------------------------------------------------------- answers

/** A tap on a fret of the asked string. */
export function checkTap(q: Question & { kind: "find" }, fret: number): boolean {
  return pcOf(midiAt(q.cell.string, fret)) === q.cell.pc;
}

/** A pick from the twelve note buttons. */
export function checkName(q: Question & { kind: "name" }, pc: number): boolean {
  return pc === q.cell.pc;
}

export type HeardVerdict =
  /** The asked note, at a pitch that string can play inside the window. */
  | { verdict: "right"; fret: number }
  /** The right note name in an octave the asked string doesn't reach there. */
  | { verdict: "octave" }
  | { verdict: "wrong" };

/**
 * A note heard by the mic, as a MIDI number. Pitch alone can't tell which
 * string played it — G3 is the open G string AND the 10th fret of the A
 * string — so "right" means the exact pitch the asked string makes at one
 * of the answer frets. The right name an octave off ("you played the G on
 * the low E") is told apart from a wrong note, so the page can say so.
 */
export function judgeHeard(q: Question & { kind: "find" }, midi: number): HeardVerdict {
  const m = Math.round(midi);
  for (const f of q.frets) if (midiAt(q.cell.string, f) === m) return { verdict: "right", fret: f };
  return pcOf(m) === q.cell.pc ? { verdict: "octave" } : { verdict: "wrong" };
}

// ---------------------------------------------------------------- storage

const okRec = (v: unknown): v is CellRecord => {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x >= 0;
  return (
    num(r.n) && num(r.right) && num(r.streak) && num(r.acc) && (r.acc as number) <= 1 &&
    (r.ms === null || num(r.ms)) && num(r.at) && (r.right as number) <= (r.n as number)
  );
};
const KEY_RE = /^[1-6]:(?:[0-9]|1[01])$/;

/** Accept anything; keep only well-formed cells. */
export function normalizeStats(raw: unknown): QuizStats {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const cells: Record<string, CellRecord> = {};
  if (r.cells && typeof r.cells === "object") {
    for (const [k, v] of Object.entries(r.cells as Record<string, unknown>)) {
      if (KEY_RE.test(k) && okRec(v)) cells[k] = v;
    }
  }
  const total = typeof r.total === "number" && Number.isFinite(r.total) && r.total >= 0 ? Math.floor(r.total) : 0;
  return { version: 1, cells, total };
}

/**
 * Two copies (this phone's and the server's): per cell keep the one with
 * more answers, newer on a tie. Answers are only ever added, so the copy
 * with more of them has seen everything the other has, or near enough.
 */
export function mergeStats(a: QuizStats, b: QuizStats): QuizStats {
  const cells: Record<string, CellRecord> = { ...a.cells };
  for (const [k, rb] of Object.entries(b.cells)) {
    const ra = cells[k];
    if (!ra || rb.n > ra.n || (rb.n === ra.n && rb.at > ra.at)) cells[k] = rb;
  }
  return { version: 1, cells, total: Math.max(a.total, b.total) };
}

// ── Explore: the whole neck as a map ───────────────────────────────────────

/** Scientific pitch name: MIDI 60 is C4, the low E is E2, the high e open is E4. */
export function noteName(midi: number): string {
  const m = Math.round(midi);
  return `${SHARP[pcOf(m)]}${Math.floor(m / 12) - 1}`;
}

export type Position = { string: StringNum; fret: number; midi: number };

/** Every place a note name lives on the neck, frets 0..maxFret, low string first. */
export function positionsOf(pc: number, maxFret: number): Position[] {
  const out: Position[] = [];
  for (const s of [6, 5, 4, 3, 2, 1] as StringNum[]) {
    for (const f of fretsFor(s, pc, 0, maxFret)) out.push({ string: s, fret: f, midi: midiAt(s, f) });
  }
  return out;
}

/** Where else the exact same pitch is played (the same note, not just the same name). */
export function unisonsOf(string: StringNum, fret: number, maxFret: number): Position[] {
  const midi = midiAt(string, fret);
  return positionsOf(pcOf(midi), maxFret).filter((p) => p.midi === midi && p.string !== string);
}

/**
 * The octave shapes: the same note an octave up or down, two strings over.
 * From the low E or A it is two frets further up the neck; from the D or G it
 * is three, because the B string is tuned a fret lower than the rest. Only
 * partners inside 0..maxFret are returned, higher string first.
 */
export function octaveShapes(string: StringNum, fret: number, maxFret: number): Position[] {
  const midi = midiAt(string, fret);
  const out: Position[] = [];
  for (const [t, target] of [
    [string - 2, midi + 12],
    [string + 2, midi - 12],
  ] as const) {
    if (t < 1 || t > 6) continue;
    const s = t as StringNum;
    const f = target - OPEN_MIDI[s];
    if (f >= 0 && f <= maxFret) out.push({ string: s, fret: f, midi: target });
  }
  return out;
}
