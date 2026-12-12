"use client";

// The note log: every note event the tracker emits, live, with a scrolling
// pitch roll. It is the debug view for "the game didn't hear me": if a note
// isn't here, the game never saw it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gateFor, type AnalysisFrame } from "@/lib/scale-hero/frames";
import type { NoteEvent, TrackerEvent } from "@/lib/scale-hero/noteEvents";
import { noteLabel } from "@/lib/scale-hero/notes";
import { MicHelp } from "./MicHelp";
import { ScaleHeroNav } from "./ScaleHeroNav";
import { useMic } from "./useMic";
import { useScaleHeroSettings } from "./useSettings";

const KEEP = 60;
const ROLL_SECONDS = 6;

type Logged = NoteEvent & { end: number | null };

export function NoteLogClient() {
  const [settings] = useScaleHeroSettings();
  const gate = useMemo(
    () => gateFor(settings.noiseFloorDb, settings.instrument),
    [settings.noiseFloorDb, settings.instrument],
  );
  const [log, setLog] = useState<Logged[]>([]);
  const [level, setLevel] = useState(-120);
  const lastPaint = useRef(0);

  const onFrames = useCallback((frames: AnalysisFrame[]) => {
    const now = performance.now();
    if (now - lastPaint.current < 100) return;
    lastPaint.current = now;
    setLevel(frames[frames.length - 1]?.db ?? -120);
  }, []);
  const onEvents = useCallback((events: TrackerEvent[]) => {
    setLog((prev) => {
      let next = prev;
      for (const e of events) {
        if (e.type === "note") next = [...next, { ...e.note, end: null }].slice(-KEEP);
        else next = next.map((n) => (n.id === e.id ? { ...n, end: e.t } : n));
      }
      return next;
    });
  }, []);
  const mic = useMic(gate, onFrames, onEvents);
  const running = mic.state === "running";
  const latency = settings.latencyMs / 1000;

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl text-cream">Note log</h1>
          <p className="mt-1 text-sm text-cream-dim">Every note Scale Hero hears, as it hears it.</p>
        </div>
        {running ? (
          <button type="button" onClick={mic.stop} className="rounded-sm border border-rule/60 px-3 py-1.5 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dim">
            Stop
          </button>
        ) : null}
      </div>

      {!running && (
        <button
          type="button"
          onClick={() => void mic.start()}
          disabled={mic.state === "starting"}
          className="mt-6 w-full rounded-md bg-cat-practice px-6 py-4 font-display text-xl text-ink disabled:opacity-60 sm:w-auto"
        >
          {mic.state === "starting" ? "Starting…" : "Start listening"}
        </button>
      )}
      {mic.error && <MicHelp kind={mic.error} />}

      {running && (
        <>
          <PitchRoll log={log} ctx={mic.engine.current?.ctx ?? null} />
          <p className="mt-1 font-mono text-[0.65rem] text-cream-dimmer">
            Level {level > -119 ? `${level.toFixed(0)} dB` : "–"} · threshold {(gate.noiseFloorDb + gate.marginDb).toFixed(0)} dB ·
            latency {settings.latencyMs} ms{settings.latencyAt ? "" : " (not calibrated)"}
          </p>
        </>
      )}

      {log.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full font-mono text-xs text-cream-dim">
            <thead className="text-left text-[0.65rem] uppercase tracking-kicker text-cream-dimmer">
              <tr>
                <th className="py-1 pr-3 font-normal">Note</th>
                <th className="py-1 pr-3 font-normal">Cents</th>
                <th className="py-1 pr-3 font-normal" title="When you played it (latency taken off)">Played</th>
                <th className="py-1 pr-3 font-normal" title="How long after the pluck it was reported">Lag</th>
                <th className="py-1 pr-3 font-normal">Held</th>
                <th className="py-1 pr-3 font-normal">Conf</th>
                <th className="py-1 font-normal">By</th>
              </tr>
            </thead>
            <tbody>
              {[...log].reverse().map((n) => (
                <tr key={n.id} className="border-t border-rule/30">
                  <td className="py-1 pr-3 text-cream">{noteLabel(n.midi)}</td>
                  <td className="py-1 pr-3">{(n.cents >= 0 ? "+" : "") + n.cents.toFixed(0)}</td>
                  <td className="py-1 pr-3">{(n.onsetTime - latency).toFixed(2)}s</td>
                  <td className="py-1 pr-3">{((n.detectedAt - n.onsetTime) * 1000).toFixed(0)} ms</td>
                  <td className="py-1 pr-3">{n.end === null ? "…" : `${((n.end - n.onsetTime) * 1000).toFixed(0)} ms`}</td>
                  <td className="py-1 pr-3">{n.confidence.toFixed(2)}</td>
                  <td className="py-1">{n.source === "energy" ? "pluck" : "pitch"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" onClick={() => setLog([])} className="mt-3 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer hover:text-cream">
            Clear
          </button>
        </div>
      )}
    </article>
  );
}

/** The last few seconds of notes on a pitch axis, scrolling on the audio clock. */
function PitchRoll({ log, ctx }: { log: Logged[]; ctx: AudioContext | null }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!ctx) return;
    let raf = 0;
    const tick = () => {
      setNow(ctx.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ctx]);
  const visible = log.filter((n) => (n.end ?? now) > now - ROLL_SECONDS);
  const lo = 40; // E2
  const hi = 88; // E6
  const x = (t: number) => 100 - ((now - t) / ROLL_SECONDS) * 100;
  const y = (m: number) => 100 - ((m - lo) / (hi - lo)) * 100;
  return (
    <div className="relative mt-6 h-48 overflow-hidden rounded border border-rule/60 bg-ink-raised/30">
      {[40, 52, 64, 76, 88].map((m) => (
        <div key={m} className="absolute inset-x-0 border-t border-rule/30" style={{ top: `${y(m)}%` }}>
          <span className="absolute left-1 -translate-y-1/2 font-mono text-[0.55rem] text-cream-dimmer">{noteLabel(m)}</span>
        </div>
      ))}
      {visible.map((n) => {
        const left = Math.max(0, x(n.onsetTime));
        const right = x(n.end ?? now);
        return (
          <div
            key={n.id}
            className="absolute h-2 -translate-y-1/2 rounded-sm bg-cat-practice"
            style={{ left: `${left}%`, width: `${Math.max(0.6, right - left)}%`, top: `${y(n.midi)}%` }}
          >
            <span className="absolute -top-3.5 left-0 whitespace-nowrap font-mono text-[0.55rem] text-cream">{noteLabel(n.midi)}</span>
          </div>
        );
      })}
    </div>
  );
}
