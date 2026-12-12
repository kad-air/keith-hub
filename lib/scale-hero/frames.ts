// The stream of analysis frames the pitch worker produces, and the gate that
// decides whether a frame counts as a played note. Pure.

import { PitchDetector, rmsToDb } from "./pitch.ts";

export type AnalysisFrame = {
  /** AudioContext time (s) of the END of the analysed window. */
  t: number;
  /** Hz, 0 when unvoiced. */
  freq: number;
  clarity: number;
  /** Window level, dBFS. */
  db: number;
  /** Level of just the newest hop, dBFS (sharper, for onsets). */
  hopDb: number;
  /** Passed the clarity and level gates. */
  voiced: boolean;
};

export type GateSettings = {
  /** Calibrated noise floor, dBFS. */
  noiseFloorDb: number;
  /** How far above the floor a frame must be, dB. */
  marginDb: number;
  /** Minimum MPM clarity. */
  minClarity: number;
};

export const DEFAULT_GATE: GateSettings = { noiseFloorDb: -60, marginDb: 8, minClarity: 0.8 };

/** Gate settings for a calibrated floor and instrument. */
export function gateFor(noiseFloorDb: number, instrument: "acoustic" | "electric"): GateSettings {
  return {
    ...DEFAULT_GATE,
    noiseFloorDb,
    // An amp is louder over its own hum; demand a little more headroom.
    marginDb: instrument === "electric" ? 10 : DEFAULT_GATE.marginDb,
  };
}

/**
 * Feeds sample blocks (each stamped with the AudioContext frame of its first
 * sample) and emits one AnalysisFrame per `hop` samples once a full window is
 * buffered. Used verbatim by the worker and by the build check, so the check
 * exercises the same framing the phone does.
 */
export class FrameAnalyser {
  readonly sampleRate: number;
  readonly windowSize: number;
  readonly hop: number;
  gate: GateSettings;
  private readonly det: PitchDetector;
  private readonly ring: Float32Array;
  private readonly linear: Float32Array;
  private write = 0;
  private filled = 0;
  private sinceHop = 0;
  private lastFrame = -1;

  constructor(sampleRate: number, gate: GateSettings = DEFAULT_GATE, windowSize = 2048, hop = 256) {
    this.sampleRate = sampleRate;
    this.windowSize = windowSize;
    this.hop = hop;
    this.gate = gate;
    this.det = new PitchDetector(sampleRate, windowSize);
    this.ring = new Float32Array(windowSize);
    this.linear = new Float32Array(windowSize);
  }

  /** Push a block; returns the frames it completed. */
  push(startFrame: number, samples: Float32Array): AnalysisFrame[] {
    const out: AnalysisFrame[] = [];
    const W = this.windowSize;
    // A gap (dropped block) restarts the window rather than splicing.
    if (this.lastFrame >= 0 && startFrame !== this.lastFrame + 1) {
      this.filled = 0;
      this.write = 0;
      this.sinceHop = 0;
    }
    for (let i = 0; i < samples.length; i++) {
      this.ring[this.write] = samples[i];
      this.write = this.write + 1 === W ? 0 : this.write + 1;
      if (this.filled < W) this.filled++;
      this.sinceHop++;
      if (this.filled === W && this.sinceHop >= this.hop) {
        this.sinceHop = 0;
        out.push(this.analyse((startFrame + i + 1) / this.sampleRate));
      }
    }
    this.lastFrame = startFrame + samples.length - 1;
    return out;
  }

  private analyse(t: number): AnalysisFrame {
    const W = this.windowSize;
    // Unroll the ring, oldest sample first.
    const lin = this.linear;
    lin.set(this.ring.subarray(this.write), 0);
    lin.set(this.ring.subarray(0, this.write), W - this.write);
    const p = this.det.detect(lin);
    let e = 0;
    for (let i = W - this.hop; i < W; i++) e += lin[i] * lin[i];
    const hopDb = rmsToDb(Math.sqrt(e / this.hop));
    const db = rmsToDb(p.rms);
    const g = this.gate;
    const voiced = p.freq > 0 && p.clarity >= g.minClarity && db >= g.noiseFloorDb + g.marginDb;
    return { t, freq: voiced ? p.freq : 0, clarity: p.clarity, db, hopDb, voiced };
  }
}
