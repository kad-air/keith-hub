"use client";

// One run of the game on the AudioContext clock: the clicks (count-in, then
// every beat), the judge, and in demo mode the guitar itself. React only
// starts it, listens for its updates and draws it; nothing here is React.
//
// Times: `ctx.currentTime` is when audio is being RENDERED; it is heard
// `outputLatency` later. The highway draws at the heard time, so a gem reaches
// the line as its click sounds. A heard note's onset minus the calibrated
// latency (which already includes the output side: it was measured against
// the same clicks) is compared with the note's scheduled time.

import { Judge, windowsFor, type Grade, type JudgeEvent, type RunResults, type TimedNote } from "@/lib/scale-hero/judge";
import type { ChartNote } from "@/lib/scale-hero/patterns";
import { chartBeats } from "@/lib/scale-hero/patterns";
import { makeTimeline, timeChart, type Timeline } from "@/lib/scale-hero/timeline";
import type { TrackerEvent } from "@/lib/scale-hero/noteEvents";
import { scheduleClick } from "../clicks";
import { schedulePluck } from "./synth";

export type RunMode = "demo" | "play";

export type RunConfig = {
  chart: ChartNote[];
  bpm: number;
  okMs: number;
  exactOctave: boolean;
  mode: RunMode;
  latencyMs: number;
  clickVolume: number;
  guitarVolume: number;
  /**
   * Play mode: roll straight into the next pass when one ends, no stop and no
   * new count-in; the click keeps going. Each pass is judged on its own and
   * reported through onPass. Runs until stopped (or MAX_PASSES).
   */
  repeat?: boolean;
};

/** A repeating run ends on its own after this many passes. */
export const MAX_PASSES = 100;

export type Burst = { string: number; grade: Exclude<Grade, "miss">; at: number };

export type RunUpdate = {
  combo: number;
  multiplier: number;
  score: number;
  /** Index of the next chart note not yet judged (for the fretboard). */
  next: number;
  last: JudgeEvent | null;
  /** Which pass this update is about (0 for a normal run). */
  pass: number;
};

const LOOKAHEAD = 0.15;
const TICK_MS = 25;

export class GameRun {
  readonly ctx: AudioContext;
  readonly cfg: RunConfig;
  readonly tl: Timeline;
  /** Every note of every pass, in time order (the highway draws these). */
  readonly notes: TimedNote[];
  /** One judge per pass; each sees only its own pass's notes. */
  readonly judges: Judge[];
  /** Notes in one pass. */
  readonly perPass: number;
  bursts: Burst[] = [];
  /** Heard notes that hit nothing, for the highway: time and string-less pitch. */
  extras: { t: number; midi: number }[] = [];
  finished = false;
  /** Passes reported so far. */
  passesDone = 0;
  private timer: number | null = null;
  private clickIdx = 0;
  private demoIdx = 0;
  private pluckIdx = 0;
  private listeners = new Set<(u: RunUpdate) => void>();
  private finishListeners = new Set<(r: RunResults) => void>();
  private passListeners = new Set<(r: RunResults, pass: number) => void>();

  constructor(ctx: AudioContext, cfg: RunConfig) {
    this.ctx = ctx;
    this.cfg = cfg;
    const passes = cfg.repeat && cfg.mode === "play" ? MAX_PASSES : 1;
    const cb = chartBeats(cfg.chart);
    this.tl = makeTimeline({ bpm: cfg.bpm, start: ctx.currentTime + 0.4, chartBeats: cb * passes });
    this.perPass = cfg.chart.length;
    this.notes = [];
    this.judges = [];
    const windows = windowsFor(cfg.okMs);
    for (let p = 0; p < passes; p++) {
      const pass = timeChart(
        cfg.chart.map((n) => ({ ...n, beat: n.beat + p * cb })),
        this.tl,
      );
      this.notes.push(...pass);
      this.judges.push(new Judge(pass, { windows, exactOctave: cfg.exactOctave }));
    }
  }

  /** The pass being played now (by the heard clock): the HUD's combo and score. */
  get judge(): Judge {
    return this.judges[this.passAt(this.heardNow())];
  }

  /** A note's verdict by its index in `notes`. */
  resultOf(i: number) {
    return this.judges[Math.floor(i / this.perPass)]?.results[i % this.perPass] ?? null;
  }

  private passFirst(p: number): number {
    return this.notes[p * this.perPass]?.time ?? Infinity;
  }

  private passLast(p: number): number {
    return this.notes[(p + 1) * this.perPass - 1]?.time ?? -Infinity;
  }

  /** The pass a time belongs to: the one whose span of notes it is nearest. */
  private passAt(t: number): number {
    const last = this.judges.length - 1;
    for (let p = 0; p < last; p++) {
      const gapStart = this.passLast(p);
      const gapEnd = this.passFirst(p + 1);
      if (t < (gapStart + gapEnd) / 2) return p;
    }
    return last;
  }

  /** The time the player is hearing now, on the context clock. */
  heardNow(): number {
    const c = this.ctx as AudioContext & { outputLatency?: number };
    return this.ctx.currentTime - (c.outputLatency ?? 0) - (c.baseLatency ?? 0);
  }

  onUpdate(fn: (u: RunUpdate) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onFinish(fn: (r: RunResults) => void): () => void {
    this.finishListeners.add(fn);
    return () => this.finishListeners.delete(fn);
  }

  /** Each finished pass of a repeating run (a normal run reports through onFinish). */
  onPass(fn: (r: RunResults, pass: number) => void): () => void {
    this.passListeners.add(fn);
    return () => this.passListeners.delete(fn);
  }

  start(): void {
    this.tick();
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  /** Note events from the mic (play mode). */
  hear(events: TrackerEvent[]): void {
    if (this.finished || this.cfg.mode !== "play") return;
    const lat = this.cfg.latencyMs / 1000;
    for (const e of events) {
      if (e.type !== "note") continue;
      const t = e.note.onsetTime - lat;
      if (t < this.tl.at(0) - 1) continue; // noise during the count-in
      const p = this.passAt(t);
      if (p < this.passesDone) continue; // that pass is already scored
      this.apply(p, this.judges[p].hear(e.note.midi, t, e.note.confidence));
    }
  }

  private apply(pass: number, ev: JudgeEvent | null): void {
    const base = pass * this.perPass;
    if (ev?.kind === "hit") this.bursts.push({ string: this.notes[base + ev.index].string, grade: ev.grade, at: this.heardNow() });
    if (ev?.kind === "extra") this.extras.push({ t: ev.t, midi: ev.midi });
    if (this.bursts.length > 40) this.bursts.splice(0, this.bursts.length - 40);
    const j = this.judges[pass];
    const nextIn = j.results.findIndex((r) => r === null);
    const u: RunUpdate = {
      combo: j.combo,
      multiplier: j.multiplier,
      score: j.score,
      next: nextIn < 0 ? (pass + 1) * this.perPass : base + nextIn,
      last: ev,
      pass,
    };
    this.listeners.forEach((fn) => fn(u));
  }

  private tick(): void {
    const now = this.ctx.currentTime;
    const { clicks } = this.tl;
    while (this.clickIdx < clicks.length && clicks[this.clickIdx].t < now + LOOKAHEAD) {
      const c = clicks[this.clickIdx++];
      if (c.t >= now - 0.01) scheduleClick(this.ctx, c.t, { accent: c.accent, volume: this.cfg.clickVolume });
    }
    if (this.cfg.mode === "demo") {
      // The guitar plays each note on time, and the demo "hears" it as the
      // gem reaches the line.
      while (this.pluckIdx < this.notes.length && this.notes[this.pluckIdx].time < now + LOOKAHEAD) {
        const n = this.notes[this.pluckIdx++];
        const nextSame = this.notes.slice(this.pluckIdx).find((m) => m.string === n.string);
        const dur = Math.min(1.2, (nextSame ? nextSame.time : n.time + 1.2) - n.time);
        if (n.time >= now - 0.01) schedulePluck(this.ctx, n.midi, n.time, { volume: this.cfg.guitarVolume, dur });
      }
      const heard = this.heardNow();
      while (this.demoIdx < this.notes.length && this.notes[this.demoIdx].time <= heard) {
        const n = this.notes[this.demoIdx++];
        this.apply(0, this.judges[0].hear(n.midi, n.time));
      }
    } else {
      // A note's verdict can't arrive before its pluck has been stamped and
      // the tracker is sure (~70 ms), so windows close a little late.
      const closeAt = now - this.cfg.latencyMs / 1000 - 0.15;
      const upTo = Math.min(this.judges.length - 1, this.passAt(closeAt) + 1);
      for (let p = this.passesDone; p <= upTo; p++) for (const m of this.judges[p].tick(closeAt)) this.apply(p, m);
    }
    // A pass is over once its last window has closed and the tracker caught up
    // (a normal run waits for its last bar to end, as before).
    const settle = this.judges[0].windows.ok + this.cfg.latencyMs / 1000 + 0.4;
    const n = this.judges.length;
    const passEnd = (p: number) => (n === 1 ? this.tl.end : this.passLast(p));
    while (!this.finished && this.passesDone < n && now > passEnd(this.passesDone) + settle) {
      const p = this.passesDone++;
      for (const m of this.judges[p].tick(Infinity)) this.apply(p, m);
      const r = this.judges[p].summary();
      if (n > 1) this.passListeners.forEach((fn) => fn(r, p));
      if (this.passesDone === n) this.finish(r);
    }
  }

  private finish(r: RunResults): void {
    this.finished = true;
    this.stop();
    this.finishListeners.forEach((fn) => fn(r));
  }
}
