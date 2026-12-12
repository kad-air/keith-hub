// The tuner's smoothing: the median pitch of the voiced frames in the last
// `windowSec`, so one octave-jumped or noisy frame never moves the needle.
// Pure; the build check drives it with synthetic strings.

import type { AnalysisFrame } from "./frames.ts";
import { freqToMidi } from "./notes.ts";

export type TunerReading = { midi: number; cents: number; freq: number; frames: number };

export class TunerSmoother {
  private buf: { t: number; m: number }[] = [];
  private readonly windowSec: number;
  private readonly minFrames: number;
  constructor(windowSec = 0.15, minFrames = 4) {
    this.windowSec = windowSec;
    this.minFrames = minFrames;
  }

  push(frames: AnalysisFrame[]): void {
    for (const f of frames) if (f.voiced) this.buf.push({ t: f.t, m: freqToMidi(f.freq) });
    const now = frames.length ? frames[frames.length - 1].t : 0;
    while (this.buf.length && this.buf[0].t < now - this.windowSec) this.buf.shift();
  }

  /** Current reading, or null when too few voiced frames are recent. */
  reading(): TunerReading | null {
    if (this.buf.length < this.minFrames) return null;
    const ms = this.buf.map((b) => b.m).sort((a, b) => a - b);
    let med = ms[ms.length >> 1];
    // Fold octave strays toward the median, then take the median again.
    const folded = ms.map((m) => m + 12 * Math.round((med - m) / 12)).sort((a, b) => a - b);
    med = folded[folded.length >> 1];
    const midi = Math.round(med);
    return { midi, cents: (med - midi) * 100, freq: 440 * 2 ** ((med - 69) / 12), frames: ms.length };
  }
}
