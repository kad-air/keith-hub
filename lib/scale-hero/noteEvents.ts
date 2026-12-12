// Analysis frames → note events. Pure; runs in the pitch worker and in the
// build check (scripts/check-scale-hero.ts) against synthetic scale runs.
//
// A note starts in one of two ways:
//   - an ENERGY onset: the newest hop's level jumps `onsetRiseDb` over the
//     quietest hop of the last `riseLookbackSec` (a pluck, even on a string
//     that is already ringing), or
//   - a PITCH onset: a different pitch holds for the stability window while a
//     note is sounding (a hammer-on, a slide, a pluck too soft to jump), or a
//     voiced pitch appears out of silence.
// Either way it is only EMITTED once its pitch has been stable for
// `stableSec` (~45 ms), so a note event arrives ~60–70 ms after the pluck but
// carries the onset time of the pluck itself. All times are AudioContext
// seconds; latency correction is the consumer's job.
//
// Octave errors: frames an exact octave (±0.5 st) from the note's running
// median are folded onto it before the median is taken, so a frame that
// jumps to the 2nd harmonic neither moves the pitch nor starts a new note.

import type { AnalysisFrame } from "./frames.ts";
import { freqToMidi } from "./notes.ts";

export type NoteEvent = {
  id: number;
  /** Nearest MIDI note. */
  midi: number;
  /** Offset from `midi`, cents. */
  cents: number;
  /** When the note started, AudioContext seconds (NOT latency-corrected). */
  onsetTime: number;
  /** When the tracker was sure (onsetTime + ~stability window). */
  detectedAt: number;
  /** Mean MPM clarity of the frames that established it, 0..1. */
  confidence: number;
  source: "energy" | "pitch";
};

export type TrackerEvent =
  | { type: "note"; note: NoteEvent }
  | { type: "end"; id: number; t: number };

export type TrackerOptions = {
  sampleRate: number;
  windowSize: number;
  hop: number;
  /** Seconds of stable pitch before a note is emitted. */
  stableSec?: number;
  /** Max spread (semitones) of the stable frames. */
  stableSpread?: number;
  /** A stable pitch further than this (semitones) from any note is a blend
   *  of two ringing strings, not a note. */
  maxOffNote?: number;
  /** Energy rise that counts as a pluck, dB. */
  onsetRiseDb?: number;
  /** High-frequency flux rise that counts as a pluck, dB. */
  fluxRiseDb?: number;
  riseLookbackSec?: number;
  /** No second energy onset within this of the last. */
  refractorySec?: number;
  /** A pitch onset to a note emitted within this long is treated as that
   *  string still ringing. */
  ringingSec?: number;
  /** A note ends after this long without a voiced frame. */
  releaseSec?: number;
  /** Give up on an onset that never settles on a pitch. */
  pendingTimeoutSec?: number;
};

type Pending = {
  onsetT: number;
  /** Ignore frames before this (their window still mostly holds the old note). */
  acceptFrom: number;
  ms: number[];
  cl: number[];
  source: "energy" | "pitch";
};

type Active = { id: number; midi: number; lastVoicedT: number; recent: number[] };

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/** Fold every value to the octave nearest `ref`. */
function fold(xs: number[], ref: number): number[] {
  return xs.map((m) => m + 12 * Math.round((ref - m) / 12));
}

export class NoteTracker {
  private readonly o: Required<TrackerOptions>;
  private readonly halfWin: number;
  private readonly hopSec: number;
  private readonly need: number;
  private recentDb: { t: number; db: number; flux: number }[] = [];
  private lastOnsetT = -Infinity;
  /** Edge trigger: the rise must fall back below half the threshold before
   *  another onset can fire, or one pluck would re-fire every refractory
   *  period while the lookback still holds the quiet before it. */
  private armed = true;
  private pending: Pending | null = null;
  private active: Active | null = null;
  private cand: { ms: number[]; cl: number[]; firstT: number } | null = null;
  private nextId = 1;
  private lastNote: { midi: number; t: number } | null = null;
  private emitted: { midi: number; t: number }[] = [];
  /** The gate's level threshold, dBFS; set from the analyser's gate. */
  levelFloorDb = -52;

  constructor(opts: TrackerOptions) {
    this.o = {
      stableSec: 0.045,
      stableSpread: 0.4,
      maxOffNote: 0.35,
      onsetRiseDb: 7,
      fluxRiseDb: 6,
      riseLookbackSec: 0.06,
      refractorySec: 0.05,
      releaseSec: 0.08,
      ringingSec: 1.5,
      pendingTimeoutSec: 0.25,
      ...opts,
    };
    this.halfWin = opts.windowSize / 2 / opts.sampleRate;
    this.hopSec = opts.hop / opts.sampleRate;
    this.need = Math.max(3, Math.ceil(this.o.stableSec / this.hopSec));
  }

  push(frames: AnalysisFrame[]): TrackerEvent[] {
    const out: TrackerEvent[] = [];
    for (const f of frames) this.step(f, out);
    return out;
  }

  private startPending(onsetT: number, source: Pending["source"], acceptFrom: number): void {
    this.pending = { onsetT, acceptFrom, ms: [], cl: [], source };
  }

  private end(t: number, out: TrackerEvent[]): void {
    if (this.active) out.push({ type: "end", id: this.active.id, t });
    this.active = null;
    this.cand = null;
  }

  private emit(onsetT: number, ms: number[], cl: number[], source: Pending["source"], t: number, out: TrackerEvent[]): void {
    const ref = median(ms);
    let m = median(fold(ms, ref));
    // Melodic octave correction. With other strings ringing, MPM can lock on
    // to the blend's common period, one or two octaves below the new note
    // (measured on synthetic runs: G4 read as G2). A jump of more than an
    // octave from a note that ended moments ago is far likelier to be that
    // than a real leap, so fold it to the octave nearest the last note when
    // that lands within a fifth of it.
    const last = this.lastNote;
    if (last && onsetT - last.t < 0.6 && Math.abs(m - last.midi) > 12) {
      const k = Math.round((last.midi - m) / 12);
      const folded = m + 12 * k;
      if (Math.abs(folded - last.midi) <= 7) m = folded;
    }
    this.lastNote = { midi: m, t: onsetT };
    this.emitted.push({ midi: Math.round(m), t });
    while (this.emitted.length && t - this.emitted[0].t > this.o.ringingSec) this.emitted.shift();
    const midi = Math.round(m);
    const id = this.nextId++;
    out.push({
      type: "note",
      note: {
        id,
        midi,
        cents: Math.round((m - midi) * 1000) / 10,
        onsetTime: onsetT,
        detectedAt: t,
        confidence: cl.reduce((a, b) => a + b, 0) / cl.length,
        source,
      },
    });
    this.active = { id, midi: m, lastVoicedT: t, recent: fold(ms, ref).slice(-this.need) };
    this.cand = null;
  }

  /**
   * True when the last `need` values (octave-folded) agree AND sit near a
   * real note. Two strings ringing a tone apart read as a steady pitch halfway
   * between them; waiting until the older one fades costs a few ms, guessing
   * costs a wrong note.
   */
  private stable(ms: number[]): boolean {
    if (ms.length < this.need) return false;
    const tail = ms.slice(-this.need);
    const f = fold(tail, median(tail));
    if (Math.max(...f) - Math.min(...f) > this.o.stableSpread) return false;
    const m = median(f);
    return Math.abs(m - Math.round(m)) <= this.o.maxOffNote;
  }

  private step(f: AnalysisFrame, out: TrackerEvent[]): void {
    const o = this.o;
    const t = f.t;

    // 1. Energy onset.
    this.recentDb.push({ t, db: f.shortDb, flux: f.fluxDb });
    while (this.recentDb.length && this.recentDb[0].t < t - o.riseLookbackSec) this.recentDb.shift();
    let minDb = Infinity;
    let minFlux = Infinity;
    for (const r of this.recentDb) {
      if (r.db < minDb) minDb = r.db;
      if (r.flux < minFlux) minFlux = r.flux;
    }
    // Whichever rose more, in units of its own threshold.
    const rise =
      Math.max((f.shortDb - minDb) / o.onsetRiseDb, (f.fluxDb - minFlux) / o.fluxRiseDb) * o.onsetRiseDb;
    if (rise < o.onsetRiseDb / 2) this.armed = true;
    if (
      this.armed &&
      rise >= o.onsetRiseDb &&
      f.shortDb >= this.levelFloorDb &&
      t - this.lastOnsetT >= o.refractorySec
    ) {
      this.armed = false;
      // The rise happened somewhere in the newest hop; call it the middle.
      const onsetT = t - this.hopSec / 2;
      this.lastOnsetT = onsetT;
      this.end(onsetT, out);
      this.startPending(onsetT, "energy", onsetT + this.halfWin);
    }

    // 2. Pitch.
    if (f.voiced) {
      const fm = freqToMidi(f.freq);
      const p = this.pending;
      if (p) {
        if (t >= p.acceptFrom) {
          p.ms.push(fm);
          p.cl.push(f.clarity);
          if (this.stable(p.ms)) {
            const tail = p.ms.slice(-this.need);
            this.pending = null;
            this.emit(p.onsetT, tail, p.cl.slice(-this.need), p.source, t, out);
          }
        }
      } else if (this.active) {
        const a = this.active;
        const folded = fm + 12 * Math.round((a.midi - fm) / 12);
        if (Math.abs(folded - a.midi) <= 0.5) {
          a.lastVoicedT = t;
          a.recent.push(folded);
          if (a.recent.length > this.need * 2) a.recent.shift();
          a.midi = median(a.recent);
          this.cand = null;
        } else {
          // A different pitch while sounding: a new note once it holds.
          const c = this.cand;
          if (c && Math.abs(fold([fm], median(c.ms))[0] - median(c.ms)) <= o.stableSpread) {
            c.ms.push(fm);
            c.cl.push(f.clarity);
          } else {
            this.cand = { ms: [fm], cl: [f.clarity], firstT: t };
          }
          const cc = this.cand!;
          // A pitch we plucked moments ago is most likely that string still
          // ringing as the newer note fades, not a new note: a pitch onset
          // (no pluck) to it is ignored. Plucked repeats come through the
          // energy path and are unaffected.
          const candMidi = Math.round(median(fold(cc.ms, median(cc.ms))));
          // Pitch CLASS, because the blend of the fading note and a still-
          // ringing string often reads as their common period, an octave or
          // two below the ringing one (E4 fading over A4 reads A2), and the
          // melodic correction in emit() would fold it straight back up.
          const ringing = this.emitted.some(
            (e) => (((e.midi - candMidi) % 12) + 12) % 12 === 0 && t - e.t < o.ringingSec,
          );
          if (!ringing && this.stable(cc.ms)) {
            // The first frame showing the new pitch has it in ~half its window.
            const onsetT = cc.firstT - this.halfWin;
            this.end(onsetT, out);
            this.emit(onsetT, cc.ms.slice(-this.need), cc.cl.slice(-this.need), "pitch", t, out);
          }
        }
      } else {
        // A pitch out of silence with no pluck big enough to jump.
        this.startPending(t - this.halfWin, "pitch", t);
        this.pending!.ms.push(fm);
        this.pending!.cl.push(f.clarity);
      }
    }

    // 3. Timeouts and release.
    if (this.pending && t - this.pending.onsetT > o.pendingTimeoutSec) this.pending = null;
    if (this.active && !this.pending && t - this.active.lastVoicedT > o.releaseSec) {
      this.end(this.active.lastVoicedT, out);
    }
  }
}

/**
 * Input latency from a play-along: for each click, the nearest onset within
 * [-150, +400] ms; the median offset in ms. Null with fewer than five matches.
 * Includes everything between "the click was scheduled" and "the pluck was
 * detected" (output, reaction, input, detector), which is exactly what the
 * game needs to subtract, because the player plays to the same click there.
 */
export function latencyFromPlayAlong(
  clickTimes: number[],
  onsets: number[],
): { latencyMs: number; spreadMs: number; matched: number } | null {
  const offs: number[] = [];
  const used = new Set<number>();
  for (const c of clickTimes) {
    let best = -1;
    let bestD = Infinity;
    onsets.forEach((o, i) => {
      const d = o - c;
      if (used.has(i) || d < -0.15 || d > 0.4) return;
      if (Math.abs(d) < bestD) {
        bestD = Math.abs(d);
        best = i;
      }
    });
    if (best >= 0) {
      used.add(best);
      offs.push((onsets[best] - c) * 1000);
    }
  }
  if (offs.length < 5) return null;
  const med = median(offs);
  const spread = median(offs.map((x) => Math.abs(x - med)));
  return { latencyMs: Math.round(med), spreadMs: Math.round(spread), matched: offs.length };
}
