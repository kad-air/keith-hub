"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_GATE, type AnalysisFrame, type GateSettings } from "@/lib/scale-hero/frames";
import { MicEngine, MicError, type MicErrorKind } from "./mic";

export type MicState = "idle" | "starting" | "running" | "error";

/**
 * One mic engine per page. `start` must be called from a tap. Frames are
 * delivered to `onFrames` (kept in a ref, so it can change every render).
 */
export function useMic(gate: GateSettings, onFrames: (f: AnalysisFrame[]) => void) {
  const engineRef = useRef<MicEngine | null>(null);
  const cbRef = useRef(onFrames);
  cbRef.current = onFrames;
  const [state, setState] = useState<MicState>("idle");
  const [error, setError] = useState<MicErrorKind | null>(null);

  useEffect(() => {
    engineRef.current?.setGate(gate);
  }, [gate]);

  const start = useCallback(async (ctx?: AudioContext) => {
    if (!engineRef.current) {
      engineRef.current = new MicEngine(gate ?? DEFAULT_GATE);
      engineRef.current.onFrames((f) => cbRef.current(f));
    }
    const engine = engineRef.current;
    engine.setGate(gate);
    setState("starting");
    setError(null);
    try {
      await engine.start(ctx);
      setState("running");
      return engine;
    } catch (err) {
      setState("error");
      setError(err instanceof MicError ? err.kind : "other");
      engine.stop();
      return null;
    }
    // gate read at call time on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gate]);

  const stop = useCallback(() => {
    engineRef.current?.stop();
    setState("idle");
  }, []);

  useEffect(() => () => engineRef.current?.close(), []);

  return { state, error, start, stop, engine: engineRef };
}
