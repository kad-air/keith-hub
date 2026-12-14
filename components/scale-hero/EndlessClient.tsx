"use client";

// Endless: round after round of pentatonic boxes in random keys, until Stop.
// Each round names the next key and box, shows it on the fretboard, gives a
// moment to get the hand there, then counts in and scores it. A clean round
// can nudge the tempo up. Played rounds are saved as free-play runs, so they
// count toward the streak and show in Progress. Rules: lib/scale-hero/boxes.ts.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fretboard } from "@/components/fretboard/Fretboard";
import { ClickVolume } from "./ClickVolume";
import { setAudioSession } from "./clicks";
import { FRETBOARD_MAX_H, scrollGameIntoView } from "./game/fit";
import type { FretboardNote } from "@/components/fretboard/types";
import { KEY_NAMES, keyPc } from "@/lib/music/roman";
import {
  afterRound,
  BOX_NUMBERS,
  DEFAULT_ENDLESS,
  ENDLESS_MAX_BPM,
  endlessSummary,
  NATURAL_KEYS,
  normEndless,
  pickRound,
  roundChart,
  roundLabel,
  startEndless,
  type BoxScale,
  type EndlessOpts,
  type EndlessState,
  type Round,
} from "@/lib/scale-hero/boxes";
import { gateFor } from "@/lib/scale-hero/frames";
import type { TrackerEvent } from "@/lib/scale-hero/noteEvents";
import { pitchClass } from "@/lib/scale-hero/notes";
import type { PatternParams } from "@/lib/scale-hero/patternParams";
import { SCALES, type ChartNote, type Order } from "@/lib/scale-hero/patterns";
import { isClean } from "@/lib/scale-hero/speed";
import { GameRun, type RunMode } from "./game/engine";
import { Highway } from "./game/Highway";
import { buzzMiss } from "./haptics";
import { MicHelp } from "./MicHelp";
import { saveRun } from "./runs";
import { ScaleHeroNav } from "./ScaleHeroNav";
import { useMic } from "./useMic";
import { useScaleHeroSettings } from "./useSettings";
import { useWakeLock } from "./useWakeLock";

const LS_OPTS = "scale-hero:endless:v1";
const LS_BEST = "scale-hero:endless-best:v1";
/** Time to read the next round and move the hand, before its count-in. */
const GET_READY_MS = 2500;
/** A demo plays this many rounds and stops. */
const DEMO_ROUNDS = 2;

const SCALE_CHOICES: { v: BoxScale; label: string }[] = [
  { v: "minorPentatonic", label: "Minor pentatonic" },
  { v: "majorPentatonic", label: "Major pentatonic" },
  { v: "blues", label: "Blues" },
];
const KEY_SETS: { label: string; keys: string[] }[] = [
  { label: "All 12", keys: [...KEY_NAMES] },
  { label: "Naturals", keys: NATURAL_KEYS },
  { label: "Guitar keys", keys: ["E", "A", "D", "G", "C"] },
];
const ORDERS: { v: Order; label: string }[] = [
  { v: "updown", label: "Up and down" },
  { v: "downup", label: "Down and up" },
  { v: "up", label: "Up" },
  { v: "down", label: "Down" },
];
const WINDOWS = [
  { ms: 220, label: "Loose" },
  { ms: 180, label: "Easy" },
  { ms: 150, label: "Normal" },
  { ms: 100, label: "Tight" },
];

const chip = (on: boolean) =>
  `rounded-sm border px-2 py-1 font-mono text-xs ${on ? "border-cat-practice bg-cat-practice/20 text-cream" : "border-rule/60 text-cream-dim"}`;

function readOpts(): EndlessOpts {
  try {
    const raw = localStorage.getItem(LS_OPTS);
    return raw ? normEndless(JSON.parse(raw)) : DEFAULT_ENDLESS;
  } catch {
    return DEFAULT_ENDLESS;
  }
}

function toggle<T>(list: T[], v: T): T[] {
  const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  return next.length ? next : list; // never empty
}

type Phase = "idle" | "ready" | "playing";

export function EndlessClient() {
  const [settings] = useScaleHeroSettings();
  const gate = useMemo(
    () => gateFor(settings.noiseFloorDb, settings.instrument),
    [settings.noiseFloorDb, settings.instrument],
  );
  const [opts, setOpts] = useState<EndlessOpts>(DEFAULT_ENDLESS);
  const [allTimeBest, setAllTimeBest] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<RunMode>("play");
  const [round, setRound] = useState<Round | null>(null);
  const [chart, setChart] = useState<ChartNote[]>([]);
  const [state, setState] = useState<EndlessState | null>(null);
  const [run, setRun] = useState<GameRun | null>(null);
  const [next, setNext] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [saved, setSaved] = useState({ ok: 0, queued: 0 });

  const runRef = useRef<GameRun | null>(null);
  const gameRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<EndlessState | null>(null);
  const stopped = useRef(true);
  const timers = useRef<number[]>([]);
  const ctxRef = useRef<AudioContext | null>(null);
  const modeRef = useRef<RunMode>("play");

  useEffect(() => {
    setOpts(readOpts());
    setAllTimeBest(Number(localStorage.getItem(LS_BEST)) || 0);
  }, []);
  const update = (patch: Partial<EndlessOpts>) =>
    setOpts((o) => {
      const n = normEndless({ ...o, ...patch });
      try {
        localStorage.setItem(LS_OPTS, JSON.stringify(n));
      } catch {}
      return n;
    });

  const onEvents = useCallback(
    (e: TrackerEvent[]) => runRef.current?.hear(e),
    [],
  );
  const mic = useMic(gate, () => {}, onEvents);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  useEffect(
    () => () => {
      clearTimers();
      runRef.current?.stop();
    },
    [],
  );

  const end = useCallback(() => {
    stopped.current = true;
    clearTimers();
    runRef.current?.stop();
    runRef.current = null;
    setRun(null);
    setPhase("idle");
    mic.stop();
    const best = stateRef.current?.bestStreak ?? 0;
    if (
      modeRef.current === "play" &&
      best > (Number(localStorage.getItem(LS_BEST)) || 0)
    ) {
      try {
        localStorage.setItem(LS_BEST, String(best));
      } catch {}
      setAllTimeBest(best);
    }
  }, [mic]);

  const playRound = (ctx: AudioContext, r: Round, m: RunMode) => {
    const s = stateRef.current!;
    const c = roundChart(r, opts);
    setChart(c);
    setNext(0);
    setPhase("playing");
    const g = new GameRun(ctx, {
      chart: c,
      bpm: s.bpm,
      okMs: opts.okMs,
      exactOctave: true,
      mode: m,
      latencyMs: settings.latencyMs,
      clickVolume: settings.clickVolume,
      guitarVolume: m === "demo" ? settings.backingVolume : 0,
    });
    g.onUpdate((u) => {
      setNext(u.next);
      if (m === "play" && u.last?.kind === "miss") buzzMiss();
    });
    g.onFinish((res) => {
      const clean = isClean(res.accuracy, res.counts.miss);
      const ns = afterRound(
        stateRef.current!,
        r,
        res.accuracy,
        res.counts.miss,
        clean,
        opts.step,
      );
      stateRef.current = ns;
      setState(ns);
      runRef.current = null;
      setRun(null);
      if (m === "play") {
        const pattern: PatternParams = {
          key: r.key,
          scale: r.scale,
          lo: r.lo,
          hi: r.hi,
          fromRoot: false,
          order: opts.order,
          sequence: "straight",
          perBeat: opts.perBeat,
          bpm: s.bpm,
          okMs: opts.okMs,
          exactOctave: true,
        };
        void saveRun({
          kind: "free",
          levelId: null,
          pattern: { ...pattern, endless: true },
          bpm: s.bpm,
          okMs: opts.okMs,
          exactOctave: true,
          latencyMs: settings.latencyMs,
          results: res,
        }).then((ok) =>
          setSaved((v) =>
            ok ? { ...v, ok: v.ok + 1 } : { ...v, queued: v.queued + 1 },
          ),
        );
      }
      if (stopped.current) return;
      if (m === "demo" && ns.rounds.length >= DEMO_ROUNDS) {
        end();
        return;
      }
      queueRound(ctx, r, m);
    });
    runRef.current = g;
    setRun(g);
    g.start();
  };

  const queueRound = (ctx: AudioContext, prev: Round | null, m: RunMode) => {
    const r = pickRound(opts, prev);
    setRound(r);
    setChart(roundChart(r, opts));
    setNext(-1);
    setPhase("ready");
    const secs = Math.ceil(GET_READY_MS / 1000);
    setCountdown(secs);
    for (let k = 1; k < secs; k++)
      timers.current.push(
        window.setTimeout(() => setCountdown(secs - k), k * 1000),
      );
    timers.current.push(
      window.setTimeout(
        () => !stopped.current && playRound(ctx, r, m),
        GET_READY_MS,
      ),
    );
  };

  const begin = async (m: RunMode) => {
    clearTimers();
    scrollGameIntoView(gameRef.current);
    runRef.current?.stop();
    setSaved({ ok: 0, queued: 0 });
    setMode(m);
    modeRef.current = m;
    let ctx: AudioContext | null = null;
    if (m === "play") {
      const engine = mic.engine.current?.running
        ? mic.engine.current
        : await mic.start(ctxRef.current ?? undefined);
      ctx = engine?.ctx ?? null;
    } else {
      // Playing only: full media volume, and audible with the silent switch on.
      if (!mic.engine.current?.running) setAudioSession("playback");
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      ctx =
        ctxRef.current ??
        mic.engine.current?.ctx ??
        new Ctor({ latencyHint: "interactive" });
      void ctx.resume();
    }
    if (!ctx) return;
    ctxRef.current = ctx;
    stopped.current = false;
    const s = startEndless(opts);
    stateRef.current = s;
    setState(s);
    queueRound(ctx, null, m);
  };

  const active = phase !== "idle";
  useWakeLock(active);

  const fbNotes: FretboardNote[] = useMemo(() => {
    if (!round) return [];
    const root = keyPc(round.key);
    const seen = new Map<string, FretboardNote>();
    for (const n of chart) {
      const k = `${n.string}:${n.fret}`;
      if (!seen.has(k))
        seen.set(k, {
          string: n.string,
          fret: n.fret,
          role: pitchClass(n.midi) === root ? "root" : "scale",
        });
    }
    const nx = phase === "playing" && next >= 0 ? chart[next] : null;
    if (nx)
      seen.set(`${nx.string}:${nx.fret}`, {
        string: nx.string,
        fret: nx.fret,
        role: "chord",
        label: "●",
      });
    return [...seen.values()];
  }, [round, chart, next, phase]);
  const maxFret = Math.max(5, ...chart.map((n) => n.fret)) + 2;

  const sum = state ? endlessSummary(state) : null;
  const last = state?.rounds.at(-1);

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <h1 className="font-display text-2xl text-cream">Endless</h1>
      <p className="mt-1 text-sm text-cream-dim">
        Round after round in a random key and box. Each round tells you where to
        go, gives you a moment to get there, then counts you in. It keeps going
        until you press Stop.
      </p>

      {!active && (
        <section className="mt-4 space-y-3" aria-label="Endless settings">
          <div>
            <p className="mb-1 font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer">
              Scale
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SCALE_CHOICES.map((c) => (
                <button
                  key={c.v}
                  type="button"
                  aria-pressed={opts.scales.includes(c.v)}
                  className={chip(opts.scales.includes(c.v))}
                  onClick={() => update({ scales: toggle(opts.scales, c.v) })}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1 font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer">
              Boxes
            </p>
            <div className="flex flex-wrap gap-1.5">
              {BOX_NUMBERS.map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={opts.boxes.includes(b)}
                  aria-label={`Box ${b}`}
                  className={chip(opts.boxes.includes(b))}
                  onClick={() => update({ boxes: toggle(opts.boxes, b) })}
                >
                  Box {b}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1 font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer">
              Keys
            </p>
            <div className="flex flex-wrap gap-1.5">
              {KEY_SETS.map((k) => {
                const on =
                  k.keys.length === opts.keys.length &&
                  k.keys.every((x) => opts.keys.includes(x));
                return (
                  <button
                    key={k.label}
                    type="button"
                    aria-pressed={on}
                    className={chip(on)}
                    onClick={() => update({ keys: k.keys })}
                  >
                    {k.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {KEY_NAMES.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={opts.keys.includes(k)}
                  className={`${chip(opts.keys.includes(k))} w-10`}
                  onClick={() => update({ keys: toggle(opts.keys, k) })}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Order"
              className="rounded-sm border border-rule/60 bg-ink-raised px-2 py-1.5 font-mono text-xs text-cream"
              value={opts.order}
              onChange={(e) => update({ order: e.target.value as Order })}
            >
              {ORDERS.map((o) => (
                <option key={o.v} value={o.v}>
                  {o.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Notes per click"
              className="rounded-sm border border-rule/60 bg-ink-raised px-2 py-1.5 font-mono text-xs text-cream"
              value={opts.perBeat}
              onChange={(e) =>
                update({ perBeat: Number(e.target.value) === 2 ? 2 : 1 })
              }
            >
              <option value={1}>Quarters</option>
              <option value={2}>Eighths</option>
            </select>
            <select
              aria-label="Timing window"
              className="rounded-sm border border-rule/60 bg-ink-raised px-2 py-1.5 font-mono text-xs text-cream"
              value={opts.okMs}
              onChange={(e) => update({ okMs: Number(e.target.value) })}
            >
              {WINDOWS.map((w) => (
                <option key={w.ms} value={w.ms}>
                  {w.label} (±{w.ms} ms)
                </option>
              ))}
              {!WINDOWS.some((w) => w.ms === opts.okMs) && (
                <option value={opts.okMs}>±{opts.okMs} ms</option>
              )}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-cream-dim">
            <div
              className="flex items-center gap-1"
              role="group"
              aria-label="Starting tempo"
            >
              <button
                type="button"
                onClick={() => update({ bpm: Math.max(30, opts.bpm - 5) })}
                className="rounded-sm border border-rule/60 px-2 py-1"
              >
                −
              </button>
              <span className="w-16 text-center text-cream">
                {opts.bpm} bpm
              </span>
              <button
                type="button"
                onClick={() =>
                  update({ bpm: Math.min(ENDLESS_MAX_BPM, opts.bpm + 5) })
                }
                className="rounded-sm border border-rule/60 px-2 py-1"
              >
                +
              </button>
            </div>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={opts.step > 0}
                onChange={(e) => update({ step: e.target.checked ? 2 : 0 })}
              />
              +2 bpm after a clean round
            </label>
          </div>
          <p className="text-xs text-cream-dimmer">
            {opts.keys.length * opts.scales.length * opts.boxes.length}{" "}
            combinations. Best clean streak on this phone:{" "}
            {allTimeBest || "none yet"}.
          </p>
        </section>
      )}

      {active && round && (
        <section className="mt-4" aria-live="polite" aria-label="This round">
          <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">
            Round {(state?.rounds.length ?? 0) + 1}
            {mode === "demo" ? " · demo" : ""} · {state?.bpm} bpm · streak{" "}
            {state?.streak ?? 0}
          </p>
          <p
            className="font-display text-2xl text-cream"
            data-testid="endless-round"
          >
            {round.key} {SCALES[round.scale].name}, box {round.box}
          </p>
          <p className="text-sm text-cream-dim">
            {round.lo === 0 ? "Open position" : `Frets ${round.lo}–${round.hi}`}
            {phase === "ready" ? ` · starting in ${countdown}…` : ""}
          </p>
        </section>
      )}

      <div ref={gameRef} className="mb-2 mt-3 flex scroll-mt-[calc(4.5rem+env(safe-area-inset-top))] items-baseline justify-between font-mono text-xs text-cream-dim">
        <span>
          {last
            ? `last: ${roundLabel(last)}`
            : `${opts.boxes.length === 1 ? `box ${opts.boxes[0]}` : `${opts.boxes.length} boxes`}, ${opts.keys.length} keys`}
        </span>
        {last && (
          <span className={last.clean ? "text-cat-practice" : "text-accent"}>
            {last.accuracy}% {last.clean ? "clean" : ""}
          </span>
        )}
      </div>
      <Highway run={run} orientation={settings.orientation} />

      <div className="mt-3 flex flex-wrap gap-2">
        {!active ? (
          <>
            <button
              type="button"
              onClick={() => void begin("play")}
              disabled={mic.state === "starting"}
              className="rounded-md bg-cat-practice px-5 py-2 font-display text-base sm:text-lg text-ink disabled:opacity-60"
            >
              {mic.state === "starting"
                ? "Starting…"
                : state
                  ? "Go again"
                  : "Start"}
            </button>
            <button
              type="button"
              onClick={() => void begin("demo")}
              className="rounded-md border border-cat-practice/70 px-4 py-2 font-display text-base sm:text-lg text-cream"
            >
              Watch {DEMO_ROUNDS} rounds
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={end}
            className="rounded-md border border-rule/70 px-4 py-2 font-mono text-sm uppercase tracking-kicker text-cream-dim"
          >
            Stop
          </button>
        )}
        <ClickVolume />
      </div>
      {mic.error && <MicHelp kind={mic.error} />}

      {round && (
        <div className="mt-4 overflow-x-auto">
          <Fretboard
            notes={fbNotes}
            frets={Math.min(18, maxFret)}
            ariaLabel="This round's box on the fretboard"
            maxHeight={FRETBOARD_MAX_H}
          />
        </div>
      )}

      {!active && sum && sum.rounds > 0 && (
        <section
          className="mt-4 rounded border border-rule/60 bg-ink-raised/30 p-4"
          aria-label="Endless results"
        >
          <p className="font-display text-3xl text-cream">
            {sum.rounds} {sum.rounds === 1 ? "round" : "rounds"} · {sum.avg}%
          </p>
          <p className="mt-1 text-sm text-cream-dim">
            {sum.clean} clean · best streak {state!.bestStreak} · finished at{" "}
            {state!.bpm} bpm
            {mode === "demo"
              ? " · a demo, not saved"
              : saved.queued
                ? ` · ${saved.queued} saved on this phone, to sync when you're back online`
                : saved.ok
                  ? " · saved"
                  : ""}
          </p>
          {sum.weakest.length > 0 && (
            <p className="mt-2 text-sm text-cream-dim">
              Worth another look:{" "}
              {sum.weakest.map((w) => `${w.label} (${w.accuracy}%)`).join(", ")}
              .
            </p>
          )}
          <ol className="mt-2 font-mono text-xs text-cream-dim">
            {state!.rounds.slice(-12).map((r, i) => (
              <li key={i}>
                {r.key} {SCALES[r.scale].name} box {r.box} · {r.bpm} bpm ·{" "}
                {r.accuracy}% {r.clean ? "· clean" : ""}
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
