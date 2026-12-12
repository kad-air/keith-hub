"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { gateFor, type AnalysisFrame } from "@/lib/scale-hero/frames";
import { STRING_LABELS, nearestOpenString, noteLabel, noteName } from "@/lib/scale-hero/notes";
import { noiseFloorFrom } from "@/lib/scale-hero/settings";
import { TunerSmoother, type TunerReading } from "@/lib/scale-hero/tuner";
import { MicHelp } from "./MicHelp";
import { ScaleHeroNav } from "./ScaleHeroNav";
import { useMic } from "./useMic";
import { useScaleHeroSettings } from "./useSettings";

const NOISE_SECONDS = 3;
const STRINGS = [6, 5, 4, 3, 2, 1] as const;

export function TunerClient() {
  const [settings, saveSettings] = useScaleHeroSettings();
  const gate = useMemo(
    () => gateFor(settings.noiseFloorDb, settings.instrument),
    [settings.noiseFloorDb, settings.instrument],
  );

  const smoother = useRef(new TunerSmoother());
  const [reading, setReading] = useState<TunerReading | null>(null);
  const [level, setLevel] = useState(-120);
  const [perString, setPerString] = useState<Partial<Record<number, number>>>({});
  const lastPaint = useRef(0);
  // An open-string reading is stored once it has held for a few frames.
  const held = useRef<{ s: number; n: number; cents: number[] }>({ s: 0, n: 0, cents: [] });

  const [measuring, setMeasuring] = useState<number | null>(null);
  const noiseDbs = useRef<number[] | null>(null);

  const onFrames = useCallback((frames: AnalysisFrame[]) => {
    if (noiseDbs.current) for (const f of frames) noiseDbs.current.push(f.db);
    smoother.current.push(frames);
    const now = performance.now();
    if (now - lastPaint.current < 50) return;
    lastPaint.current = now;
    const r = smoother.current.reading();
    setReading(r);
    setLevel(frames[frames.length - 1]?.db ?? -120);
    if (r) {
      const o = nearestOpenString(r.freq);
      if (Math.abs(o.cents) <= 80) {
        const h = held.current;
        if (h.s !== o.string) held.current = { s: o.string, n: 1, cents: [o.cents] };
        else {
          h.n++;
          h.cents.push(o.cents);
          if (h.n >= 4) {
            const sorted = [...h.cents.slice(-6)].sort((a, b) => a - b);
            const med = sorted[sorted.length >> 1];
            setPerString((p) => ({ ...p, [o.string]: med }));
          }
        }
      }
    } else {
      held.current = { s: 0, n: 0, cents: [] };
    }
  }, []);

  const mic = useMic(gate, onFrames);

  const measureNoise = () => {
    noiseDbs.current = [];
    setMeasuring(NOISE_SECONDS);
    let left = NOISE_SECONDS;
    const tick = setInterval(() => {
      left -= 1;
      setMeasuring(left);
      if (left <= 0) {
        clearInterval(tick);
        const floor = noiseFloorFrom(noiseDbs.current ?? []);
        noiseDbs.current = null;
        setMeasuring(null);
        if (floor !== null) saveSettings({ noiseFloorDb: floor, noiseFloorAt: new Date().toISOString() });
      }
    }, 1000);
  };

  const running = mic.state === "running";
  const cents = reading ? reading.cents : 0;
  const inTune = reading !== null && Math.abs(cents) <= 5;

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <h1 className="font-display text-2xl text-cream">Tuner</h1>
      <p className="mt-1 text-sm text-cream-dim">
        Checks that the mic can hear you, and that you&apos;re in tune before you play.
        Nothing is recorded; the sound is analysed on the phone and thrown away.
      </p>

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
        <section className="mt-6" aria-live="polite">
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className={`font-display text-7xl leading-none ${inTune ? "text-cat-practice" : "text-cream"}`}>
                {reading ? noteName(reading.midi) : "–"}
                <span className="ml-1 align-baseline text-2xl text-cream-dim">
                  {reading ? noteLabel(reading.midi).replace(noteName(reading.midi), "") : ""}
                </span>
              </div>
              <p className="mt-2 font-mono text-sm text-cream-dim">
                {reading ? `${reading.freq.toFixed(1)} Hz · ${cents >= 0 ? "+" : ""}${cents.toFixed(0)} cents` : "Play a note"}
              </p>
            </div>
            <button type="button" onClick={mic.stop} className="rounded-sm border border-rule/60 px-3 py-1.5 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dim">
              Stop
            </button>
          </div>

          <CentsMeter cents={reading ? cents : null} />
          <LevelMeter db={level} floor={settings.noiseFloorDb} margin={gate.marginDb} />

          <h2 className="mt-8 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">
            Tuning check: pluck each open string
          </h2>
          <ul className="mt-2 grid grid-cols-6 gap-1.5">
            {STRINGS.map((s) => {
              const c = perString[s];
              const ok = c !== undefined && Math.abs(c) <= 5;
              return (
                <li key={s} className={`rounded border px-1 py-2 text-center ${c === undefined ? "border-rule/50" : ok ? "border-cat-practice bg-cat-practice/10" : "border-accent/60 bg-accent/10"}`}>
                  <div className="font-display text-xl text-cream">{STRING_LABELS[s]}</div>
                  <div className="font-mono text-xs text-cream-dim">
                    {c === undefined ? "–" : `${c >= 0 ? "+" : ""}${c.toFixed(0)}¢`}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-xs text-cream-dimmer">Green is within 5 cents. Sharp is +, flat is −.</p>
        </section>
      )}

      <section className="mt-10 border-t border-rule/50 pt-6">
        <h2 className="font-display text-lg text-cream">Calibration</h2>
        <p className="mt-1 text-sm text-cream-dim">
          Noise floor: <span className="font-mono text-cream">{settings.noiseFloorDb.toFixed(1)} dB</span>
          {settings.noiseFloorAt ? ` · measured ${new Date(settings.noiseFloorAt).toLocaleDateString()}` : " · not measured yet (using a default)"}
        </p>
        <p className="mt-1 text-sm text-cream-dim">
          Measure it where you play, with the amp on if you use one. Keep the strings quiet for {NOISE_SECONDS} seconds.
        </p>
        <button
          type="button"
          disabled={!running || measuring !== null}
          onClick={measureNoise}
          className="mt-3 rounded-sm border border-cat-practice/70 px-4 py-2 font-mono text-[0.75rem] uppercase tracking-kicker text-cream disabled:opacity-50"
        >
          {measuring !== null ? `Quiet… ${measuring}` : running ? "Measure noise floor" : "Start listening first"}
        </button>

        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Instrument">
          {(["acoustic", "electric"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={settings.instrument === k}
              onClick={() => saveSettings({ instrument: k })}
              className={[
                "rounded-sm border px-3 py-1.5 font-mono text-[0.7rem] uppercase tracking-kicker",
                settings.instrument === k ? "border-cat-practice bg-cat-practice/15 text-cream" : "border-rule/60 text-cream-dim",
              ].join(" ")}
            >
              {k === "acoustic" ? "Acoustic" : "Electric + amp"}
            </button>
          ))}
        </div>
      </section>
    </article>
  );
}

function CentsMeter({ cents }: { cents: number | null }) {
  const pos = cents === null ? 50 : 50 + Math.max(-50, Math.min(50, cents));
  return (
    <div className="relative mt-6 h-10 rounded border border-rule/60 bg-ink-raised/40" aria-hidden>
      <div className="absolute inset-y-0 left-1/2 w-px bg-cream-dimmer" />
      <div className="absolute inset-y-0 left-[45%] right-[45%] bg-cat-practice/15" />
      {cents !== null && (
        <div
          className={`absolute inset-y-1 w-1.5 -translate-x-1/2 rounded ${Math.abs(cents) <= 5 ? "bg-cat-practice" : "bg-accent"}`}
          style={{ left: `${pos}%`, transition: "left 60ms linear" }}
        />
      )}
      <span className="absolute bottom-0.5 left-1 font-mono text-[0.6rem] text-cream-dimmer">♭ −50</span>
      <span className="absolute bottom-0.5 right-1 font-mono text-[0.6rem] text-cream-dimmer">+50 ♯</span>
    </div>
  );
}

function LevelMeter({ db, floor, margin }: { db: number; floor: number; margin: number }) {
  // -90..0 dB across the bar.
  const pct = (v: number) => `${Math.max(0, Math.min(100, ((v + 90) / 90) * 100))}%`;
  return (
    <div className="mt-4">
      <div className="relative h-2.5 overflow-hidden rounded bg-ink-raised/60">
        <div className="absolute inset-y-0 left-0 bg-cat-practice/70" style={{ width: pct(db) }} />
        <div className="absolute inset-y-0 w-px bg-cream" style={{ left: pct(floor + margin) }} title="Listening threshold" />
      </div>
      <p className="mt-1 font-mono text-[0.65rem] text-cream-dimmer">
        Level {db > -119 ? `${db.toFixed(0)} dB` : "–"} · notes count above the white line ({(floor + margin).toFixed(0)} dB)
      </p>
    </div>
  );
}
