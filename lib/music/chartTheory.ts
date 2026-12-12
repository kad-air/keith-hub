// Music theory for a chord chart: its key, Roman numerals for its chords,
// the shape a stored AI reading must have, and the links that open the
// practice tools on its progression.
//
// The AI (lib/chart-analysis.ts) supplies what needs judgement — the key a
// song is in, which loop is "the" progression, the feel. Everything that can
// be worked out is worked out here, so the numerals always agree with the
// chord names on the page and every link opens a progression the tools parse.
//
// Pure, imports only sibling modules with .ts specifiers: check:chords runs it.

import { KEY_NAMES, parseRoman } from "./roman.ts";
import { parseChordName, pcName, QUALITIES, transposeChordName, voicingsFor, type ChordQualityId, type ParsedChord } from "./chords.ts";

export type Mode = "major" | "minor";
export type SongKey = { tonic: number; mode: Mode };

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** Triad quality of each major-scale degree. */
const MAJOR_Q = ["maj", "min", "min", "maj", "maj", "min", "dim"] as const;

export type Triad = "maj" | "min" | "dim" | "aug";

export function triadOf(q: ChordQualityId): Triad {
  if (q === "dim" || q === "dim7" || q === "m7b5") return "dim";
  if (q === "aug") return "aug";
  if (q === "m" || q === "m7" || q === "m6" || q === "madd9" || q === "m9" || q === "mmaj7") return "min";
  return "maj";
}

/** Major key whose scale this key shares (a minor key's relative major). */
export function relativeMajor(k: SongKey): number {
  return k.mode === "minor" ? (k.tonic + 3) % 12 : k.tonic;
}

/** Is this chord's triad one the key's scale builds on its root? */
function diatonic(c: ParsedChord, majorTonic: number): boolean {
  const off = (c.root - majorTonic + 12) % 12;
  const i = MAJOR.indexOf(off);
  return i >= 0 && MAJOR_Q[i] === triadOf(c.quality);
}

/**
 * A best guess at the key from the chords alone, used until (or without) the
 * AI's reading: the major scale that the most chord occurrences sit in, with
 * the first and last chord deciding between a major key and its relative minor.
 */
export function estimateKey(sequence: string[]): SongKey | null {
  const chords = sequence.map(parseChordName).filter((c): c is ParsedChord => c !== null);
  if (!chords.length) return null;
  let best = -1;
  let bestScore = -Infinity;
  for (let t = 0; t < 12; t++) {
    let s = 0;
    for (const c of chords) s += diatonic(c, t) ? 2 : MAJOR.includes((c.root - t + 12) % 12) ? 0.3 : -1;
    const first = chords[0];
    const last = chords[chords.length - 1];
    // Ties go to the key whose I or vi starts or ends the song.
    for (const c of [first, last]) {
      if (c.root === t && triadOf(c.quality) === "maj") s += 1;
      if (c.root === (t + 9) % 12 && triadOf(c.quality) === "min") s += 0.9;
    }
    if (s > bestScore) {
      bestScore = s;
      best = t;
    }
  }
  const first = chords[0];
  const last = chords[chords.length - 1];
  const relMinor = (best + 9) % 12;
  const minorish = [first, last].filter((c) => c.root === relMinor && triadOf(c.quality) === "min").length;
  const majorish = [first, last].filter((c) => c.root === best && triadOf(c.quality) === "maj").length;
  return minorish > majorish ? { tonic: relMinor, mode: "minor" } : { tonic: best, mode: "major" };
}

const DEGREE = ["I", "bII", "II", "bIII", "III", "IV", "#IV", "V", "bVI", "VI", "bVII", "VII"];

/** Triad-only numeral of a chord against a tonic ("vi", "bVII", "ii°"), the form roman.ts parses. */
export function triadNumeral(c: ParsedChord, tonic: number): string {
  const d = DEGREE[(c.root - tonic + 12) % 12];
  const t = triadOf(c.quality);
  const m = d.match(/^([b#]?)(.*)$/)!;
  const body = t === "min" || t === "dim" ? m[2].toLowerCase() : m[2];
  return `${m[1]}${body}${t === "dim" ? "°" : t === "aug" ? "+" : ""}`;
}

/** Numeral for display, extension kept ("V7", "IVmaj7", "ii7", "I/3"). */
export function displayNumeral(c: ParsedChord, k: SongKey): string {
  const q = c.quality;
  const base = q === "m7b5" ? triadNumeral(c, k.tonic).replace("°", "") : triadNumeral(c, k.tonic);
  const ext =
    q === "maj" || q === "m" || q === "dim" || q === "aug" ? "" : q === "m7b5" ? "ø7" : q === "dim7" ? "7" : QUALITIES[q].suffix.replace(/^m(?!aj)/, "");
  const bass = c.bass !== null ? `/${pcName(c.bass, false)}` : "";
  return `${base}${ext}${bass}`;
}

export function keyName(k: SongKey): string {
  const flats = [5, 10, 3, 8, 1].includes(relativeMajor(k));
  return `${pcName(k.tonic, flats)} ${k.mode}`;
}

/** The tools' key menu spelling for a pitch class ("Bb", "F#"). */
export function toolKey(pc: number): string {
  return KEY_NAMES[((pc % 12) + 12) % 12];
}

// ── The AI's reading, as stored ─────────────────────────────────────────────

export type ChartSection = {
  name: string;
  chords: string[];
  /** Eight eighth-note cells of D (down), U (up) or - (rest/hold); null when it didn't venture one. */
  strum: string | null;
};

export type ChartReading = {
  key: SongKey;
  capo: number;
  tuning: string;
  bpm: number | null;
  timeSignature: string;
  feel: string;
  summary: string;
  /** The loop most of the song is built on, as chord names from the chart. */
  progression: string[];
  sections: ChartSection[];
  /** Upbeat-chop friendly (ska, reggae, rocksteady, some punk). */
  skaFit: boolean;
};

const NOTE_RX = /^[A-G][#b]?$/;
const notePc = (s: string): number | null => {
  const c = parseChordName(s);
  return c ? c.root : null;
};

/**
 * Check and tidy a reading straight off the model: anything malformed is
 * dropped or clamped; a reading with no usable key or progression is refused.
 */
export function validateReading(raw: unknown): { ok: true; reading: ChartReading } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "not an object" };
  const o = raw as Record<string, unknown>;
  const key = o.key as Record<string, unknown> | undefined;
  // A name from the model, or a pitch class from a stored reading.
  const t = key?.tonic;
  const tonic = typeof t === "number" && Number.isInteger(t) && t >= 0 && t < 12 ? t : typeof t === "string" && NOTE_RX.test(t.trim()) ? notePc(t.trim()) : null;
  if (tonic === null) return { ok: false, error: `bad key tonic ${JSON.stringify(t)}` };
  const mode: Mode = key?.mode === "minor" ? "minor" : "major";
  const chordList = (v: unknown, max: number): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && parseChordName(x.trim()) !== null).map((x) => x.trim()).slice(0, max) : [];
  const progression = chordList(o.progression, 12);
  if (!progression.length) return { ok: false, error: "no usable progression" };
  const sections: ChartSection[] = Array.isArray(o.sections)
    ? o.sections
        .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
        .map((s) => ({
          name: typeof s.name === "string" ? s.name.trim().slice(0, 40) : "",
          chords: chordList(s.chords, 16),
          strum: typeof s.strum === "string" && /^[DU-]{8}$/.test(s.strum.trim().toUpperCase()) ? s.strum.trim().toUpperCase() : null,
        }))
        .filter((s) => s.name && s.chords.length)
        .slice(0, 12)
    : [];
  const int = (v: unknown, lo: number, hi: number): number | null =>
    typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null;
  const str = (v: unknown, max: number, dflt: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : dflt);
  const ts = str(o.timeSignature, 8, "4/4");
  return {
    ok: true,
    reading: {
      key: { tonic, mode },
      capo: int(o.capo, 0, 12) ?? 0,
      tuning: str(o.tuning, 40, "Standard"),
      bpm: int(o.bpm, 40, 240),
      timeSignature: /^\d{1,2}\/\d{1,2}$/.test(ts) ? ts : "4/4",
      feel: str(o.feel, 120, ""),
      summary: str(o.summary, 400, ""),
      progression,
      sections,
      skaFit: o.skaFit === true,
    },
  };
}

// ── Links into the practice tools ──────────────────────────────────────────

export type PracticeLink = { tool: "triads" | "jam" | "ska"; label: string; blurb: string; href: string };

/**
 * The progression as the tools read it: triad numerals against the RELATIVE
 * MAJOR, because every tool's key menu and scale boxes are major-key based
 * (a minor song's chords and notes are its relative major's). Consecutive
 * repeats are folded; null when a chord can't be named.
 */
export function toolProgression(progression: string[], key: SongKey): { numerals: string; key: string } | null {
  const tonic = relativeMajor(key);
  const nums: string[] = [];
  for (const name of progression) {
    const c = parseChordName(name);
    if (!c) return null;
    const n = triadNumeral(c, tonic);
    if (nums[nums.length - 1] !== n) nums.push(n);
  }
  if (nums.length > 1 && nums[0] === nums[nums.length - 1]) nums.pop();
  const numerals = nums.join(" ");
  if (!parseRoman(numerals)) return null;
  return { numerals, key: toolKey(tonic) };
}

export function practiceLinks(r: Pick<ChartReading, "progression" | "key" | "bpm" | "skaFit">): PracticeLink[] {
  const tp = toolProgression(r.progression, r.key);
  if (!tp) return [];
  const q = (extra: Record<string, string> = {}) => new URLSearchParams({ p: tp.numerals, key: tp.key, ...extra }).toString();
  const links: PracticeLink[] = [
    {
      tool: "triads",
      label: "Triads",
      blurb: "Play the changes as small triad shapes",
      href: `/practice/triads?${q()}`,
    },
    {
      tool: "jam",
      label: "Jam in Scale Hero",
      blurb: "Improvise over a backing track of this progression",
      href: `/practice/scale-hero/jam?${q(r.bpm ? { bpm: String(Math.min(200, Math.max(40, r.bpm))) } : {})}`,
    },
  ];
  // The ska page voices majors and minors only.
  const triads = parseRoman(tp.numerals)!;
  if (r.skaFit && triads.every((t) => t.q === "maj" || t.q === "min"))
    links.push({ tool: "ska", label: "Skank it", blurb: "Chop the changes on the upbeat", href: `/practice/ska?${q()}` });
  return links;
}

// ── Capo and transposition ──────────────────────────────────────────────────

/** Sharps or flats for chord names in this key (the flat-side keys spell with flats). */
export function flatsFor(k: SongKey): boolean {
  return [5, 10, 3, 8, 1].includes(relativeMajor(k));
}

export function shiftKey(k: SongKey, semis: number): SongKey {
  return { tonic: (((k.tonic + semis) % 12) + 12) % 12, mode: k.mode };
}

/** How friendly a chord is to play: 2 = an open chord, 1 = a shape within the first five frets, 0 = up the neck. */
export function chordEase(name: string): number {
  const c = parseChordName(name);
  if (!c) return 0;
  const v = voicingsFor(c)[0];
  if (!v) return 0;
  if (v.source === "open") return 2;
  const top = Math.max(0, ...v.frets);
  return top <= 5 ? 1 : 0;
}

export type CapoOption = { capo: number; shift: number; shapesKey: SongKey; ease: number };

/**
 * For a song that SOUNDS in `sounding`, every capo 0–7 and the chord shapes
 * it puts under the fingers (the chart's chords moved down by the capo),
 * scored by how many of those shapes are open chords. Best first; ties go to
 * the lower capo.
 */
export function capoOptions(chords: string[], written: SongKey, chartCapo: number, transpose: number): CapoOption[] {
  const out: CapoOption[] = [];
  for (let capo = 0; capo <= 7; capo++) {
    const shift = transpose + chartCapo - capo;
    const shapesKey = shiftKey(written, shift);
    const flats = flatsFor(shapesKey);
    const names = chords.map((n) => transposeChordName(n, shift, flats));
    const ease = names.length ? names.reduce((a, n) => a + chordEase(n), 0) / (2 * names.length) : 0;
    out.push({ capo, shift, shapesKey, ease });
  }
  return out.sort((a, b) => b.ease - a.ease || a.capo - b.capo);
}

// ── Tempo-paced scrolling ───────────────────────────────────────────────────

/**
 * Roughly how long the chart lasts when played: one bar per chord on the
 * page (the common way charts are written), at the reading's tempo. A guess
 * the player nudges, never a claim — the viewer says so.
 */
export function songSeconds(chordCount: number, bpm: number, timeSignature: string): number {
  const beats = Number(timeSignature.split("/")[0]) || 4;
  return Math.max(60, Math.min(900, (chordCount * beats * 60) / bpm));
}
