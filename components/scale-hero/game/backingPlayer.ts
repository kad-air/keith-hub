"use client";

// Plays a backing schedule (lib/scale-hero/backing.ts) on the AudioContext:
// a synth bass, a pad or a strummed guitar, and the click, each on its own
// gain so volume and mutes change live. Everything is synthesised here; no
// samples, nothing fetched. Scheduled ~200 ms ahead from a timer, like the
// clicks, so a slow frame never makes it stumble.

import type { Backing } from "@/lib/scale-hero/backing";
import { STRUM_GAP } from "@/lib/scale-hero/backing";
import { scheduleClick } from "../clicks";
import { schedulePluck } from "./synth";

export type BackingMix = {
  volume: number;
  clickVolume: number;
  muteBass: boolean;
  muteChords: boolean;
  muteClick: boolean;
};

const LOOKAHEAD = 0.2;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export class BackingPlayer {
  readonly ctx: AudioContext;
  readonly b: Backing;
  private master: GainNode;
  private bassBus: GainNode;
  private chordBus: GainNode;
  private clickBus: GainNode;
  private iClick = 0;
  private iBass = 0;
  private iChord = 0;
  private sources: AudioScheduledSourceNode[] = [];
  private mix: BackingMix;

  constructor(ctx: AudioContext, b: Backing, mix: BackingMix) {
    this.ctx = ctx;
    this.b = b;
    this.mix = mix;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.bassBus = ctx.createGain();
    this.chordBus = ctx.createGain();
    this.clickBus = ctx.createGain();
    for (const g of [this.bassBus, this.chordBus]) g.connect(this.master);
    this.clickBus.connect(ctx.destination);
    this.setMix(mix);
  }

  setMix(mix: BackingMix): void {
    this.mix = mix;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(mix.volume, t, 0.03);
    this.bassBus.gain.setTargetAtTime(mix.muteBass ? 0 : 1, t, 0.03);
    this.chordBus.gain.setTargetAtTime(mix.muteChords ? 0 : 1, t, 0.03);
    this.clickBus.gain.setTargetAtTime(mix.muteClick ? 0 : 1, t, 0.03);
  }

  /** Schedule whatever falls inside the lookahead. Call every ~25 ms. */
  tick(): void {
    const now = this.ctx.currentTime;
    const horizon = now + LOOKAHEAD;
    const { clicks, bass, chordHits } = this.b;
    while (this.iClick < clicks.length && clicks[this.iClick].t < horizon) {
      const c = clicks[this.iClick++];
      // The count-in always clicks, so a muted click still counts you in.
      if (c.t >= now - 0.01)
        scheduleClick(this.ctx, c.t, { accent: c.accent, volume: this.mix.clickVolume, dest: c.countIn ? this.ctx.destination : this.clickBus });
    }
    while (this.iBass < bass.length && bass[this.iBass].t < horizon) {
      const v = bass[this.iBass++];
      if (v.t >= now - 0.01) this.bassNote(v.midi, v.t, v.dur);
    }
    while (this.iChord < chordHits.length && chordHits[this.iChord].t < horizon) {
      const h = chordHits[this.iChord++];
      if (h.t < now - 0.01) continue;
      if (h.strum)
        h.midis.forEach((m, i) =>
          schedulePluck(this.ctx, m, h.t + i * STRUM_GAP, { volume: 0.32, dur: h.dur, dest: this.chordBus }),
        );
      else this.pad(h.midis, h.t, h.dur);
    }
  }

  private bassNote(midi: number, t: number, dur: number): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = hz(midi);
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.value = hz(midi);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.25);
    g.gain.setValueAtTime(0.28, t + Math.max(0.26, dur - 0.08));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15);
    o.connect(lp);
    sub.connect(lp);
    lp.connect(g);
    g.connect(this.bassBus);
    for (const s of [o, sub]) {
      s.start(t);
      s.stop(t + dur + 0.2);
      this.track(s);
    }
  }

  private pad(midis: number[], t: number, dur: number): void {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1400;
    lp.Q.value = 0.3;
    const g = ctx.createGain();
    const peak = 0.07;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.09);
    g.gain.setValueAtTime(peak, t + Math.max(0.1, dur - 0.12));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);
    lp.connect(g);
    g.connect(this.chordBus);
    for (const m of midis)
      for (const detune of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = hz(m);
        o.detune.value = detune;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.3);
        this.track(o);
      }
  }

  private track(s: AudioScheduledSourceNode): void {
    this.sources.push(s);
    s.onended = () => {
      const i = this.sources.indexOf(s);
      if (i >= 0) this.sources.splice(i, 1);
    };
  }

  /** Silence everything now, including notes already scheduled. */
  stop(): void {
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0, t, 0.02);
    for (const s of this.sources) {
      try {
        s.stop(t + 0.1);
      } catch {}
    }
    this.sources = [];
    this.iClick = this.b.clicks.length;
    this.iBass = this.b.bass.length;
    this.iChord = this.b.chordHits.length;
    window.setTimeout(() => {
      try {
        this.master.disconnect();
        this.clickBus.disconnect();
      } catch {}
    }, 300);
  }
}
