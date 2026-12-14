"use client";

// One playable chart: the highway, the HUD, the fretboard, Demo / Play, and
// the results. The level ladder (and free play) hand it a chart and settings
// and get the results back.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fretboard } from "@/components/fretboard/Fretboard";
import { ClickVolume } from "../ClickVolume";
import { setAudioSession } from "../clicks";
import { FRETBOARD_MAX_H, scrollGameIntoView } from "./fit";
import type { FretboardNote } from "@/components/fretboard/types";
import { gateFor } from "@/lib/scale-hero/frames";
import type { RunResults } from "@/lib/scale-hero/judge";
import type { TrackerEvent } from "@/lib/scale-hero/noteEvents";
import { noteLabel, pitchClass } from "@/lib/scale-hero/notes";
import type { ChartNote } from "@/lib/scale-hero/patterns";
import { buzzMiss } from "../haptics";
import { MicHelp } from "../MicHelp";
import { useWakeLock } from "../useWakeLock";
import { useMic } from "../useMic";
import { useScaleHeroSettings } from "../useSettings";
import { GameRun, type RunMode, type RunUpdate } from "./engine";
import { Highway } from "./Highway";
import { ResultsPanel } from "./ResultsPanel";

export type GameSpec = {
  chart: ChartNote[];
  bpm: number;
  okMs: number;
  exactOctave: boolean;
  /** Pitch class of the root, for the fretboard's root dots. */
  rootPc: number;
};

const REPEAT_KEY = "scale-hero:repeat:v1";

/** The best pass: highest accuracy, then score. */
function bestOf(passes: RunResults[]): RunResults | null {
  let best: RunResults | null = null;
  for (const p of passes) if (!best || p.accuracy > best.accuracy || (p.accuracy === best.accuracy && p.score > best.score)) best = p;
  return best;
}

export function GameView({
  spec,
  onFinish,
  allowDemo = true,
}: {
  spec: GameSpec;
  onFinish?: (r: RunResults, mode: RunMode) => void;
  allowDemo?: boolean;
}) {
  const [settings] = useScaleHeroSettings();
  const gate = useMemo(
    () => gateFor(settings.noiseFloorDb, settings.instrument),
    [settings.noiseFloorDb, settings.instrument],
  );
  const runRef = useRef<GameRun | null>(null);
  const [run, setRun] = useState<GameRun | null>(null);
  const [hud, setHud] = useState<RunUpdate | null>(null);
  const [results, setResults] = useState<{ r: RunResults; mode: RunMode } | null>(null);
  // Repeat: passes back to back until Stop; each pass judged and saved.
  const [repeat, setRepeat] = useState(false);
  const [passes, setPasses] = useState<RunResults[]>([]);
  useEffect(() => {
    setRepeat(window.localStorage.getItem(REPEAT_KEY) === "1");
  }, []);
  const toggleRepeat = (on: boolean) => {
    setRepeat(on);
    window.localStorage.setItem(REPEAT_KEY, on ? "1" : "0");
  };
  const [reduced, setReduced] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setReduced(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  }, []);

  const onEvents = useCallback((events: TrackerEvent[]) => runRef.current?.hear(events), []);
  const mic = useMic(gate, () => {}, onEvents);

  const stopRun = useCallback(() => {
    runRef.current?.stop();
    runRef.current = null;
    setRun(null);
  }, []);
  useEffect(() => () => runRef.current?.stop(), []);

  const begin = async (mode: RunMode) => {
    setResults(null);
    setPasses([]);
    scrollGameIntoView(rootRef.current);
    stopRun();
    let ctx: AudioContext | null = null;
    if (mode === "play") {
      const engine = mic.engine.current?.running ? mic.engine.current : await mic.start(ctxRef.current ?? undefined);
      ctx = engine?.ctx ?? null;
      if (!ctx) return;
    } else {
      // Playing only: full media volume, and audible with the silent switch on.
      if (!mic.engine.current?.running) setAudioSession("playback");
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      ctx = ctxRef.current ?? mic.engine.current?.ctx ?? new Ctor({ latencyHint: "interactive" });
      void ctx.resume();
    }
    ctxRef.current = ctx;
    const r = new GameRun(ctx, {
      chart: spec.chart,
      bpm: spec.bpm,
      okMs: spec.okMs,
      exactOctave: spec.exactOctave,
      mode,
      latencyMs: settings.latencyMs,
      clickVolume: settings.clickVolume,
      guitarVolume: settings.backingVolume,
      repeat: mode === "play" && repeat,
    });
    r.onUpdate((u) => {
      setHud(u);
      if (mode === "play" && u.last?.kind === "miss") buzzMiss();
    });
    r.onPass((res) => {
      setPasses((ps) => [...ps, res]);
      onFinish?.(res, mode);
    });
    r.onFinish((res) => {
      setResults({ r: res, mode });
      runRef.current = null;
      setRun(null);
      if (mode === "play") mic.stop();
      if (r.judges.length === 1) onFinish?.(res, mode); // a repeating run reported each pass already
    });
    runRef.current = r;
    setRun(r);
    setHud({ combo: 0, multiplier: 1, score: 0, next: 0, last: null, pass: 0 });
    r.start();
  };

  // Fretboard: the shape, the next note lit.
  const next = hud && run ? spec.chart[hud.next % spec.chart.length] : null;
  const fbNotes: FretboardNote[] = useMemo(() => {
    const seen = new Map<string, FretboardNote>();
    for (const n of spec.chart) {
      const k = `${n.string}:${n.fret}`;
      if (!seen.has(k))
        seen.set(k, {
          string: n.string,
          fret: n.fret,
          role: pitchClass(n.midi) === spec.rootPc ? "root" : "scale",
        });
    }
    if (next) seen.set(`${next.string}:${next.fret}`, { string: next.string, fret: next.fret, role: "chord", label: "●" });
    return [...seen.values()];
  }, [spec.chart, spec.rootPc, next]);
  const maxFret = Math.max(5, ...spec.chart.map((n) => n.fret)) + 2;

  const running = run !== null;
  useWakeLock(running);
  const last = hud?.last;
  const flash =
    last?.kind === "hit" ? last.grade : last?.kind === "miss" ? "miss" : last?.kind === "extra" ? `extra ${noteLabel(last.midi)}` : "";

  return (
    <div ref={rootRef} className="scroll-mt-[calc(4.5rem+env(safe-area-inset-top))]">
      <div className="mb-2 flex items-baseline justify-between font-mono text-xs text-cream-dim" aria-live="off">
        <span>
          {spec.bpm} bpm · {spec.chart.length} notes
        </span>
        {running && hud && (
          <span>
            <span className="text-cream">{hud.score}</span> · combo {hud.combo}
            {hud.multiplier > 1 && <span className="ml-1 text-cat-practice">×{hud.multiplier}</span>}
            <span className="ml-2 inline-block w-20 text-right uppercase tracking-kicker text-cream-dimmer">{flash}</span>
          </span>
        )}
      </div>
      <Highway run={run} orientation={settings.orientation} reducedMotion={reduced} />

      <div className="mt-3 flex flex-wrap gap-2">
        {!running ? (
          <>
            <button
              type="button"
              onClick={() => void begin("play")}
              disabled={mic.state === "starting"}
              className="rounded-md bg-cat-practice px-5 py-2 font-display text-base sm:text-lg text-ink disabled:opacity-60"
            >
              {mic.state === "starting" ? "Starting…" : results ? "Play again" : "Play"}
            </button>
            {allowDemo && (
              <button
                type="button"
                onClick={() => void begin("demo")}
                className="rounded-md border border-cat-practice/70 px-4 py-2 font-display text-base sm:text-lg text-cream"
              >
                Watch demo
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              stopRun();
              mic.stop();
              const best = bestOf(passes);
              if (best) setResults({ r: best, mode: "play" });
            }}
            className="rounded-md border border-rule/70 px-4 py-2 font-mono text-sm uppercase tracking-kicker text-cream-dim"
          >
            Stop
          </button>
        )}
        {!running && (
          <label className="flex items-center gap-1.5 self-center font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dim">
            <input
              type="checkbox"
              checked={repeat}
              onChange={(e) => toggleRepeat(e.target.checked)}
              className="accent-cat-practice"
            />
            Repeat
          </label>
        )}
        <ClickVolume />
      </div>
      {passes.length > 0 && (
        <p className="mt-2 font-mono text-xs text-cream-dim" aria-live="polite">
          {passes.length} {passes.length === 1 ? "pass" : "passes"} · last {passes[passes.length - 1].accuracy}% · best{" "}
          <span className="text-cream">{bestOf(passes)!.accuracy}%</span>
          {bestOf(passes)!.stars > 0 && <span className="ml-1 text-cat-practice">{"★".repeat(bestOf(passes)!.stars)}</span>}
          {running && " · keep going, Stop when you're done"}
        </p>
      )}
      {mic.error && <MicHelp kind={mic.error} />}
      {!settings.latencyAt && !running && (
        <p className="mt-2 text-xs text-cream-dimmer">
          Timing isn&apos;t calibrated yet; scores may read late. The Calibrate tab takes 15 seconds.
        </p>
      )}

      {results && passes.length > 1 && (
        <p className="mt-3 font-mono text-xs uppercase tracking-kicker text-cream-dimmer">Your best pass of {passes.length}</p>
      )}
      {results && <ResultsPanel results={results.r} demo={results.mode === "demo"} />}

      <div className="mt-4 overflow-x-auto">
        <Fretboard notes={fbNotes} frets={Math.min(18, maxFret)} ariaLabel="The shape on the fretboard" maxHeight={FRETBOARD_MAX_H} />
      </div>
    </div>
  );
}
