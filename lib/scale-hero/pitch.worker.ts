// The pitch worker: receives 512-sample blocks straight from the capture
// worklet (public/scale-hero/capture-worklet.js) over a MessagePort, runs the
// detector and the note tracker off the main thread, and posts frames + note
// events. Bundled by webpack via
// `new Worker(new URL("./pitch.worker.ts", import.meta.url))`.

import { FrameAnalyser, HOP, WINDOW, type GateSettings } from "./frames.ts";
import { NoteTracker } from "./noteEvents.ts";
import type { FromWorker, ToWorker } from "./protocol.ts";

let analyser: FrameAnalyser | null = null;
let tracker: NoteTracker | null = null;

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);
const levelFloor = (g: GateSettings) => g.noiseFloorDb + g.marginDb;

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === "init") {
    analyser = new FrameAnalyser(m.sampleRate, m.gate);
    tracker = new NoteTracker({ sampleRate: m.sampleRate, windowSize: WINDOW, hop: HOP });
    tracker.levelFloorDb = levelFloor(m.gate);
    m.port.onmessage = (ev: MessageEvent<{ frame: number; samples: Float32Array }>) => {
      if (!analyser || !tracker) return;
      try {
        const frames = analyser.push(ev.data.frame, ev.data.samples);
        if (!frames.length) return;
        const events = tracker.push(frames);
        // One message per block keeps the main thread's work bounded.
        post({ type: "frames", frames, events });
      } catch (err) {
        post({ type: "error", message: String(err) });
      }
    };
  } else if (m.type === "gate" && analyser) {
    analyser.gate = m.gate;
    if (tracker) tracker.levelFloorDb = levelFloor(m.gate);
  }
};
