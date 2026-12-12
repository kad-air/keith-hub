// Messages between the main thread and the pitch worker. Types only.

import type { AnalysisFrame, GateSettings } from "./frames.ts";

export type ToWorker =
  | { type: "init"; sampleRate: number; port: MessagePort; gate: GateSettings }
  | { type: "gate"; gate: GateSettings };

export type FromWorker =
  | { type: "frames"; frames: AnalysisFrame[] }
  | { type: "error"; message: string };
