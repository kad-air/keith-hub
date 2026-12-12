"use client";

// Free play: any key, scale, position, order, sequence and tempo. The pattern
// lives in the URL, so a setup is a link; runs are saved as "free".

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { keyPc, KEY_NAMES } from "@/lib/music/roman";
import type { RunResults } from "@/lib/scale-hero/judge";
import {
  chartFor,
  fromQuery,
  labelOf,
  toQuery,
  type PatternParams,
} from "@/lib/scale-hero/patternParams";
import { boxesFor, isBoxScale } from "@/lib/scale-hero/boxes";
import {
  positionsFor,
  SCALES,
  type Order,
  type ScaleId,
  type Sequence,
} from "@/lib/scale-hero/patterns";
import type { RunMode } from "./game/engine";
import { GameView } from "./game/GameView";
import { saveRun } from "./runs";
import { ScaleHeroNav } from "./ScaleHeroNav";
import { useScaleHeroSettings } from "./useSettings";

const WINDOWS = [
  { ms: 220, label: "Loose" },
  { ms: 150, label: "Normal" },
  { ms: 90, label: "Tight" },
  { ms: 60, label: "Strict" },
];
const ORDERS: { v: Order; label: string }[] = [
  { v: "up", label: "Up" },
  { v: "down", label: "Down" },
  { v: "updown", label: "Up and down" },
  { v: "downup", label: "Down and up" },
];
const SEQS: { v: Sequence; label: string }[] = [
  { v: "straight", label: "Straight" },
  { v: "threes", label: "Threes" },
  { v: "fours", label: "Fours" },
  { v: "thirds", label: "Thirds" },
];
const SUBS = [
  { v: 1, label: "Quarters" },
  { v: 2, label: "Eighths" },
  { v: 3, label: "Triplets" },
  { v: 4, label: "Sixteenths" },
];

/** Positions for the picker: the five boxes for pentatonic and blues, else a window per scale note on the low E. */
function placesFor(
  key: string,
  scale: ScaleId,
): { lo: number; hi: number; box?: number }[] {
  return isBoxScale(scale) ? boxesFor(key, scale) : positionsFor(key, scale);
}

const sel =
  "max-w-full rounded-sm border border-rule/60 bg-ink-raised px-2 py-1.5 font-mono text-xs text-cream";

export function FreeClient({ initial }: { initial: PatternParams }) {
  const router = useRouter();
  const [settings] = useScaleHeroSettings();
  const [p, setP] = useState<PatternParams>(initial);
  const [saved, setSaved] = useState<string | null>(null);
  const positions = useMemo(() => placesFor(p.key, p.scale), [p.key, p.scale]);
  const chart = useMemo(() => chartFor(p), [p]);
  const q = toQuery(p);

  // Offline, the cached page was rendered without this URL's query: read it here.
  useEffect(() => {
    if (!window.location.search) return;
    const fromUrl = fromQuery(
      Object.fromEntries(new URLSearchParams(window.location.search)),
    );
    if (toQuery(fromUrl) !== toQuery(initial)) setP(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    router.replace(`/practice/scale-hero/free?${q}`, { scroll: false });
  }, [q, router]);

  const set = (patch: Partial<PatternParams>) => {
    setSaved(null);
    setP((prev) => {
      const next = { ...prev, ...patch };
      if (patch.key !== undefined || patch.scale !== undefined) {
        // Keep roughly the same place on the neck.
        const ps = placesFor(next.key, next.scale);
        const near = ps.reduce(
          (a, b) =>
            Math.abs(b.lo - prev.lo) < Math.abs(a.lo - prev.lo) ? b : a,
          ps[0],
        );
        next.lo = near.lo;
        next.hi = near.hi;
      }
      return next;
    });
  };

  const onFinish = async (r: RunResults, mode: RunMode) => {
    if (mode !== "play") return;
    const res = await saveRun({
      kind: "free",
      levelId: null,
      pattern: p as unknown as Record<string, unknown>,
      bpm: p.bpm,
      okMs: p.okMs,
      exactOctave: p.exactOctave,
      latencyMs: settings.latencyMs,
      results: r,
    });
    setSaved(
      res
        ? "Saved."
        : "Saved on this phone; it will sync when you're back online.",
    );
  };

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <h1 className="font-display text-2xl text-cream">Free play</h1>
      <p className="mt-1 text-sm text-cream-dim">{labelOf(p)}.</p>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <select
          aria-label="Key"
          className={sel}
          value={p.key}
          onChange={(e) => set({ key: e.target.value })}
        >
          {KEY_NAMES.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <select
          aria-label="Scale"
          className={sel}
          value={p.scale}
          onChange={(e) => set({ scale: e.target.value as ScaleId })}
        >
          {(Object.keys(SCALES) as ScaleId[]).map((s) => (
            <option key={s} value={s}>
              {SCALES[s].name}
            </option>
          ))}
        </select>
        <select
          aria-label="Position"
          className={sel}
          value={`${p.lo}-${p.hi}`}
          onChange={(e) => {
            const pos = positions.find(
              (x) => `${x.lo}-${x.hi}` === e.target.value,
            );
            if (pos) set({ lo: pos.lo, hi: pos.hi });
          }}
        >
          {positions.map((x) => (
            <option key={`${x.lo}-${x.hi}`} value={`${x.lo}-${x.hi}`}>
              {x.box ? `Box ${x.box} · ` : ""}
              {x.lo === 0 ? "open position" : `frets ${x.lo}–${x.hi}`}
            </option>
          ))}
          {!positions.some((x) => x.lo === p.lo && x.hi === p.hi) && (
            <option value={`${p.lo}-${p.hi}`}>
              Frets {p.lo}–{p.hi}
            </option>
          )}
        </select>
        <select
          aria-label="Range"
          className={sel}
          value={p.fromRoot ? String(p.octaves ?? 1) : "box"}
          onChange={(e) =>
            e.target.value === "box"
              ? set({ fromRoot: false, octaves: undefined })
              : set({ fromRoot: true, octaves: Number(e.target.value) })
          }
        >
          <option value="box">Whole position</option>
          <option value="1">Root to root, 1 octave</option>
          <option value="2">Root to root, 2 octaves</option>
        </select>
        <select
          aria-label="Order"
          className={sel}
          value={p.order}
          onChange={(e) => set({ order: e.target.value as Order })}
        >
          {ORDERS.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Sequence"
          className={sel}
          value={p.sequence}
          onChange={(e) => set({ sequence: e.target.value as Sequence })}
        >
          {SEQS.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Notes per click"
          className={sel}
          value={p.perBeat}
          onChange={(e) => set({ perBeat: Number(e.target.value) })}
        >
          {SUBS.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Timing window"
          className={sel}
          value={p.okMs}
          onChange={(e) => set({ okMs: Number(e.target.value) })}
        >
          {WINDOWS.map((w) => (
            <option key={w.ms} value={w.ms}>
              {w.label} (±{w.ms} ms)
            </option>
          ))}
          {!WINDOWS.some((w) => w.ms === p.okMs) && (
            <option value={p.okMs}>±{p.okMs} ms</option>
          )}
        </select>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-xs text-cream-dim">
        <div
          className="flex items-center gap-1"
          role="group"
          aria-label="Tempo"
        >
          <button
            type="button"
            onClick={() => set({ bpm: Math.max(30, p.bpm - 5) })}
            className="rounded-sm border border-rule/60 px-2 py-1"
          >
            −
          </button>
          <span className="w-16 text-center text-cream">{p.bpm} bpm</span>
          <button
            type="button"
            onClick={() => set({ bpm: Math.min(300, p.bpm + 5) })}
            className="rounded-sm border border-rule/60 px-2 py-1"
          >
            +
          </button>
        </div>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={p.exactOctave}
            onChange={(e) => set({ exactOctave: e.target.checked })}
          />
          exact octave
        </label>
        <Link
          href={`/practice/scale-hero/speed?${q}`}
          className="text-cat-practice underline"
        >
          Speed ladder →
        </Link>
      </div>

      <div className="mt-4">
        {chart.length > 1 ? (
          <GameView
            key={q}
            spec={{
              chart,
              bpm: p.bpm,
              okMs: p.okMs,
              exactOctave: p.exactOctave,
              rootPc: keyPc(p.key),
            }}
            onFinish={(r, m) => void onFinish(r, m)}
          />
        ) : (
          <p className="text-sm text-cream-dim">
            That combination has too few notes; widen the range.
          </p>
        )}
      </div>
      {saved && <p className="mt-3 text-sm text-cream-dim">{saved}</p>}
    </article>
  );
}
