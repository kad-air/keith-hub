"use client";

// Metronome clicks, synthesised. A short high blip (2.9 kHz, ~25 ms) on
// purpose: it sits far above the detector's 1.4 kHz ceiling, so a click that
// leaks from the speaker into the mic is never read as a note (the build check
// pins that), and its energy is gone before a pluck's onset window.

export type ClickOpts = { accent?: boolean; volume?: number; dest?: AudioNode };

/** Schedule one click at `when` (AudioContext seconds). */
export function scheduleClick(ctx: AudioContext, when: number, opts: ClickOpts = {}): void {
  const vol = Math.max(0, Math.min(1, opts.volume ?? 0.6)) * (opts.accent ? 1 : 0.55);
  if (vol <= 0) return;
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.value = opts.accent ? 3400 : 2900;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(vol, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.03);
  osc.connect(g);
  g.connect(opts.dest ?? ctx.destination);
  osc.start(when);
  osc.stop(when + 0.04);
}
