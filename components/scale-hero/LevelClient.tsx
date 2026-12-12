"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { RunResults } from "@/lib/scale-hero/judge";
import type { ImprovResult, PlayedNote } from "@/lib/scale-hero/improv";
import { levelById, levelNumber, levelChart, levelImprovSpec, levelRootPc } from "@/lib/scale-hero/levels";
import type { RecordResult } from "@/lib/scale-hero/store";
import type { RunMode } from "./game/engine";
import { GameView } from "./game/GameView";
import { ImprovView } from "./game/ImprovView";
import { saveImprovRun, saveRun, useLadder } from "./runs";
import { ScaleHeroNav } from "./ScaleHeroNav";
import { useScaleHeroSettings } from "./useSettings";

export function LevelClient({ id }: { id: number }) {
  const level = levelById(id)!;
  const [settings] = useScaleHeroSettings();
  const [data, reload] = useLadder();
  const [saved, setSaved] = useState<Pick<RecordResult, "newBest" | "unlocked"> | "queued" | null>(null);
  const improv = useMemo(() => levelImprovSpec(level), [level]);
  const spec = useMemo(
    () => ({
      chart: levelChart(level),
      bpm: level.bpm,
      okMs: level.okMs,
      exactOctave: level.exactOctave,
      rootPc: levelRootPc(level),
    }),
    [level],
  );
  const row = data?.ladder.find((r) => r.level.id === id);
  const locked = row ? !row.unlocked : false;

  const onFinish = async (r: RunResults, mode: RunMode) => {
    setSaved(null);
    if (mode !== "play") return;
    const res = await saveRun({
      kind: "level",
      levelId: id,
      pattern: { level: id },
      bpm: level.bpm,
      okMs: level.okMs,
      exactOctave: level.exactOctave,
      latencyMs: settings.latencyMs,
      results: r,
    });
    setSaved(res ?? "queued");
    reload();
  };

  const onImprovFinish = async (_r: ImprovResult, notes: PlayedNote[], mode: "demo" | "play") => {
    setSaved(null);
    if (mode !== "play" || !improv) return;
    const res = await saveImprovRun({ levelId: id, spec: improv, notes, latencyMs: settings.latencyMs });
    setSaved(res ?? "queued");
    reload();
  };

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">
        <Link href="/practice/scale-hero" className="hover:underline">Levels</Link> · {level.chapter} · {levelNumber(level.id)}
      </p>
      <h1 className="font-display text-2xl text-cream">{level.title}</h1>
      <p className="mt-1 text-sm text-cream-dim">{level.how}</p>
      {row?.progress && (
        <p className="mt-1 font-mono text-xs text-cream-dimmer">
          Best {row.progress.bestAccuracy}% · {"★".repeat(row.progress.bestStars) || "no stars yet"}
        </p>
      )}
      {level.speedLadder && (row?.progress?.bestStars ?? 0) >= 1 && (
        <p className="mt-2 text-sm">
          <Link href={`/practice/scale-hero/speed?level=${level.id}`} className="text-cat-practice underline">
            Speed ladder on this pattern →
          </Link>
        </p>
      )}
      {locked && (
        <p className="mt-3 rounded border border-rule/60 p-3 text-sm text-cream-dim">
          This level opens once level {levelNumber(id) - 1} has a star. You can still play it for practice.
        </p>
      )}
      <div className="mt-4">
        {improv ? (
          <ImprovView
            spec={improv}
            box={{ key: level.key, scale: level.scale, lo: level.lo, hi: level.hi }}
            onFinish={(r, n, m) => void onImprovFinish(r, n, m)}
          />
        ) : (
          <GameView spec={spec} onFinish={(r, m) => void onFinish(r, m)} />
        )}
      </div>
      {saved && (
        <p className="mt-3 text-sm text-cream-dim" aria-live="polite">
          {saved === "queued"
            ? "Saved on this phone; it will sync when you're back online."
            : saved.newBest
              ? "Saved. A new best."
              : "Saved."}
          {saved !== "queued" && saved.unlocked && levelById(saved.unlocked) && (
            <>
              {" "}
              <Link href={`/practice/scale-hero/level/${saved.unlocked}`} className="text-cat-practice underline">
                Level {levelNumber(saved.unlocked)} is open: {levelById(saved.unlocked)!.title} →
              </Link>
            </>
          )}
        </p>
      )}
    </article>
  );
}
