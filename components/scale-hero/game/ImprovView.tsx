"use client";

// An improvised run over a backing track: the chord now and next, a live
// timeline of what you played coloured by how it sits on the chord, the box
// on the fretboard with the chord's own notes lit, the backing controls, and
// the score at the end. Levels 11-12 and the Jam page both use it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fretboard } from "@/components/fretboard/Fretboard";
import { setAudioSession } from "../clicks";
import { FRETBOARD_MAX_H, scrollGameIntoView } from "./fit";
import type { FretboardNote } from "@/components/fretboard/types";
import { gateFor } from "@/lib/scale-hero/frames";
import {
  MIN_COVERAGE,
  MIN_NOTES,
  SOLO_MIN_NOTES,
  chordsOf,
  classify,
  describeTier,
  gridOf,
  keySet,
  type ImprovResult,
  type ImprovSpec,
  type NoteClass,
  type PlayedNote,
} from "@/lib/scale-hero/improv";
import { STAR_THRESHOLDS, starsFor } from "@/lib/scale-hero/judge";
import type { TrackerEvent } from "@/lib/scale-hero/noteEvents";
import { noteLabel, pitchClass } from "@/lib/scale-hero/notes";
import { shape, type ScaleId } from "@/lib/scale-hero/patterns";
import { keyPc } from "@/lib/music/roman";
import { MicHelp } from "../MicHelp";
import { useWakeLock } from "../useWakeLock";
import { useMic } from "../useMic";
import { useScaleHeroSettings } from "../useSettings";
import { ImprovRun, type ImprovUpdate } from "./improvEngine";

export type Box = { key: string; scale: ScaleId; lo: number; hi: number };

const CLASS_FILL: Record<NoteClass, string> = {
  chord: "fill-cat-practice",
  scale: "fill-cream-dim",
  outside: "fill-accent",
};

export function ImprovView({
  spec,
  box,
  onFinish,
}: {
  spec: ImprovSpec;
  box: Box;
  onFinish?: (r: ImprovResult, notes: PlayedNote[], mode: "demo" | "play") => void;
}) {
  const [settings, save] = useScaleHeroSettings();
  const gate = useMemo(() => gateFor(settings.noiseFloorDb, settings.instrument), [settings.noiseFloorDb, settings.instrument]);
  const runRef = useRef<ImprovRun | null>(null);
  const [running, setRunning] = useState(false);
  const [live, setLive] = useState<ImprovUpdate | null>(null);
  const [done, setDone] = useState<{ r: ImprovResult; notes: PlayedNote[]; mode: "demo" | "play" } | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastPaint = useRef(0);

  const onEvents = useCallback((events: TrackerEvent[]) => runRef.current?.hear(events), []);
  const mic = useMic(gate, () => {}, onEvents);

  const mix = useMemo(
    () => ({
      volume: settings.backingVolume,
      clickVolume: settings.clickVolume,
      muteBass: settings.muteBass,
      muteChords: settings.muteChords,
      muteClick: settings.muteClick,
    }),
    [settings.backingVolume, settings.clickVolume, settings.muteBass, settings.muteChords, settings.muteClick],
  );
  useEffect(() => runRef.current?.setMix(mix), [mix]);
  useEffect(() => () => runRef.current?.stop(), []);

  const stop = () => {
    runRef.current?.stop();
    runRef.current = null;
    setRunning(false);
    mic.stop();
  };

  const begin = async (mode: "demo" | "play") => {
    setDone(null);
    scrollGameIntoView(rootRef.current);
    runRef.current?.stop();
    let ctx: AudioContext | null = null;
    if (mode === "play") {
      const engine = mic.engine.current?.running ? mic.engine.current : await mic.start(ctxRef.current ?? undefined);
      ctx = engine?.ctx ?? null;
      if (!ctx) return;
    } else {
      // Playing only: full media volume, and audible with the silent switch on.
      if (!mic.engine.current?.running) setAudioSession("playback");
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      ctx = ctxRef.current ?? mic.engine.current?.ctx ?? new Ctor({ latencyHint: "interactive" });
      void ctx.resume();
    }
    ctxRef.current = ctx;
    const r = new ImprovRun(ctx, {
      spec,
      mode,
      latencyMs: settings.latencyMs,
      style: settings.backingStyle,
      mix,
      guitarVolume: settings.backingVolume,
      bleedFilter: settings.bleedFilter,
    });
    r.onUpdate((u) => {
      const now = performance.now();
      if (now - lastPaint.current < 80) return;
      lastPaint.current = now;
      setLive(u);
    });
    r.onFinish((res, notes) => {
      runRef.current = null;
      setRunning(false);
      setDone({ r: res, notes, mode });
      if (mode === "play") mic.stop();
      onFinish?.(res, notes, mode);
    });
    runRef.current = r;
    setRunning(true);
    setLive(null);
    r.start();
  };

  useWakeLock(running);
  const chords = useMemo(() => chordsOf(spec), [spec]);
  const span = running ? live?.span ?? null : null;
  const next = running ? live?.next ?? null : null;
  const chordIdx = span?.index ?? -1;

  // Fretboard: the box; the current chord's notes lit (or the first chord's, before a run).
  const lit = span?.chord ?? (running ? next?.chord : chords[0]) ?? null;
  const rootPc = keyPc(box.key);
  const fbNotes: FretboardNote[] = useMemo(
    () =>
      shape(box.key, box.scale, box.lo, box.hi).map((p) => {
        const pc = pitchClass(p.midi);
        const role = lit?.pcs.includes(pc) ? (pc === lit.root ? "root" : "chord") : pc === rootPc ? "ghost" : "scale";
        return { string: p.string, fret: p.fret, role };
      }),
    [box, lit, rootPc],
  );

  const notes = done ? done.notes : live?.notes ?? [];
  const bar = span ? Math.floor((live!.t) / gridOf(spec).barDur) + 1 : null;
  const grid = useMemo(() => gridOf(spec), [spec]);

  return (
    <div ref={rootRef} className="scroll-mt-[calc(4.5rem+env(safe-area-inset-top))]">
      <p className="font-mono text-xs text-cream-dim">
        {describeTier(spec.tier)} · {spec.key} · {spec.bpm} bpm · {grid.bars} bars
        {bar !== null && <span className="ml-2 text-cream">bar {bar}</span>}
      </p>
      <ol className="mt-2 flex flex-wrap gap-1.5" aria-label="The progression">
        {chords.map((c, i) => (
          <li
            key={i}
            className={`rounded border px-2.5 py-1 font-display text-lg ${
              i === chordIdx ? "border-cat-practice bg-cat-practice text-ink" : "border-rule/60 text-cream"
            }`}
          >
            {c.name}
            <span className="ml-1 font-mono text-[0.65rem] text-current opacity-60">{c.rn}</span>
          </li>
        ))}
      </ol>
      {running && (
        <p className="mt-3 font-display text-5xl text-cream" aria-live="off">
          {span ? span.chord.name : live && live.t < 0 ? `${Math.ceil(-live.t / grid.beat)}…` : "…"}
          {next && <span className="ml-3 font-mono text-sm text-cream-dimmer">next {next.chord.name}</span>}
        </p>
      )}

      <SoloTimeline spec={spec} notes={notes} now={running ? live?.t ?? null : null} landings={done?.r.breakdown.tier === "changes" ? done.r.breakdown.timeline : null} />

      <div className="mt-3 flex flex-wrap gap-2">
        {!running ? (
          <>
            <button
              type="button"
              onClick={() => void begin("play")}
              disabled={mic.state === "starting"}
              className="rounded-md bg-cat-practice px-5 py-2 font-display text-base sm:text-lg text-ink disabled:opacity-60"
            >
              {mic.state === "starting" ? "Starting…" : done ? "Play again" : "Play"}
            </button>
            <button
              type="button"
              onClick={() => void begin("demo")}
              className="rounded-md border border-cat-practice/70 px-4 py-2 font-display text-base sm:text-lg text-cream"
            >
              Watch demo
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={stop}
            className="rounded-md border border-rule/70 px-4 py-2 font-mono text-sm uppercase tracking-kicker text-cream-dim"
          >
            Stop
          </button>
        )}
      </div>
      {mic.error && <MicHelp kind={mic.error} />}
      {!running && !settings.backingHintSeen && (
        <div className="mt-3 rounded border border-cat-practice/50 p-3 text-sm text-cream-dim" role="note">
          Headphones work best here: the backing comes out of the same phone the mic is listening with. On the
          speaker, keep it quiet and turn on &ldquo;Ignore notes the backing plays&rdquo; under Backing.{" "}
          <button type="button" onClick={() => save({ backingHintSeen: true })} className="text-cat-practice underline">
            Got it
          </button>
        </div>
      )}
      {running && settings.bleedFilter && (live?.bleedDropped ?? 0) > 0 && (
        <p className="mt-1 font-mono text-xs text-cream-dimmer">{live!.bleedDropped} notes ignored as backing bleed</p>
      )}

      {done && <ImprovResults r={done.r} demo={done.mode === "demo"} spec={spec} notes={done.notes} latencyMs={settings.latencyMs} />}

      <BackingControls settings={settings} save={save} />

      <div className="mt-4 overflow-x-auto">
        <Fretboard
          notes={fbNotes}
          frets={Math.min(15, Math.max(5, box.hi + 2))}
          ariaLabel="The box, with the current chord's notes lit"
          maxHeight={FRETBOARD_MAX_H}
        />
      </div>
    </div>
  );
}

function BackingControls({
  settings,
  save,
}: {
  settings: ReturnType<typeof useScaleHeroSettings>[0];
  save: ReturnType<typeof useScaleHeroSettings>[1];
}) {
  const chk = (label: string, key: "muteBass" | "muteChords" | "muteClick" | "bleedFilter") => (
    <label className="flex items-center gap-1.5">
      <input type="checkbox" checked={settings[key]} onChange={(e) => save({ [key]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <details className="mt-4 rounded border border-rule/50 p-3 text-sm text-cream-dim">
      <summary className="cursor-pointer font-mono text-xs uppercase tracking-kicker text-cream-dimmer">Backing</summary>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-2">
          Chords
          <select
            value={settings.backingStyle}
            onChange={(e) => save({ backingStyle: e.target.value === "strum" ? "strum" : "pad" })}
            className="rounded border border-rule/60 bg-ink px-2 py-1 text-cream"
          >
            <option value="pad">Pad</option>
            <option value="strum">Strum</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          Volume
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.backingVolume}
            onChange={(e) => save({ backingVolume: Number(e.target.value) })}
            aria-label="Backing volume"
          />
        </label>
        <label className="flex items-center gap-2">
          Click
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.clickVolume}
            onChange={(e) => save({ clickVolume: Number(e.target.value) })}
            aria-label="Click volume"
          />
        </label>
        {chk("Mute bass", "muteBass")}
        {chk("Mute chords", "muteChords")}
        {chk("Mute click", "muteClick")}
      </div>
      <div className="mt-2">
        {chk("Ignore notes the backing plays", "bleedFilter")}
        <p className="mt-1 text-xs text-cream-dimmer">
          For playing through the phone&apos;s speaker: a note heard just as the backing sounds the same note is taken
          to be the speaker, not you. Headphones are better: then leave this off. The style change applies to the next
          run.
        </p>
      </div>
    </details>
  );
}

/** A pitch roll of the run: x is time over the whole progression, notes coloured by how they sit on the chord. */
export function SoloTimeline({
  spec,
  notes,
  now,
  landings,
}: {
  spec: ImprovSpec;
  notes: PlayedNote[];
  now: number | null;
  landings: { t: number; cls: NoteClass | "rest"; change: boolean }[] | null;
}) {
  const g = useMemo(() => gridOf(spec), [spec]);
  const inKey = useMemo(() => keySet(spec), [spec]);
  const W = 600;
  const H = 120;
  const lo = 40;
  const hi = 88;
  const x = (t: number) => (Math.max(0, Math.min(g.length, t)) / g.length) * W;
  const y = (m: number) => H - 12 - ((Math.max(lo, Math.min(hi, m)) - lo) / (hi - lo)) * (H - 20);
  return (
    <figure className="mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full rounded border border-rule/50" role="img" aria-label="What you played, over the progression">
        {g.spans.map((s, i) => (
          <g key={i}>
            <line x1={x(s.t0)} x2={x(s.t0)} y1={0} y2={H} className="stroke-rule" strokeWidth={i === 0 ? 0 : 1} />
            <text x={x(s.t0) + 3} y={10} className="fill-cream-dimmer font-mono" fontSize={9}>
              {s.chord.name}
            </text>
          </g>
        ))}
        {notes
          .filter((n) => n.t < g.length && n.t + n.d > 0)
          .map((n, i) => {
            let chord = null;
            for (const s of g.spans) if (n.t >= s.t0 && n.t < s.t1) chord = s.chord;
            const cls = classify(n.midi, chord, inKey);
            const x0 = x(n.t);
            return (
              <rect
                key={i}
                x={x0}
                y={y(n.midi) - 2.5}
                width={Math.max(2, x(n.t + n.d) - x0)}
                height={5}
                rx={2}
                className={CLASS_FILL[cls]}
              >
                <title>{`${noteLabel(n.midi)} · ${cls === "chord" ? "chord tone" : cls === "scale" ? "in key" : "outside"}`}</title>
              </rect>
            );
          })}
        {landings?.map((l, i) => (
          <rect
            key={`l${i}`}
            x={x(l.t) - (l.change ? 2 : 1)}
            y={H - 6}
            width={l.change ? 4 : 2}
            height={6}
            className={l.cls === "rest" ? "fill-rule" : CLASS_FILL[l.cls]}
          />
        ))}
        {now !== null && now >= 0 && <line x1={x(now)} x2={x(now)} y1={0} y2={H} className="stroke-cream" strokeWidth={1.5} />}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 font-mono text-[0.7rem] text-cream-dimmer">
        <span><span className="text-cat-practice">■</span> chord tone</span>
        <span><span className="text-cream-dim">■</span> in key</span>
        <span><span className="text-accent">■</span> outside</span>
        {landings && <span>ticks along the bottom: beats 1 and 3 (wide on a change)</span>}
      </figcaption>
    </figure>
  );
}

function ImprovResults({
  r,
  demo,
  spec,
  notes,
  latencyMs,
}: {
  r: ImprovResult;
  demo: boolean;
  spec: ImprovSpec;
  notes: PlayedNote[];
  latencyMs: number;
}) {
  const stars = starsFor(r.score);
  const b = r.breakdown;
  return (
    <section className="mt-4 rounded border border-rule/60 bg-ink-raised/30 p-4" aria-live="polite" aria-label="Results">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p className="font-display text-4xl text-cream">{r.score}%</p>
        <p className="text-2xl tracking-widest text-cat-practice" aria-label={`${stars} of 3 stars`}>
          {"★".repeat(stars)}
          <span className="text-cream-dimmer">{"★".repeat(3 - stars)}</span>
        </p>
        {demo && <p className="font-mono text-xs uppercase tracking-kicker text-cream-dimmer">demo</p>}
      </div>
      {b.tier === "solo" ? (
        <>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {b.parts.map((p) => (
                <tr key={p.id} className="border-t border-rule/30 align-top">
                  <th scope="row" className="w-36 py-1.5 pr-2 text-left font-normal text-cream">
                    {p.label}
                    <span className="block font-mono text-[0.65rem] text-cream-dimmer">×{p.weight}</span>
                  </th>
                  <td className="w-24 py-1.5 pr-2">
                    <span className="font-mono text-cream">{Math.round(p.score)}</span>
                    <span className="mt-1 block h-1.5 rounded bg-rule/40">
                      <span className="block h-1.5 rounded bg-cat-practice" style={{ width: `${p.score}%` }} />
                    </span>
                  </td>
                  <td className="py-1.5 text-cream-dim">{p.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {b.notes < SOLO_MIN_NOTES && (
            <p className="mt-1 text-sm text-cream-dim">Fewer than {SOLO_MIN_NOTES} notes, so the total is scaled down.</p>
          )}
        </>
      ) : b.tier === "key" ? (
        <>
          <p className="mt-1 text-sm text-cream-dim">
            {b.inKeyPct}% of the time on a note of the key ({b.inKeySec} of {b.soundingSec} seconds sounding), {b.notes} notes.
          </p>
          {b.notes < MIN_NOTES && (
            <p className="mt-1 text-sm text-cream-dim">Fewer than {MIN_NOTES} notes, so the score is scaled down: play more.</p>
          )}
          {b.outside.length > 0 && (
            <p className="mt-1 text-sm text-cream-dim">
              Outside the key: {b.outside.map((o) => `${noteLabel(o.midi)} (${o.sec} s)`).join(", ")}.
            </p>
          )}
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-cream-dim">
            A note on {b.played} of {b.landings} strong beats ({b.coveragePct}%): {b.chordTones} chord tones, {b.scaleTones} other
            notes of the key, {b.outside} outside.
          </p>
          <p className="mt-1 text-sm text-cream-dim">
            On the changes: a chord tone on {b.changesHit} of {b.changes}
            {b.changesPlayed < b.changes ? ` (${b.changes - b.changesPlayed} with nothing sounding)` : ""}.
          </p>
          {b.coveragePct < MIN_COVERAGE * 100 && (
            <p className="mt-1 text-sm text-cream-dim">
              Play on at least {MIN_COVERAGE * 100}% of the strong beats for full marks; resting is fine, but not most of the time.
            </p>
          )}
        </>
      )}
      <p className="mt-2 text-xs text-cream-dimmer">
        Stars at {STAR_THRESHOLDS[0]}%, {STAR_THRESHOLDS[1]}% and {STAR_THRESHOLDS[2]}%.
      </p>
      {!demo && <Coach spec={spec} notes={notes} latencyMs={latencyMs} />}
    </section>
  );
}

/** Ask Claude for feedback on this run: the note log goes, never audio. */
function Coach({ spec, notes, latencyMs }: { spec: ImprovSpec; notes: PlayedNote[]; latencyMs: number }) {
  const [state, setState] = useState<{ busy: boolean; text: string | null; error: string | null }>({ busy: false, text: null, error: null });
  const ask = async () => {
    setState({ busy: true, text: null, error: null });
    try {
      const r = await fetch("/api/scale-hero/coach", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientId: `coach-${Date.now().toString(36)}`,
          levelId: null,
          spec,
          notes: notes.map((n) => ({ t: Math.round(n.t * 1000) / 1000, d: Math.round(n.d * 1000) / 1000, midi: n.midi })),
          latencyMs: Math.round(latencyMs),
          playedAt: new Date().toISOString(),
        }),
      });
      const j = (await r.json().catch(() => ({}))) as { text?: string; error?: string };
      setState({ busy: false, text: j.text ?? null, error: r.ok ? null : (j.error ?? `HTTP ${r.status}`) });
    } catch {
      setState({ busy: false, text: null, error: "No connection; the coach needs the network." });
    }
  };
  return (
    <div className="mt-3 border-t border-rule/40 pt-3">
      {state.text ? (
        <p className="whitespace-pre-line text-sm leading-relaxed text-cream">{state.text}</p>
      ) : (
        <button
          type="button"
          onClick={() => void ask()}
          disabled={state.busy}
          className="rounded-md border border-cat-practice/70 px-4 py-2 font-mono text-xs uppercase tracking-kicker text-cream disabled:opacity-60"
        >
          {state.busy ? "Listening back…" : "Ask the coach"}
        </button>
      )}
      {state.error && <p className="mt-1 text-sm text-accent">{state.error}</p>}
      {!state.text && (
        <p className="mt-1 text-xs text-cream-dimmer">Sends the notes you played (names and timings, never audio) to Claude.</p>
      )}
    </div>
  );
}
