// The house layout for a chord chart, and the guard that lets the AI apply it.
//
// The standard (what the AI is asked for, and what the guard measures):
//   - no title / artist / capo / "tabbed by" lines at the top — the page
//     shows those from the chart's own fields and the AI reading;
//   - every section starts with a header on its own line: [Intro], [Verse 1],
//     [Pre-Chorus], [Chorus], [Bridge], [Solo], [Interlude], [Outro]…,
//     with exactly one blank line before it;
//   - chords sit on their own line directly above the lyric they belong to,
//     aligned by spaces (inline [G] marks are moved above the line);
//   - an instrumental is a chord line on its own (bar lines allowed);
//   - spaces only, no tabs, no trailing spaces, no runs of blank lines.
//
// 🔴 The AI rewrite is only ever applied when `guardStandardized` passes:
// the chord sequence (every chord, in order, repeats included) must be
// IDENTICAL, and the lyric words must be the original's words in the
// original order with nothing added or changed — only junk lines (ads,
// "Tabbed by", ratings) may go, and not many of them. A rewrite that moved,
// renamed, dropped or invented a single chord or word is refused and the
// chart keeps its text.
//
// Pure, imports only sibling modules: check:chords runs it.

import { isChordLine } from "../chord-wrap.ts";
import { chordDefinitionsIn, parseChordName, transposeChordName } from "./chords.ts";

/** A fingering line ("Cadd9  x32033"): free to move, so left out of the chord sequence. */
const isDefinition = (line: string) => chordDefinitionsIn(line).size > 0;

/** Safe tidying that needs no judgement: line endings, tabs, trailing spaces, blank runs. */
export function tidyWhitespace(content: string): string {
  const lines = content
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\t/g, "    ").replace(/\s+$/, ""));
  const out: string[] = [];
  for (const l of lines) {
    if (l === "" && (out.length === 0 || out[out.length - 1] === "")) continue;
    out.push(l);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n") + "\n";
}

const HEADER_RX = /^\s*\[[^\]]{1,40}\]\s*$/;

export function isSectionHeader(line: string): boolean {
  return HEADER_RX.test(line) && !parseChordName(line.trim().slice(1, -1));
}

/** Every chord in reading order, repeats included: chord-line tokens and inline [X] marks. */
export function chordSequence(content: string): string[] {
  const out: string[] = [];
  for (const line of content.replace(/\r\n?/g, "\n").split("\n")) {
    if (isSectionHeader(line) || isDefinition(line)) continue;
    if (isChordLine(line)) {
      for (const t of line.trim().split(/\s+/)) if (parseChordName(t)) out.push(t);
      continue;
    }
    for (const m of line.matchAll(/\[([^\]\s]{1,12})\]/g)) if (parseChordName(m[1])) out.push(m[1]);
  }
  return out;
}

/** Lyric / text words in order, folded for comparison; chord lines, headers and inline marks left out. */
export function lyricWords(content: string): string[] {
  const out: string[] = [];
  for (const line of content.replace(/\r\n?/g, "\n").split("\n")) {
    if (isSectionHeader(line) || isChordLine(line) || isDefinition(line)) continue;
    const text = line.replace(/\[[^\]\s]{1,12}\]/g, "");
    for (const w of text.toLowerCase().split(/\s+/)) {
      const k = w.replace(/[^\p{L}\p{N}']/gu, "");
      if (k) out.push(k);
    }
  }
  return out;
}

/** Most of the original's words that a rewrite may drop as junk. */
export const MAX_DROPPED_SHARE = 0.12;

export type GuardResult = { ok: true; dropped: number } | { ok: false; error: string };

export function guardStandardized(original: string, candidate: string): GuardResult {
  if (!candidate.trim()) return { ok: false, error: "empty rewrite" };
  const a = chordSequence(original);
  const b = chordSequence(candidate);
  if (a.length !== b.length || a.some((c, i) => c !== b[i])) {
    const i = a.findIndex((c, j) => c !== b[j]);
    return { ok: false, error: `chord sequence changed at chord ${i < 0 ? Math.min(a.length, b.length) + 1 : i + 1} (${a[i] ?? "end"} → ${b[i] ?? "end"})` };
  }
  // The candidate's words must be a subsequence of the original's.
  const wa = lyricWords(original);
  const wb = lyricWords(candidate);
  let i = 0;
  for (const w of wb) {
    while (i < wa.length && wa[i] !== w) i++;
    if (i >= wa.length) return { ok: false, error: `word "${w}" isn't in the original (or moved)` };
    i++;
  }
  const dropped = wa.length - wb.length;
  if (dropped > Math.max(12, wa.length * MAX_DROPPED_SHARE)) return { ok: false, error: `dropped ${dropped} of ${wa.length} words` };
  for (const line of candidate.split("\n")) {
    if (/\t/.test(line)) return { ok: false, error: "tab characters" };
    if (/\s+$/.test(line)) return { ok: false, error: "trailing spaces" };
  }
  if (/\n\s*\n\s*\n/.test(candidate)) return { ok: false, error: "runs of blank lines" };
  return { ok: true, dropped };
}

/** Does the text follow the standard well enough to leave alone? Used to skip a rewrite that changes nothing. */
export function sameText(a: string, b: string): boolean {
  return tidyWhitespace(a) === tidyWhitespace(b);
}

// ── Transposing a whole chart ───────────────────────────────────────────────


/**
 * Move every chord in the text by `semis`, keeping each chord over the column
 * it started at. A longer name (Bb → B#… never; G → Ab, yes) pushes the
 * following chords right only as far as needed to keep one space between
 * them; a shorter one leaves them where they were. Fingering lines
 * ("Cadd9  x32033") are left alone: their frets belong to the old key.
 */
export function transposeChart(content: string, semis: number, flats: boolean): string {
  const s = ((semis % 12) + 12) % 12;
  if (s === 0) return content;
  return content
    .split("\n")
    .map((line) => {
      if (isSectionHeader(line) || isDefinition(line)) return line;
      if (isChordLine(line)) {
        let out = "";
        for (const m of line.matchAll(/\S+/g)) {
          const tok = m[0];
          const next = parseChordName(tok) ? transposeChordName(tok, s, flats) : tok;
          const col = Math.max(m.index!, out.length ? out.length + 1 : 0);
          out = out.padEnd(col, " ") + next;
        }
        return out;
      }
      return line.replace(/\[([^\]\s]{1,12})\]/g, (all, name: string) =>
        parseChordName(name) ? `[${transposeChordName(name, s, flats)}]` : all,
      );
    })
    .join("\n");
}
