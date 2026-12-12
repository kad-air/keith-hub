"use client";

// Jam: improvise over any progression in the shared library (the Triad
// trainer's list) or typed numerals, in any key and tempo, scored on either
// improvisation tier. The setup is in the URL; runs are saved with their note
// log and the server scores them.

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PROGRESSION_LIB, findProgression } from "@/lib/music/progressions";
import { KEY_NAMES, parseRoman, resolveProgression } from "@/lib/music/roman";
import type { ImprovResult, PlayedNote } from "@/lib/scale-hero/improv";
import { jamBars, jamBox, jamFromQuery, jamSpec, jamToQuery, type JamParams } from "@/lib/scale-hero/jamParams";
import { positionsFor } from "@/lib/scale-hero/patterns";
import { ImprovView } from "./game/ImprovView";
import { saveImprovRun } from "./runs";
import { ScaleHeroNav } from "./ScaleHeroNav";
import { useScaleHeroSettings } from "./useSettings";

const sel = "max-w-full rounded-sm border border-rule/60 bg-ink-raised px-2 py-1.5 font-mono text-xs text-cream";

export function JamClient({ initial }: { initial: JamParams }) {
  const router = useRouter();
  const [settings] = useScaleHeroSettings();
  const [p, setP] = useState<JamParams>(initial);
  const [typed, setTyped] = useState(initial.prog ? "" : initial.numerals);
  const [saved, setSaved] = useState<string | null>(null);
  const q = jamToQuery(p);
  const spec = useMemo(() => jamSpec(p), [p]);
  const box = useMemo(() => jamBox(p), [p]);
  const positions = useMemo(() => positionsFor(p.key, box.scale), [p.key, box.scale]);
  const chords = useMemo(() => resolveProgression(p.numerals, p.key) ?? [], [p.numerals, p.key]);
  const bars = jamBars(p);

  // Offline, the cached page was rendered without this URL's query: read it here.
  useEffect(() => {
    if (!window.location.search) return;
    const fromUrl = jamFromQuery(Object.fromEntries(new URLSearchParams(window.location.search)));
    if (jamToQuery(fromUrl) !== jamToQuery(initial)) {
      setP(fromUrl);
      if (!fromUrl.prog) setTyped(fromUrl.numerals);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    router.replace(`/practice/scale-hero/jam?${q}`, { scroll: false });
  }, [q, router]);

  const set = (patch: Partial<JamParams>) => {
    setSaved(null);
    setP((prev) => ({ ...prev, ...patch }));
  };

  const pick = (id: string) => {
    if (id === "") {
      set({ prog: "", numerals: typed && parseRoman(typed) ? typed : p.numerals });
      return;
    }
    const lib = findProgression(id);
    if (lib) set({ prog: lib.id, numerals: lib.p, key: lib.k });
  };

  const onFinish = async (_r: ImprovResult, notes: PlayedNote[], mode: "demo" | "play") => {
    if (mode !== "play") return;
    const res = await saveImprovRun({ levelId: null, spec, notes, latencyMs: settings.latencyMs });
    setSaved(res ? "Saved." : "Saved on this phone; it will sync when you're back online.");
  };

  const lib = p.prog ? findProgression(p.prog) : null;

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <h1 className="font-display text-2xl text-cream">Jam</h1>
      <p className="mt-1 text-sm text-cream-dim">
        Improvise over a backing track. {lib ? `${lib.n}: ${lib.e}.` : "Your own progression."}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <select aria-label="Progression" className={`${sel} col-span-2`} value={p.prog} onChange={(e) => pick(e.target.value)}>
          {PROGRESSION_LIB.map((g) => (
            <optgroup key={g.g} label={g.g}>
              {g.items.map((it, i) => (
                <option key={i} value={`${g.g}|${i}`}>
                  {it.n} ({it.p})
                </option>
              ))}
            </optgroup>
          ))}
          <option value="">Type your own…</option>
        </select>
        <select aria-label="Key" className={sel} value={p.key} onChange={(e) => set({ key: e.target.value })}>
          {KEY_NAMES.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <select aria-label="Scoring" className={sel} value={p.tier} onChange={(e) => set({ tier: e.target.value as JamParams["tier"] })}>
          <option value="key">Stay in key</option>
          <option value="changes">Target the changes</option>
          <option value="solo">Rate my solo</option>
        </select>
        <select aria-label="Box" className={sel} value={p.box} onChange={(e) => set({ box: e.target.value as JamParams["box"] })}>
          <option value="pent">Pentatonic</option>
          <option value="full">Full scale</option>
          <option value="blues">Blues scale</option>
        </select>
        <select aria-label="Position" className={sel} value={Math.min(p.pos, positions.length - 1)} onChange={(e) => set({ pos: Number(e.target.value) })}>
          {positions.map((x, i) => (
            <option key={i} value={i}>
              {x.lo === 0 ? "Open position" : `Frets ${x.lo}–${x.hi}`}
            </option>
          ))}
        </select>
        <select aria-label="Bars per chord" className={sel} value={p.barsPerChord} onChange={(e) => set({ barsPerChord: Number(e.target.value) })}>
          {[1, 2, 4].map((n) => (
            <option key={n} value={n}>
              {n} bar{n > 1 ? "s" : ""} a chord
            </option>
          ))}
        </select>
        <select aria-label="Times round" className={sel} value={p.loops} onChange={(e) => set({ loops: Number(e.target.value) })}>
          {[1, 2, 3, 4, 6, 8].map((n) => (
            <option key={n} value={n}>
              {n}× round
            </option>
          ))}
        </select>
      </div>
      {!p.prog && (
        <label className="mt-2 flex items-center gap-2 font-mono text-xs text-cream-dim">
          Numerals
          <input
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              if (parseRoman(e.target.value)) set({ numerals: e.target.value });
            }}
            placeholder="I vi IV V"
            className="flex-1 rounded-sm border border-rule/60 bg-ink-raised px-2 py-1.5 text-cream"
          />
          {typed && !parseRoman(typed) && <span className="text-accent">can&apos;t read that</span>}
        </label>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-xs text-cream-dim">
        <div className="flex items-center gap-1" role="group" aria-label="Tempo">
          <button type="button" onClick={() => set({ bpm: Math.max(40, p.bpm - 5) })} className="rounded-sm border border-rule/60 px-2 py-1">
            −
          </button>
          <span className="w-16 text-center text-cream">{p.bpm} bpm</span>
          <button type="button" onClick={() => set({ bpm: Math.min(200, p.bpm + 5) })} className="rounded-sm border border-rule/60 px-2 py-1">
            +
          </button>
        </div>
        <span>
          {chords.map((c) => c.name).join(" · ")} · {bars} bars, {Math.round((bars * 4 * 60) / p.bpm)} s
        </span>
      </div>

      <div className="mt-4">
        {chords.length > 0 && bars <= 256 ? (
          <ImprovView key={q} spec={spec} box={box} onFinish={(r, n, m) => void onFinish(r, n, m)} />
        ) : (
          <p className="text-sm text-cream-dim">That&apos;s too long; fewer times round.</p>
        )}
      </div>
      {saved && <p className="mt-3 text-sm text-cream-dim">{saved}</p>}
    </article>
  );
}
