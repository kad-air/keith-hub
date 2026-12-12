// Chord names → notes → guitar voicings, for the chord diagrams on a chart.
//
// Three jobs, all deterministic (no AI touches a fingering):
//   1. `parseChordName` reads a chart's chord symbol ("F#m7b5", "Cadd9",
//      "D/F#", "Bb", "A2") into a root, a quality and an optional bass note.
//   2. `voicingsFor` finds playable six-string shapes for it: the open chord
//      when there is one, then the movable E-, A- and C-shape forms up the
//      neck. Every voicing is checked note-for-note against the chord's tones
//      before it is returned, so a shape can never put a wrong note on a
//      diagram (`check:chords` sweeps every root × quality).
//   3. `chordDefinitionsIn` reads fingerings a chart writes out itself
//      ("Cadd9  x32033"), so a tab's own shape wins over ours.
//
// Pure, imports only roman.ts: build checks run it with plain node.

import { FLAT_NAMES, SHARP_NAMES } from "./roman.ts";

/** Standard tuning, low E … high e, as MIDI notes. */
export const STANDARD_TUNING = [40, 45, 50, 55, 59, 64];

export type ChordQualityId =
  | "maj" | "m" | "7" | "m7" | "maj7" | "sus2" | "sus4" | "7sus4" | "add9" | "madd9"
  | "6" | "m6" | "9" | "m9" | "maj9" | "dim" | "dim7" | "m7b5" | "aug" | "5" | "mmaj7";

/** Intervals above the root. The first three are what a voicing must contain (5ths may be dropped where marked). */
export const QUALITIES: Record<ChordQualityId, { tones: number[]; required: number[]; suffix: string }> = {
  maj: { tones: [0, 4, 7], required: [0, 4], suffix: "" },
  m: { tones: [0, 3, 7], required: [0, 3], suffix: "m" },
  "7": { tones: [0, 4, 7, 10], required: [0, 4, 10], suffix: "7" },
  m7: { tones: [0, 3, 7, 10], required: [0, 3, 10], suffix: "m7" },
  maj7: { tones: [0, 4, 7, 11], required: [0, 4, 11], suffix: "maj7" },
  sus2: { tones: [0, 2, 7], required: [0, 2, 7], suffix: "sus2" },
  sus4: { tones: [0, 5, 7], required: [0, 5, 7], suffix: "sus4" },
  "7sus4": { tones: [0, 5, 7, 10], required: [0, 5, 10], suffix: "7sus4" },
  add9: { tones: [0, 2, 4, 7], required: [0, 2, 4], suffix: "add9" },
  madd9: { tones: [0, 2, 3, 7], required: [0, 2, 3], suffix: "madd9" },
  "6": { tones: [0, 4, 7, 9], required: [0, 4, 9], suffix: "6" },
  m6: { tones: [0, 3, 7, 9], required: [0, 3, 9], suffix: "m6" },
  "9": { tones: [0, 2, 4, 7, 10], required: [0, 2, 4, 10], suffix: "9" },
  m9: { tones: [0, 2, 3, 7, 10], required: [0, 2, 3, 10], suffix: "m9" },
  maj9: { tones: [0, 2, 4, 7, 11], required: [0, 2, 4, 11], suffix: "maj9" },
  dim: { tones: [0, 3, 6], required: [0, 3, 6], suffix: "dim" },
  dim7: { tones: [0, 3, 6, 9], required: [0, 3, 6, 9], suffix: "dim7" },
  m7b5: { tones: [0, 3, 6, 10], required: [0, 3, 6, 10], suffix: "m7b5" },
  aug: { tones: [0, 4, 8], required: [0, 4, 8], suffix: "aug" },
  "5": { tones: [0, 7], required: [0, 7], suffix: "5" },
  mmaj7: { tones: [0, 3, 7, 11], required: [0, 3, 11], suffix: "m(maj7)" },
};

export type ParsedChord = {
  /** As written in the chart. */
  name: string;
  root: number;
  quality: ChordQualityId;
  /** Slash bass pitch class, when it differs from the root. */
  bass: number | null;
  /** True when the suffix wasn't recognised and was read as its plain triad. */
  approximate: boolean;
};

const NOTE_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function notePc(s: string): number | null {
  const m = s.match(/^([A-G])([#b♯♭]?)$/);
  if (!m) return null;
  let pc = NOTE_PC[m[1]];
  if (m[2] === "#" || m[2] === "♯") pc += 1;
  if (m[2] === "b" || m[2] === "♭") pc -= 1;
  return (pc + 12) % 12;
}

// Suffix spellings → quality. Order doesn't matter: the whole suffix is looked up.
const SUFFIX: Record<string, ChordQualityId> = {
  "": "maj", M: "maj", maj: "maj", major: "maj",
  m: "m", min: "m", mi: "m", "-": "m", minor: "m",
  "7": "7", dom7: "7",
  m7: "m7", min7: "m7", mi7: "m7", "-7": "m7",
  maj7: "maj7", M7: "maj7", Maj7: "maj7", "Δ": "maj7", "Δ7": "maj7", ma7: "maj7", j7: "maj7",
  sus2: "sus2", "2": "sus2",
  sus: "sus4", sus4: "sus4", "4": "sus4",
  "7sus4": "7sus4", "7sus": "7sus4", "7sus2": "7sus4",
  add9: "add9", add2: "add9", "add11": "maj", "(add9)": "add9",
  madd9: "madd9", "m(add9)": "madd9", madd2: "madd9", madd11: "m",
  "6": "6", maj6: "6", "69": "6", "6/9": "6",
  m6: "m6", min6: "m6",
  "9": "9", "11": "7sus4", "13": "7", "7b9": "7", "7#9": "7", "7#5": "7", "7b5": "7",
  m9: "m9", min9: "m9", m11: "m7", m13: "m7",
  maj9: "maj9", M9: "maj9", maj13: "maj7", maj11: "maj7",
  dim: "dim", "°": "dim",
  dim7: "dim7", "°7": "dim7",
  m7b5: "m7b5", "m7-5": "m7b5", "ø": "m7b5", "ø7": "m7b5", "m7(b5)": "m7b5",
  aug: "aug", "+": "aug", "#5": "aug", "(#5)": "aug",
  "5": "5",
  mmaj7: "mmaj7", "m(maj7)": "mmaj7", mM7: "mmaj7", "m/maj7": "mmaj7",
};

/** Read a chord symbol. Null when it isn't one (a lyric word, "N.C.", a bar line). */
export function parseChordName(raw: string): ParsedChord | null {
  const name = raw.trim();
  const m = name.match(/^([A-G][#b♯♭]?)([^/]*)(?:\/([A-G][#b♯♭]?))?$/);
  if (!m) return null;
  const root = notePc(m[1]);
  if (root === null) return null;
  const bassPc = m[3] ? notePc(m[3]) : null;
  const sfx = m[2].trim();
  let quality = SUFFIX[sfx];
  let approximate = false;
  if (!quality) {
    // Unknown extension: keep its triad (minor when it starts with m but not maj).
    // Only suffixes that start like a chord extension; "Chorus" and "Bridge" are words, not chords.
    if (!/^(?:maj|min|m|dim|aug|sus|add|M|[0-9]|[#b+°ø(Δ-])[a-zA-Z0-9#b+()°ø\-Δ]*$/.test(sfx)) return null;
    approximate = true;
    quality = /^(m(?!aj)|min|-)/.test(sfx) ? "m" : /^(dim|°|o)/.test(sfx) ? "dim" : /^(aug|\+)/.test(sfx) ? "aug" : "maj";
  }
  return { name, root, quality, bass: bassPc !== null && bassPc !== root ? bassPc : null, approximate };
}

/** Spell a pitch class with sharps or flats. */
export function pcName(pc: number, flats: boolean): string {
  return (flats ? FLAT_NAMES : SHARP_NAMES)[((pc % 12) + 12) % 12];
}

/** The chord's own spelling preference: a written flat keeps flats. */
export function prefersFlats(name: string): boolean {
  return /^[A-G](b|♭)/.test(name);
}

// ── Voicings ────────────────────────────────────────────────────────────────

export type Voicing = {
  /** Fret per string, low E … high e; -1 = not played, 0 = open. */
  frets: number[];
  /** Where it came from: "open", a movable shape name, or "chart" (written in the tab). */
  source: string;
};

// Open chords, by "root|quality" (root as pitch class). Every entry is checked by check:chords.
const OPEN: Record<string, string[]> = {
  "0|maj": ["x32010"], "0|maj7": ["x32000"], "0|7": ["x32310"], "0|add9": ["x32033"],
  "0|sus2": ["x30013"], "0|sus4": ["x33011"], "0|6": ["x32210"],
  "9|maj": ["x02220"], "9|m": ["x02210"], "9|7": ["x02020"], "9|m7": ["x02010"],
  "9|maj7": ["x02120"], "9|sus2": ["x02200"], "9|sus4": ["x02230"], "9|7sus4": ["x02030"],
  "9|6": ["x02222"], "9|m6": ["x02212"], "9|5": ["x022xx"], "9|add9": ["x02420"],
  "2|maj": ["xx0232"], "2|m": ["xx0231"], "2|7": ["xx0212"], "2|m7": ["xx0211"],
  "2|maj7": ["xx0222"], "2|sus2": ["xx0230"], "2|sus4": ["xx0233"], "2|6": ["xx0202"],
  "2|5": ["xx023x"], "2|7sus4": ["xx0213"],
  "4|maj": ["022100"], "4|m": ["022000"], "4|7": ["020100"], "4|m7": ["020000"],
  "4|maj7": ["021100"], "4|sus4": ["022200"], "4|7sus4": ["020200"], "4|5": ["022xxx"],
  "4|madd9": ["024000"], "4|add9": ["024100"], "4|6": ["022120"], "4|m6": ["022020"],
  "7|maj": ["320003"], "7|7": ["320001"], "7|maj7": ["320002"], "7|6": ["320000"],
  "7|sus4": ["330013"], "7|add9": ["320203"], "7|5": ["355xxx"],
  "5|maj7": ["xx3210"],
  "11|7": ["x21202"],
};

// Slash chords that have their own open shape.
const OPEN_SLASH: Record<string, string> = {
  "7|maj/11": "x20003", "0|maj/7": "332010", "2|maj/6": "200232", "0|maj/4": "032010",
  "9|m/7": "302210", "5|maj/0": "x33211", "7|maj/6": "2x0003", "9|maj/1": "x4222x",
  "2|maj/9": "x00232", "4|m/11": "x22000", "9|m/4": "002210", "2|m/5": "1x0231",
};

type Template = { name: string; rootString: number; rel: (number | null)[] };

// Movable shapes, frets relative to the root's fret on `rootString` (x = null).
const MOVABLE: Partial<Record<ChordQualityId, Template[]>> = {
  maj: [{ name: "E shape", rootString: 0, rel: [0, 2, 2, 1, 0, 0] }, { name: "A shape", rootString: 1, rel: [null, 0, 2, 2, 2, 0] }],
  m: [{ name: "Em shape", rootString: 0, rel: [0, 2, 2, 0, 0, 0] }, { name: "Am shape", rootString: 1, rel: [null, 0, 2, 2, 1, 0] }],
  "7": [{ name: "E7 shape", rootString: 0, rel: [0, 2, 0, 1, 0, 0] }, { name: "A7 shape", rootString: 1, rel: [null, 0, 2, 0, 2, 0] }],
  m7: [{ name: "Em7 shape", rootString: 0, rel: [0, 2, 0, 0, 0, 0] }, { name: "Am7 shape", rootString: 1, rel: [null, 0, 2, 0, 1, 0] }],
  maj7: [{ name: "A shape", rootString: 1, rel: [null, 0, 2, 1, 2, 0] }, { name: "E shape", rootString: 0, rel: [0, null, 1, 1, 0, null] }],
  sus2: [{ name: "A shape", rootString: 1, rel: [null, 0, 2, 2, 0, 0] }],
  sus4: [{ name: "E shape", rootString: 0, rel: [0, 2, 2, 2, 0, 0] }, { name: "A shape", rootString: 1, rel: [null, 0, 2, 2, 3, 0] }],
  "7sus4": [{ name: "E shape", rootString: 0, rel: [0, 2, 0, 2, 0, 0] }, { name: "A shape", rootString: 1, rel: [null, 0, 2, 0, 3, 0] }],
  add9: [{ name: "C shape", rootString: 1, rel: [null, 0, -1, -3, 0, 0] }, { name: "A shape", rootString: 1, rel: [null, 0, 2, 4, 2, 0] }],
  madd9: [{ name: "Am shape", rootString: 1, rel: [null, 0, 2, 4, 1, 0] }, { name: "Em shape", rootString: 0, rel: [0, 2, 4, 0, 0, 0] }],
  "6": [{ name: "A shape", rootString: 1, rel: [null, 0, 2, 2, 2, 2] }, { name: "E shape", rootString: 0, rel: [0, null, -1, 1, 0, null] }],
  m6: [{ name: "Am shape", rootString: 1, rel: [null, 0, 2, 2, 1, 2] }, { name: "Em shape", rootString: 0, rel: [0, null, -1, 0, 0, null] }],
  "9": [{ name: "C9 shape", rootString: 1, rel: [null, 0, -1, 0, 0, 0] }],
  m9: [{ name: "Am9 shape", rootString: 1, rel: [null, 0, -2, 0, 0, null] }],
  maj9: [{ name: "Cmaj9 shape", rootString: 1, rel: [null, 0, -1, 1, 0, null] }],
  dim: [{ name: "A shape", rootString: 1, rel: [null, 0, 1, 2, 1, null] }, { name: "E shape", rootString: 0, rel: [0, 1, 2, 0, null, null] }],
  dim7: [{ name: "A shape", rootString: 1, rel: [null, 0, 1, -1, 1, null] }, { name: "E shape", rootString: 0, rel: [0, null, -1, 0, -1, null] }],
  m7b5: [{ name: "A shape", rootString: 1, rel: [null, 0, 1, 0, 1, null] }, { name: "E shape", rootString: 0, rel: [0, null, 0, 0, -1, null] }],
  aug: [{ name: "A shape", rootString: 1, rel: [null, 0, -1, -2, -2, null] }, { name: "E shape", rootString: 0, rel: [0, null, 2, 1, 1, 0] }],
  "5": [{ name: "power chord", rootString: 0, rel: [0, 2, 2, null, null, null] }, { name: "power chord", rootString: 1, rel: [null, 0, 2, 2, null, null] }],
  mmaj7: [{ name: "Am shape", rootString: 1, rel: [null, 0, 2, 1, 1, 0] }],
};

export function parseFrets(s: string): number[] | null {
  const t = s.trim();
  // "x32010" (single digits) or "x-3-2-0-1-0" / "x 10 12 12 11 10" (separated).
  const parts = /[\s\-.,]/.test(t) ? t.split(/[\s\-.,]+/).filter(Boolean) : t.split("");
  if (parts.length !== 6) return null;
  const out: number[] = [];
  for (const p of parts) {
    if (/^[xX]$/.test(p)) out.push(-1);
    else if (/^\d{1,2}$/.test(p) && Number(p) <= 24) out.push(Number(p));
    else return null;
  }
  return out.some((f) => f >= 0) ? out : null;
}

export function fretsToString(frets: number[]): string {
  const sep = frets.some((f) => f > 9) ? "-" : "";
  return frets.map((f) => (f < 0 ? "x" : String(f))).join(sep);
}

/** Pitch classes a voicing sounds, by string. */
export function voicingPcs(frets: number[], tuning = STANDARD_TUNING): (number | null)[] {
  return frets.map((f, s) => (f < 0 ? null : (tuning[s] + f) % 12));
}

/** Lowest sounding pitch class. */
export function voicingBass(frets: number[], tuning = STANDARD_TUNING): number | null {
  for (let s = 0; s < 6; s++) if (frets[s] >= 0) return (tuning[s] + frets[s]) % 12;
  return null;
}

/** Hand span of the fretted notes (open strings don't count). */
export function voicingSpan(frets: number[]): number {
  const f = frets.filter((x) => x > 0);
  return f.length ? Math.max(...f) - Math.min(...f) : 0;
}

/** Does a voicing spell this chord: nothing outside it, everything it needs? */
export function voicingFits(c: ParsedChord, frets: number[], tuning = STANDARD_TUNING): boolean {
  const q = QUALITIES[c.quality];
  const allowed = new Set(q.tones.map((t) => (c.root + t) % 12));
  if (c.bass !== null) allowed.add(c.bass);
  const pcs = voicingPcs(frets, tuning).filter((p): p is number => p !== null);
  if (pcs.length < 2) return false;
  if (pcs.some((p) => !allowed.has(p))) return false;
  const have = new Set(pcs);
  if (!q.required.every((t) => have.has((c.root + t) % 12))) return false;
  if (c.bass !== null && voicingBass(frets, tuning) !== c.bass) return false;
  return true;
}

function fromTemplate(root: number, t: Template, tuning: number[]): number[][] {
  const out: number[][] = [];
  const open = tuning[t.rootString] % 12;
  const first = (root - open + 12) % 12;
  for (const rf of [first, first + 12]) {
    const frets = t.rel.map((r) => (r === null ? -1 : rf + r));
    if (frets.some((f) => f !== -1 && (f < 0 || f > 15))) continue;
    out.push(frets);
  }
  return out;
}

/** Put a slash bass under a voicing when a finger can reach it; null when it can't. */
function withBass(frets: number[], bass: number, tuning: number[]): number[] | null {
  const played = frets.map((f, s) => (f >= 0 ? s : -1)).filter((s) => s >= 0);
  const low = played[0];
  const fretted = frets.filter((f) => f > 0);
  const lo = fretted.length ? Math.min(...fretted) : 0;
  const hi = fretted.length ? Math.max(...fretted) : 3;
  for (let s = 0; s <= Math.min(low, 2); s++) {
    for (let f = 0; f <= Math.max(hi, 4); f++) {
      if ((tuning[s] + f) % 12 !== bass) continue;
      if (f > 0 && (Math.max(hi, f) - Math.min(lo || f, f) > 3)) continue;
      const out = frets.slice();
      for (let k = 0; k < s; k++) out[k] = -1;
      out[s] = f;
      return out;
    }
  }
  return null;
}

/** Fewer frets up the neck and a smaller stretch come first. */
function rank(frets: number[]): number {
  const fretted = frets.filter((f) => f > 0);
  const high = fretted.length ? Math.max(...fretted) : 0;
  const played = frets.filter((f) => f >= 0).length;
  return high * 10 + voicingSpan(frets) * 3 - played;
}

/**
 * Playable shapes for a chord, best first: the open chord, then movable
 * shapes up the neck. Each one passes `voicingFits`. Empty only for a chord
 * with no shape in the tables (rare; the diagram then says so).
 */
export function voicingsFor(c: ParsedChord, tuning = STANDARD_TUNING): Voicing[] {
  const out: Voicing[] = [];
  const seen = new Set<string>();
  const add = (frets: number[] | null, source: string) => {
    if (!frets) return;
    const k = frets.join(",");
    if (seen.has(k) || !voicingFits(c, frets, tuning) || voicingSpan(frets) > 4) return;
    seen.add(k);
    out.push({ frets, source });
  };
  const standard = tuning.every((n, i) => n === STANDARD_TUNING[i]);
  if (c.bass !== null && standard) {
    const s = OPEN_SLASH[`${c.root}|${c.quality}/${c.bass}`];
    if (s) add(parseFrets(s), "open");
  }
  const base: Voicing[] = [];
  if (standard) for (const s of OPEN[`${c.root}|${c.quality}`] ?? []) base.push({ frets: parseFrets(s)!, source: "open" });
  const moved: Voicing[] = [];
  for (const t of MOVABLE[c.quality] ?? []) for (const f of fromTemplate(c.root, t, tuning)) moved.push({ frets: f, source: t.name });
  moved.sort((a, b) => rank(a.frets) - rank(b.frets));
  for (const v of [...base, ...moved]) {
    if (c.bass === null) add(v.frets, v.source);
    else add(withBass(v.frets, c.bass, tuning), v.source);
  }
  return out;
}

// ── Chords the chart writes out itself ─────────────────────────────────────

/**
 * Fingerings a chart spells out, one per line: "Cadd9  x32033",
 * "Cadd9: x-3-2-0-3-3", "D/F# = 200232", "Em7 (022033)". Only kept when the
 * frets really spell the named chord, so a tab line like "A 002220" for an
 * A chord is trusted and a stray number isn't.
 */
const DEFINITION_RX = /^([A-G][^\s:=(]*)\s*[:=]?\s*\(?\s*((?:[xX\d]{6})|(?:[xX\d]{1,2}(?:[\s\-.,]+[xX\d]{1,2}){5}))\s*\)?\s*$/;

export function chordDefinitionsIn(content: string): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const line of content.replace(/\r\n?/g, "\n").split("\n")) {
    const m = line.trim().match(DEFINITION_RX);
    if (!m) continue;
    const c = parseChordName(m[1]);
    const frets = parseFrets(m[2]);
    if (!c || !frets || out.has(c.name)) continue;
    if (voicingFits({ ...c, bass: c.bass }, frets) || voicingFits({ ...c, bass: null }, frets)) out.set(c.name, frets);
  }
  return out;
}

// ── Chords used by a chart ─────────────────────────────────────────────────

const LINE_TOKEN_EXTRA = /^(?:\|{1,2}|:\|?|\|:|%|N\.?C\.?|[xX][0-9]+|-|–|\(|\))$/;

/**
 * Every chord symbol in a chart, in order of first appearance: chord lines
 * (a line whose every token reads as a chord) and inline [G] ChordPro marks.
 */
export function chordsInChart(content: string, isChordLine: (line: string) => boolean): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (tok: string) => {
    const t = tok.replace(/^\(|\)$/g, "");
    if (!t || LINE_TOKEN_EXTRA.test(t) || seen.has(t)) return;
    if (!parseChordName(t)) return;
    seen.add(t);
    out.push(t);
  };
  for (const line of content.replace(/\r\n?/g, "\n").split("\n")) {
    if (DEFINITION_RX.test(line.trim())) continue;
    for (const m of line.matchAll(/\[([A-G][^\]\s]{0,10})\]/g)) push(m[1]);
    if (isChordLine(line)) for (const tok of line.trim().split(/\s+/)) push(tok);
  }
  return out;
}

// ── Transposing ─────────────────────────────────────────────────────────────

/** A chord symbol moved by `semis`, spelled with flats or sharps. */
export function transposeChordName(name: string, semis: number, flats: boolean): string {
  const m = name.match(/^([A-G][#b♯♭]?)([^/]*)(?:\/([A-G][#b♯♭]?))?$/);
  if (!m) return name;
  const r = notePc(m[1]);
  if (r === null) return name;
  const b = m[3] ? notePc(m[3]) : null;
  const shift = (pc: number) => pcName(pc + semis, flats);
  return `${shift(r)}${m[2]}${b !== null ? `/${shift(b)}` : ""}`;
}
