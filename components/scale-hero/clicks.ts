"use client";

// Metronome clicks: the waveform from lib/scale-hero/click.ts, rendered once
// per AudioContext and played as a buffer.

import { clickPeak, renderClick } from "@/lib/scale-hero/click";

export type ClickOpts = { accent?: boolean; volume?: number; dest?: AudioNode };

const buffers = new WeakMap<BaseAudioContext, { accent: AudioBuffer; beat: AudioBuffer }>();

function clickBuffers(ctx: AudioContext) {
  let b = buffers.get(ctx);
  if (!b) {
    const make = (accent: boolean) => {
      const data = renderClick(ctx.sampleRate, accent);
      const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.getChannelData(0).set(data);
      return buf;
    };
    b = { accent: make(true), beat: make(false) };
    buffers.set(ctx, b);
  }
  return b;
}

/** Schedule one click at `when` (AudioContext seconds). */
export function scheduleClick(ctx: AudioContext, when: number, opts: ClickOpts = {}): void {
  const peak = clickPeak(opts.volume ?? 0.6, !!opts.accent);
  if (peak <= 0) return;
  const src = ctx.createBufferSource();
  src.buffer = opts.accent ? clickBuffers(ctx).accent : clickBuffers(ctx).beat;
  const g = ctx.createGain();
  g.gain.value = peak;
  src.connect(g);
  g.connect(opts.dest ?? ctx.destination);
  src.start(when);
}

type AudioSessionType = "auto" | "playback" | "transient" | "transient-solo" | "ambient" | "play-and-record";

/**
 * Tell Safari (iOS 17+) how this page uses audio; a no-op elsewhere.
 * "playback" when only playing (full media volume, and the click still sounds
 * with the ring/silent switch on); "play-and-record" right before the mic
 * opens, so iOS keeps output on the loudspeaker instead of treating the page
 * like a call.
 */
export function setAudioSession(type: AudioSessionType): void {
  const s = (navigator as unknown as { audioSession?: { type: AudioSessionType } }).audioSession;
  if (!s) return;
  try {
    if (s.type !== type) s.type = type;
  } catch {
    // An older Safari that knows the object but not the value: leave it.
  }
}
