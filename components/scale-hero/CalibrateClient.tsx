"use client";

// Latency calibration: play along with eight clicks; the median gap between
// each click and the pluck the tracker heard is the round trip the game has
// to take off every note (speaker, ears, hands, mic, detector). See
// docs/scale-hero.md, "Latency".

import { useCallback, useMemo, useRef, useState } from "react";
import { gateFor } from "@/lib/scale-hero/frames";
import { latencyFromPlayAlong, type TrackerEvent } from "@/lib/scale-hero/noteEvents";
import { scheduleClick } from "./clicks";
import { MicHelp } from "./MicHelp";
import { ScaleHeroNav } from "./ScaleHeroNav";
import { useMic } from "./useMic";
import { useScaleHeroSettings } from "./useSettings";

const BPM = 80;
const COUNT_IN = 4;
const CLICKS = 8;

type Phase = "idle" | "playing" | "done";
type Result = { latencyMs: number; spreadMs: number; matched: number } | null;

export function CalibrateClient() {
  const [settings, saveSettings] = useScaleHeroSettings();
  const gate = useMemo(
    () => gateFor(settings.noiseFloorDb, settings.instrument),
    [settings.noiseFloorDb, settings.instrument],
  );
  const onsets = useRef<number[]>([]);
  const listening = useRef(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [beat, setBeat] = useState<number | null>(null);
  const [heard, setHeard] = useState(0);
  const [result, setResult] = useState<Result>(null);
  const [saved, setSaved] = useState(false);
  const timers = useRef<number[]>([]);

  const onEvents = useCallback((events: TrackerEvent[]) => {
    if (!listening.current) return;
    for (const e of events) {
      if (e.type === "note") {
        onsets.current.push(e.note.onsetTime);
        setHeard((h) => h + 1);
      }
    }
  }, []);
  const mic = useMic(gate, () => {}, onEvents);

  const run = async () => {
    // From the tap: start (or reuse) the mic and its AudioContext.
    const engine = mic.engine.current?.running ? mic.engine.current : await mic.start();
    const ctx = engine?.ctx;
    if (!ctx) return;
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
    onsets.current = [];
    setHeard(0);
    setResult(null);
    setSaved(false);
    setPhase("playing");
    const gap = 60 / BPM;
    const t0 = ctx.currentTime + 0.6;
    const clickTimes: number[] = [];
    for (let i = 0; i < COUNT_IN + CLICKS; i++) {
      const when = t0 + i * gap;
      const counted = i >= COUNT_IN;
      scheduleClick(ctx, when, { accent: counted, volume: settings.clickVolume });
      if (counted) clickTimes.push(when);
      const ms = (when - ctx.currentTime) * 1000;
      timers.current.push(window.setTimeout(() => setBeat(i), Math.max(0, ms)));
    }
    // Listen from half a beat before the first counted click.
    const listenFrom = (t0 + (COUNT_IN - 0.5) * gap - ctx.currentTime) * 1000;
    timers.current.push(window.setTimeout(() => (listening.current = true), Math.max(0, listenFrom)));
    const endMs = (t0 + (COUNT_IN + CLICKS) * gap + 0.2 - ctx.currentTime) * 1000;
    timers.current.push(
      window.setTimeout(() => {
        listening.current = false;
        setBeat(null);
        setResult(latencyFromPlayAlong(clickTimes, onsets.current));
        setPhase("done");
      }, endMs),
    );
  };

  const counting = phase === "playing" && beat !== null && beat < COUNT_IN;
  const shown = beat === null ? null : beat < COUNT_IN ? COUNT_IN - beat : beat - COUNT_IN + 1;
  const uneven = result !== null && result.spreadMs > 35;

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <h1 className="font-display text-2xl text-cream">Calibrate timing</h1>
      <p className="mt-1 text-sm text-cream-dim">
        Phones hear a little late. Pluck any open string on each click, eight times, and Scale Hero
        learns how late, so a note played on the beat is scored on the beat.
      </p>
      <p className="mt-2 text-sm text-cream-dim">
        Count-in is four soft clicks, then pluck on the next eight. Play the way you&apos;ll play the
        game: same spot, same amp.
        {!settings.headphonesHintSeen && " Headphones help: the click can't leak into the mic."}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => void run()}
          disabled={phase === "playing" || mic.state === "starting"}
          className="rounded-md bg-cat-practice px-6 py-4 font-display text-xl text-ink disabled:opacity-60"
        >
          {phase === "playing" ? "Listening…" : phase === "done" ? "Again" : mic.state === "starting" ? "Starting…" : "Start"}
        </button>
        {phase === "playing" && (
          <div className="flex items-baseline gap-3" aria-live="polite">
            <span className={`font-display text-6xl leading-none ${counting ? "text-cream-dim" : "text-cat-practice"}`}>
              {shown ?? ""}
            </span>
            <span className="font-mono text-xs text-cream-dim">
              {counting ? "count-in" : `pluck · heard ${heard}`}
            </span>
          </div>
        )}
      </div>
      {mic.error && <MicHelp kind={mic.error} />}

      {phase === "done" && (
        <section className="mt-6 rounded border border-rule/60 bg-ink-raised/30 p-4" aria-live="polite">
          {result ? (
            <>
              <p className="font-display text-3xl text-cream">
                {result.latencyMs} ms
                <span className="ml-2 font-mono text-sm text-cream-dim">± {result.spreadMs} ms</span>
              </p>
              <p className="mt-1 text-sm text-cream-dim">
                Heard {result.matched} of {CLICKS} plucks.{" "}
                {uneven
                  ? "Those were uneven; try again, and keep the pluck small and right on the click."
                  : "That's steady enough to use."}
              </p>
              <button
                type="button"
                onClick={() => {
                  saveSettings({ latencyMs: result.latencyMs, latencyAt: new Date().toISOString(), headphonesHintSeen: true });
                  setSaved(true);
                }}
                disabled={saved}
                className="mt-3 rounded-sm border border-cat-practice/70 px-4 py-2 font-mono text-[0.75rem] uppercase tracking-kicker text-cream disabled:opacity-50"
              >
                {saved ? "Saved" : "Use this"}
              </button>
            </>
          ) : (
            <p className="text-sm text-cream-dim">
              Heard {heard} {heard === 1 ? "pluck" : "plucks"}, not enough to measure (it needs five on the
              clicks). Check the Tuner shows a note when you pluck, then try again.
            </p>
          )}
        </section>
      )}

      <section className="mt-10 border-t border-rule/50 pt-6 text-sm text-cream-dim">
        <p>
          Current: <span className="font-mono text-cream">{settings.latencyMs} ms</span>
          {settings.latencyAt ? ` · measured ${new Date(settings.latencyAt).toLocaleDateString()}` : " · not measured yet"}
        </p>
        <p className="mt-1">
          Re-measure if you switch between acoustic and the amp, or between headphones and the speaker.
        </p>
      </section>
    </article>
  );
}
