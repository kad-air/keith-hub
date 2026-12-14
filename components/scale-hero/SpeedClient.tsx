"use client";

// The speed ladder: loop one pattern, +4 bpm after every clean pass, until the
// second failed pass. The best clean tempo per pattern is kept with its
// history (Progress tab).

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buzzMiss } from "./haptics";
import { useWakeLock } from "./useWakeLock";
import { gateFor } from "@/lib/scale-hero/frames";
import type { TrackerEvent } from "@/lib/scale-hero/noteEvents";
import { chartFor, keyOf, labelOf, toQuery, type PatternParams } from "@/lib/scale-hero/patternParams";
import {
  afterPass,
  CLEAN_ACCURACY,
  CLEAN_MAX_MISSES,
  DEFAULT_STEP,
  FAILS_TO_END,
  startLadder,
  type LadderState,
} from "@/lib/scale-hero/speed";
import type { SpeedResult } from "@/lib/scale-hero/store";
import { GameRun } from "./game/engine";
import { Highway } from "./game/Highway";
import { MicHelp } from "./MicHelp";
import { saveSpeedSession } from "./runs";
import { ScaleHeroNav } from "./ScaleHeroNav";
import { useMic } from "./useMic";
import { useScaleHeroSettings } from "./useSettings";

export function SpeedClient({ pattern, backHref, backLabel }: { pattern: PatternParams; backHref: string; backLabel: string }) {
  const [settings] = useScaleHeroSettings();
  const gate = useMemo(() => gateFor(settings.noiseFloorDb, settings.instrument), [settings.noiseFloorDb, settings.instrument]);
  const chart = useMemo(() => chartFor(pattern), [pattern]);
  const key = keyOf(pattern);
  const label = labelOf(pattern);
  const [best, setBest] = useState<number | null>(null);
  const [startBpm, setStartBpm] = useState(pattern.bpm);
  const [ladder, setLadder] = useState<LadderState | null>(null);
  const [run, setRun] = useState<GameRun | null>(null);
  const [saved, setSaved] = useState<SpeedResult | "queued" | null>(null);
  const runRef = useRef<GameRun | null>(null);
  const ladderRef = useRef<LadderState | null>(null);
  const stopped = useRef(false);
  const startedAt = useRef<string[]>([]);

  useEffect(() => {
    fetch(`/api/scale-hero/speed?key=${encodeURIComponent(key)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setBest(j.best))
      .catch(() => {});
  }, [key]);

  const onEvents = useCallback((e: TrackerEvent[]) => runRef.current?.hear(e), []);
  const mic = useMic(gate, () => {}, onEvents);
  useEffect(() => () => runRef.current?.stop(), []);

  const finishSession = async (l: LadderState) => {
    mic.stop();
    runRef.current = null;
    setRun(null);
    if (!l.passes.length) return;
    const res = await saveSpeedSession({
      patternKey: key,
      label,
      pattern: pattern as unknown as Record<string, unknown>,
      passes: l.passes.map((p, i) => ({ bpm: p.bpm, accuracy: p.accuracy, misses: p.misses, playedAt: startedAt.current[i] })),
    });
    setSaved(res ?? "queued");
    if (res?.best) setBest(res.best);
  };

  const pass = (ctx: AudioContext, bpm: number) => {
    const r = new GameRun(ctx, {
      chart,
      bpm,
      okMs: pattern.okMs,
      exactOctave: pattern.exactOctave,
      mode: "play",
      latencyMs: settings.latencyMs,
      clickVolume: settings.clickVolume,
      guitarVolume: 0,
    });
    startedAt.current.push(new Date().toISOString());
    r.onUpdate((u) => u.last?.kind === "miss" && buzzMiss());
    r.onFinish((res) => {
      const next = afterPass(ladderRef.current!, res.accuracy, res.counts.miss);
      ladderRef.current = next;
      setLadder(next);
      if (next.over || stopped.current) void finishSession(next);
      else window.setTimeout(() => !stopped.current && pass(ctx, next.bpm), 400);
    });
    runRef.current = r;
    setRun(r);
    r.start();
  };

  const begin = async () => {
    setSaved(null);
    stopped.current = false;
    startedAt.current = [];
    const engine = mic.engine.current?.running ? mic.engine.current : await mic.start();
    const ctx = engine?.ctx;
    if (!ctx) return;
    const l = startLadder(startBpm);
    ladderRef.current = l;
    setLadder(l);
    pass(ctx, startBpm);
  };

  const stop = () => {
    stopped.current = true;
    runRef.current?.stop();
    const l = ladderRef.current;
    if (l) void finishSession({ ...l, over: true });
  };

  const running = run !== null;
  const last = ladder?.passes.at(-1);
  useWakeLock(running);

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">
        <Link href={backHref} className="hover:underline">{backLabel}</Link> · Speed ladder
      </p>
      <h1 className="font-display text-2xl text-cream">Speed ladder</h1>
      <p className="mt-1 text-sm text-cream-dim">{label}.</p>
      <p className="mt-1 text-sm text-cream-dim">
        Each clean pass ({CLEAN_ACCURACY}% or better, at most {CLEAN_MAX_MISSES} miss) adds {DEFAULT_STEP} bpm. It ends at
        the {FAILS_TO_END === 2 ? "second" : `${FAILS_TO_END}th`} pass that isn&apos;t clean.
      </p>
      <p className="mt-2 font-mono text-xs text-cream-dim">
        Best clean: <span className="text-cream">{best ? `${best} bpm` : "none yet"}</span>
      </p>

      <div className="mb-2 mt-4 flex items-baseline justify-between font-mono text-xs text-cream-dim">
        <span>
          {ladder ? (
            <>
              <span className="text-lg text-cream">{ladder.bpm} bpm</span> · pass {ladder.passes.length + (running ? 1 : 0)} · fails{" "}
              {ladder.fails}/{FAILS_TO_END}
            </>
          ) : (
            `${chart.length} notes a pass`
          )}
        </span>
        {last && (
          <span className={last.clean ? "text-cat-practice-scale" : "text-accent"}>
            last {last.bpm}: {last.accuracy}% {last.clean ? "clean" : "not clean"}
          </span>
        )}
      </div>
      <Highway run={run} orientation={settings.orientation} />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!running ? (
          <>
            <button
              type="button"
              onClick={() => void begin()}
              disabled={mic.state === "starting"}
              className="rounded-md bg-cat-practice px-5 py-2 font-display text-base sm:text-lg text-ink disabled:opacity-60"
            >
              {mic.state === "starting" ? "Starting…" : ladder ? "Climb again" : "Start climbing"}
            </button>
            <div className="flex items-center gap-1 font-mono text-xs text-cream-dim" role="group" aria-label="Starting tempo">
              <span className="mr-1">from</span>
              <button type="button" onClick={() => setStartBpm((b) => Math.max(30, b - 5))} className="rounded-sm border border-rule/60 px-2 py-1">
                −
              </button>
              <span className="w-16 text-center text-cream">{startBpm} bpm</span>
              <button type="button" onClick={() => setStartBpm((b) => Math.min(280, b + 5))} className="rounded-sm border border-rule/60 px-2 py-1">
                +
              </button>
              {best && best !== startBpm && (
                <button type="button" onClick={() => setStartBpm(Math.max(30, best - 12))} className="ml-1 underline">
                  near my best
                </button>
              )}
            </div>
          </>
        ) : (
          <button type="button" onClick={stop} className="rounded-md border border-rule/70 px-4 py-2 font-mono text-sm uppercase tracking-kicker text-cream-dim">
            Stop
          </button>
        )}
      </div>
      {mic.error && <MicHelp kind={mic.error} />}

      {ladder?.over && !running && (
        <section className="mt-4 rounded border border-rule/60 bg-ink-raised/30 p-4" aria-label="Speed ladder results" aria-live="polite">
          <p className="font-display text-3xl text-cream">{ladder.best ? `${ladder.best} bpm` : "No clean pass"}</p>
          <p className="mt-1 text-sm text-cream-dim">
            {saved === "queued"
              ? "Saved on this phone; it will sync when you're back online."
              : saved?.newBest
                ? `A new best${saved.previousBest ? `, up from ${saved.previousBest} bpm` : ""}.`
                : saved
                  ? "Saved."
                  : ""}
          </p>
          <ol className="mt-2 font-mono text-xs text-cream-dim">
            {ladder.passes.map((p, i) => (
              <li key={i}>
                {p.bpm} bpm · {p.accuracy}% · {p.misses} missed · {p.clean ? "clean" : "not clean"}
              </li>
            ))}
          </ol>
        </section>
      )}
      <p className="mt-6 text-xs text-cream-dimmer">
        <Link href={`/practice/scale-hero/free?${toQuery(pattern)}`} className="underline">Play this pattern in free play</Link>
      </p>
    </article>
  );
}
