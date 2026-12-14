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
};

export type Burst = { string: number; grade: Exclude<Grade, "miss">; at: number };

export type RunUpdate = {
  combo: number;
  multiplier: number;
  score: number;
  /** Index of the next chart note not yet judged (for the fretboard). */
  next: number;
  last: JudgeEvent | null;
};

const LOOKAHEAD = 0.15;
const TICK_MS = 25;

export class GameRun {
  readonly ctx: AudioContext;
  readonly cfg: RunConfig;
  readonly tl: Timeline;
  readonly notes: TimedNote[];
  readonly judge: Judge;
  bursts: Burst[] = [];
  /** Heard notes that hit nothing, for the highway: time and string-less pitch. */
  extras: { t: number; midi: number }[] = [];
  finished = false;
  private timer: number | null = null;
  private clickIdx = 0;
  private demoIdx = 0;
  private pluckIdx = 0;
  private listeners = new Set<(u: RunUpdate) => void>();
  private finishListeners = new Set<(r: RunResults) => void>();

  constructor(ctx: AudioContext, cfg: RunConfig) {
    this.ctx = ctx;
    this.cfg = cfg;
    this.tl = makeTimeline({ bpm: cfg.bpm, start: ctx.currentTime + 0.4, chartBeats: chartBeats(cfg.chart) });
    this.notes = timeChart(cfg.chart, this.tl);
    this.judge = new Judge(this.notes, { windows: windowsFor(cfg.okMs), exactOctave: cfg.exactOctave });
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
      this.apply(this.judge.hear(e.note.midi, t, e.note.confidence));
    }
  }

  private apply(ev: JudgeEvent | null): void {
    if (ev?.kind === "hit") this.bursts.push({ string: this.notes[ev.index].string, grade: ev.grade, at: this.heardNow() });
    if (ev?.kind === "extra") this.extras.push({ t: ev.t, midi: ev.midi });
    if (this.bursts.length > 40) this.bursts.splice(0, this.bursts.length - 40);
    const u: RunUpdate = {
      combo: this.judge.combo,
      multiplier: this.judge.multiplier,
      score: this.judge.score,
      next: this.judge.results.findIndex((r) => r === null),
      last: ev,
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
        this.apply(this.judge.hear(n.midi, n.time));
      }
    } else {
      // A note's verdict can't arrive before its pluck has been stamped and
      // the tracker is sure (~70 ms), so windows close a little late.
      const misses = this.judge.tick(now - this.cfg.latencyMs / 1000 - 0.15);
      for (const m of misses) this.apply(m);
    }
    if (!this.finished && now > this.tl.end + this.judge.windows.ok + this.cfg.latencyMs / 1000 + 0.4) {
      this.finished = true;
      for (const m of this.judge.tick(Infinity)) this.apply(m);
      this.stop();
      const r = this.judge.summary();
      this.finishListeners.forEach((fn) => fn(r));
    }
  }
}
