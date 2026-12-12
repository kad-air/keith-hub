"use client";

// One improvised run: the backing plays, the mic's notes become a note log on
// the progression's clock, and at the end the log is scored. Demo mode plays
// a solo that does what the tier asks, on the pluck synth, and logs it as
// heard — no mic.

import { attacks, isBleed, makeBacking, spanAt, type Backing, type ChordSpan } from "@/lib/scale-hero/backing";
import { NoteLog, chordsOf, demoSolo, scoreImprov, type ImprovResult, type ImprovSpec, type PlayedNote } from "@/lib/scale-hero/improv";
import type { TrackerEvent } from "@/lib/scale-hero/noteEvents";
import { BackingPlayer, type BackingMix } from "./backingPlayer";
import { schedulePluck } from "./synth";

export type ImprovConfig = {
  spec: ImprovSpec;
  mode: "demo" | "play";
  latencyMs: number;
  style: "pad" | "strum";
  mix: BackingMix;
  guitarVolume: number;
  bleedFilter: boolean;
};

export type ImprovUpdate = {
  /** Seconds since the first downbeat (heard time); negative in the count-in. */
  t: number;
  span: ChordSpan | null;
  next: ChordSpan | null;
  notes: PlayedNote[];
  bleedDropped: number;
};

const TICK_MS = 25;

export class ImprovRun {
  readonly ctx: AudioContext;
  readonly cfg: ImprovConfig;
  readonly backing: Backing;
  readonly log: NoteLog;
  private player: BackingPlayer;
  private atk: [number, number][];
  private demo: PlayedNote[] = [];
  private demoPluck = 0;
  private demoHeard = 0;
  private timer: number | null = null;
  private listeners = new Set<(u: ImprovUpdate) => void>();
  private finishListeners = new Set<(r: ImprovResult, notes: PlayedNote[]) => void>();
  bleedDropped = 0;
  finished = false;

  constructor(ctx: AudioContext, cfg: ImprovConfig) {
    this.ctx = ctx;
    this.cfg = cfg;
    this.backing = makeBacking({
      chords: chordsOf(cfg.spec),
      bpm: cfg.spec.bpm,
      at: ctx.currentTime + 0.4,
      barsPerChord: cfg.spec.barsPerChord,
      loops: cfg.spec.loops,
      beatsPerBar: cfg.spec.beatsPerBar,
      style: cfg.style,
    });
    this.atk = attacks(this.backing);
    this.log = new NoteLog(this.backing.start, cfg.mode === "play" ? cfg.latencyMs / 1000 : 0);
    this.player = new BackingPlayer(ctx, this.backing, cfg.mix);
    if (cfg.mode === "demo") this.demo = demoSolo(cfg.spec);
  }

  heardNow(): number {
    const c = this.ctx as AudioContext & { outputLatency?: number };
    return this.ctx.currentTime - (c.outputLatency ?? 0) - (c.baseLatency ?? 0);
  }

  setMix(mix: BackingMix): void {
    this.player.setMix(mix);
  }

  onUpdate(fn: (u: ImprovUpdate) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onFinish(fn: (r: ImprovResult, notes: PlayedNote[]) => void): () => void {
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
    this.player.stop();
  }

  hear(events: TrackerEvent[]): void {
    if (this.finished || this.cfg.mode !== "play") return;
    const lat = this.cfg.latencyMs / 1000;
    for (const e of events) {
      if (e.type === "end") {
        this.log.end(e.id, e.t);
        continue;
      }
      const t = e.note.onsetTime - lat;
      if (t < this.backing.start - 0.5) continue; // the count-in
      if (this.cfg.bleedFilter && isBleed(this.backing, e.note.midi, t, this.atk)) {
        this.bleedDropped++;
        continue;
      }
      this.log.start(e.note.id, e.note.midi, e.note.onsetTime);
    }
  }

  private tick(): void {
    const now = this.ctx.currentTime;
    this.player.tick();
    const start = this.backing.start;
    if (this.cfg.mode === "demo") {
      while (this.demoPluck < this.demo.length && start + this.demo[this.demoPluck].t < now + 0.15) {
        const n = this.demo[this.demoPluck++];
        if (start + n.t >= now - 0.01) schedulePluck(this.ctx, n.midi, start + n.t, { volume: this.cfg.guitarVolume, dur: n.d });
      }
      const heard = this.heardNow();
      while (this.demoHeard < this.demo.length && start + this.demo[this.demoHeard].t <= heard) {
        const n = this.demo[this.demoHeard++];
        this.log.notes.push({ ...n });
      }
    }
    const heard = this.heardNow();
    const span = spanAt(this.backing, Math.max(heard, start));
    const next = span ? (this.backing.spans[this.backing.spans.indexOf(span) + 1] ?? null) : (this.backing.spans[0] ?? null);
    const u: ImprovUpdate = {
      t: heard - start,
      span: heard >= start ? span : null,
      next,
      notes: this.log.snapshot(now),
      bleedDropped: this.bleedDropped,
    };
    this.listeners.forEach((fn) => fn(u));
    const lat = this.cfg.mode === "play" ? this.cfg.latencyMs / 1000 : 0;
    if (!this.finished && now > this.backing.end + lat + 0.6) {
      this.finished = true;
      this.stop();
      const notes = this.log.closeAll(this.backing.end + lat);
      const r = scoreImprov(this.cfg.spec, notes);
      this.finishListeners.forEach((fn) => fn(r, notes));
    }
  }
}
