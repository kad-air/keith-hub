// Backing tracks, as a schedule. Pure: given a progression (resolved chords),
// a tempo and how many times round, this says what sounds when — clicks, a
// bass line, chords — and which chord is under any moment. The client turns
// the schedule into sound (components/scale-hero/game/backingPlayer.ts); the
// judge reads `spans` to know the chord; the bleed filter reads `soundingAt`.
//
// Times are absolute AudioContext seconds. `start` is the first downbeat of
// the progression, after the one-bar count-in.

import type { ResolvedChord } from "../music/roman.ts";

export type BackingStyle = "pad" | "strum";

export type BackingOptions = {
  chords: ResolvedChord[];
  bpm: number;
  /** When the count-in starts. */
  at: number;
  beatsPerBar?: number;
  barsPerChord?: number;
  loops?: number;
  countInBars?: number;
  style?: BackingStyle;
};

export type ChordSpan = { index: number; chord: ResolvedChord; t0: number; t1: number; bar: number };
export type Click = { t: number; accent: boolean; countIn: boolean };
export type Voice = { midi: number; t: number; dur: number };
export type ChordHit = { midis: number[]; t: number; dur: number; strum: boolean };

export type Backing = {
  bpm: number;
  beat: number;
  beatsPerBar: number;
  barDur: number;
  /** First downbeat of the progression. */
  start: number;
  end: number;
  bars: number;
  spans: ChordSpan[];
  clicks: Click[];
  bass: Voice[];
  chordHits: ChordHit[];
};

/** Lowest MIDI note with pitch class `pc` at or above `lo`. */
export function atOrAbove(pc: number, lo: number): number {
  return lo + ((((pc - lo) % 12) + 12) % 12);
}

/** Close voicing of a chord between E3 (52) and E4 (64): one note per chord tone. */
export function voiceChord(pcs: number[]): number[] {
  return pcs.map((pc) => atOrAbove(pc, 52)).sort((a, b) => a - b);
}

/** Bass root: C2–B2 (36–47), audible on a phone and under the guitar. */
export function bassRoot(pc: number): number {
  return atOrAbove(pc, 36);
}

export function makeBacking(o: BackingOptions): Backing {
  const beatsPerBar = o.beatsPerBar ?? 4;
  const barsPerChord = o.barsPerChord ?? 1;
  const loops = Math.max(1, o.loops ?? 1);
  const countInBars = o.countInBars ?? 1;
  const style = o.style ?? "pad";
  const beat = 60 / o.bpm;
  const barDur = beat * beatsPerBar;
  const start = o.at + countInBars * barDur;
  const spans: ChordSpan[] = [];
  let bar = 0;
  for (let l = 0; l < loops; l++)
    o.chords.forEach((chord, index) => {
      const t0 = start + bar * barDur;
      spans.push({ index, chord, t0, t1: t0 + barsPerChord * barDur, bar });
      bar += barsPerChord;
    });
  const bars = bar;
  const end = start + bars * barDur;

  const clicks: Click[] = [];
  for (let b = 0; b < (countInBars + bars) * beatsPerBar; b++)
    clicks.push({ t: o.at + b * beat, accent: b % beatsPerBar === 0, countIn: b < countInBars * beatsPerBar });

  const bass: Voice[] = [];
  const chordHits: ChordHit[] = [];
  for (const s of spans) {
    const root = bassRoot(s.chord.root);
    const fifth = s.chord.pcs[2] !== undefined ? atOrAbove(s.chord.pcs[2], root) : root;
    const voicing = voiceChord(s.chord.pcs);
    for (let b = 0; b < barsPerChord; b++) {
      const t = s.t0 + b * barDur;
      // Root on 1, fifth on 3 (if the bar has a 3).
      const half = beatsPerBar >= 4 ? Math.floor(beatsPerBar / 2) : beatsPerBar;
      bass.push({ midi: root, t, dur: half * beat * 0.92 });
      if (half < beatsPerBar) bass.push({ midi: fifth, t: t + half * beat, dur: (beatsPerBar - half) * beat * 0.92 });
      if (style === "pad") chordHits.push({ midis: voicing, t, dur: barDur, strum: false });
      else
        for (let k = 0; k < beatsPerBar; k++)
          chordHits.push({ midis: voicing, t: t + k * beat, dur: beat * 0.95, strum: true });
    }
  }
  return { bpm: o.bpm, beat, beatsPerBar, barDur, start, end, bars, spans, clicks, bass, chordHits };
}

/** The chord span under time `t` (null in the count-in and after the end). */
export function spanAt(b: Backing, t: number): ChordSpan | null {
  if (t < b.start || t >= b.end) return null;
  const i = Math.floor((t - b.start) / b.barDur);
  // Spans can be longer than a bar; search from a near guess.
  for (const s of b.spans) if (t >= s.t0 && t < s.t1) return s;
  return b.spans[Math.min(i, b.spans.length - 1)] ?? null;
}

/**
 * Bleed: the backing coming out of the phone's speaker and back into its mic.
 * A sustained pad or bass note makes no new onset, so what the tracker can
 * mistake for the guitar is the ATTACK of a backing note. A heard note is
 * bleed when its onset lands within `BLEED_WINDOW` of a backing attack of the
 * same note (or an octave either way, the detector's usual slip on a bass
 * note). Off by default: a player who lands on the chord's own note on the
 * beat loses that note too, which is why it is a setting.
 */
export const BLEED_WINDOW: [number, number] = [-0.03, 0.15];

/** Every backing attack (bass and chord notes) as [time, midi]. */
export function attacks(b: Backing): [number, number][] {
  const out: [number, number][] = [];
  for (const v of b.bass) out.push([v.t, v.midi]);
  for (const h of b.chordHits) h.midis.forEach((m, i) => out.push([h.t + (h.strum ? i * STRUM_GAP : 0), m]));
  return out.sort((x, y) => x[0] - y[0]);
}

/** Seconds between strings in a strum. */
export const STRUM_GAP = 0.018;

export function isBleed(b: Backing, midi: number, t: number, atk = attacks(b)): boolean {
  for (const [at, m] of atk) {
    if (at > t - BLEED_WINDOW[0]) break;
    if (t - at > BLEED_WINDOW[1]) continue;
    const d = Math.abs(m - midi);
    if (d === 0 || d === 12 || d === 24) return true;
  }
  return false;
}
