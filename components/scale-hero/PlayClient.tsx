"use client";

// The Play tab. For now: pick a pattern and a tempo and play it (the level
// ladder replaces the picker in phase 4).

import Link from "next/link";
import { useMemo, useState } from "react";
import { keyPc } from "@/lib/music/roman";
import { buildChart, shape, type ChartSpec } from "@/lib/scale-hero/patterns";
import { GameView } from "./game/GameView";
import { ScaleHeroNav } from "./ScaleHeroNav";

const BOX1 = shape("A", "minorPentatonic", 5, 8);
const PRESETS: { id: string; label: string; spec: Omit<ChartSpec, "positions"> }[] = [
  { id: "five-up", label: "First five notes, up", spec: { count: 5, order: "up", perBeat: 1 } },
  { id: "five-down", label: "First five notes, down", spec: { count: 5, order: "down", perBeat: 1 } },
  { id: "box-up", label: "Whole box, up", spec: { order: "up", perBeat: 1 } },
  { id: "box-updown", label: "Whole box, up and down", spec: { order: "updown", perBeat: 1 } },
  { id: "box-eighths", label: "Up and down in eighths", spec: { order: "updown", perBeat: 2 } },
];

export function PlayClient() {
  const [preset, setPreset] = useState(PRESETS[0].id);
  const [bpm, setBpm] = useState(60);
  const spec = useMemo(() => {
    const p = PRESETS.find((x) => x.id === preset) ?? PRESETS[0];
    return {
      chart: buildChart({ positions: BOX1, ...p.spec }),
      bpm,
      okMs: 200,
      exactOctave: false,
      rootPc: keyPc("A"),
    };
  }, [preset, bpm]);

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <h1 className="font-display text-2xl text-cream">A minor pentatonic, box 1</h1>
      <p className="mt-1 text-sm text-cream-dim">
        Play each note as its gem reaches the line. Fret numbers are on the gems; the high e string is
        on top, like tab. New here? <Link href="/practice/scale-hero/tuner" className="underline">Tuner</Link>{" "}
        first, then <Link href="/practice/scale-hero/calibrate" className="underline">Calibrate</Link>.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select
          value={preset}
          onChange={(e) => setPreset(e.target.value)}
          className="max-w-full rounded-sm border border-rule/60 bg-ink-raised px-2 py-1.5 font-mono text-xs text-cream"
          aria-label="Pattern"
        >
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1 font-mono text-xs text-cream-dim" role="group" aria-label="Tempo">
          <button type="button" onClick={() => setBpm((b) => Math.max(40, b - 5))} className="rounded-sm border border-rule/60 px-2 py-1">
            −
          </button>
          <span className="w-16 text-center text-cream">{bpm} bpm</span>
          <button type="button" onClick={() => setBpm((b) => Math.min(200, b + 5))} className="rounded-sm border border-rule/60 px-2 py-1">
            +
          </button>
        </div>
      </div>

      <div className="mt-4">
        <GameView key={`${preset}:${bpm}`} spec={spec} />
      </div>
    </article>
  );
}
