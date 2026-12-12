// The pitch worker: receives 512-sample blocks straight from the capture
// worklet (public/scale-hero/capture-worklet.js) over a MessagePort and runs
// the detector off the main thread. Bundled by webpack via
// `new Worker(new URL("./pitch.worker.ts", import.meta.url))`.

import { FrameAnalyser, type AnalysisFrame } from "./frames.ts";
import type { FromWorker, ToWorker } from "./protocol.ts";

let analyser: FrameAnalyser | null = null;
let pending: AnalysisFrame[] = [];

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === "init") {
    analyser = new FrameAnalyser(m.sampleRate, m.gate);
    m.port.onmessage = (ev: MessageEvent<{ frame: number; samples: Float32Array }>) => {
      if (!analyser) return;
      try {
        const frames = analyser.push(ev.data.frame, ev.data.samples);
        if (frames.length) pending.push(...frames);
        // One message per block keeps the main thread's work bounded.
        if (pending.length) {
          post({ type: "frames", frames: pending });
          pending = [];
        }
      } catch (err) {
        post({ type: "error", message: String(err) });
      }
    };
  } else if (m.type === "gate" && analyser) {
    analyser.gate = m.gate;
  }
};
