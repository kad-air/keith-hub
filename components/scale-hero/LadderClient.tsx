"use client";

// The Play tab: the level ladder. Each level opens once the one before has a
// star. Progress comes from the server (cached locally so it opens offline).

import Link from "next/link";
import { CHAPTERS, LEVELS, unlockedLevels } from "@/lib/scale-hero/levels";
import { useLadder } from "./runs";
import { ScaleHeroNav } from "./ScaleHeroNav";
import { useScaleHeroSettings } from "./useSettings";

export function LadderClient() {
  const [data] = useLadder();
  const [settings] = useScaleHeroSettings();
  const rows =
    data?.ladder ??
    (() => {
      const open = unlockedLevels({});
      return LEVELS.map((level) => ({
        level,
        progress: null,
        unlocked: open.has(level.id),
      }));
    })();
  const nextUp =
    rows.find((r) => r.unlocked && (r.progress?.bestStars ?? 0) === 0) ??
    rows.filter((r) => r.unlocked).at(-1);

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <h1 className="font-display text-2xl text-cream">Scale Hero</h1>
      <p className="mt-1 text-sm text-cream-dim">
        Play scales into the mic and get scored. One star opens the next level.
      </p>
      {(!settings.noiseFloorAt || !settings.latencyAt) && (
        <p className="mt-3 rounded border border-cat-practice/40 bg-cat-practice/10 p-3 text-sm text-cream-dim">
          First time? Open the{" "}
          <Link
            href="/practice/scale-hero/tuner"
            className="text-cream underline"
          >
            Tuner
          </Link>{" "}
          {!settings.noiseFloorAt && "and measure the noise floor"}
          {!settings.noiseFloorAt && !settings.latencyAt && ", then "}
          {!settings.latencyAt && (
            <>
              <Link
                href="/practice/scale-hero/calibrate"
                className="text-cream underline"
              >
                Calibrate
              </Link>{" "}
              the timing
            </>
          )}
          . Takes a minute.
        </p>
      )}

      <p className="mt-3 text-sm text-cream-dim">
        Want the same scale over and over in random keys and boxes?{" "}
        <Link
          href="/practice/scale-hero/endless"
          className="text-cat-practice underline"
        >
          Endless →
        </Link>
      </p>

      {CHAPTERS.map((ch) => {
        const chRows = rows.filter((r) => ch.ids.includes(r.level.id));
        const starred = chRows.filter(
          (r) => (r.progress?.bestStars ?? 0) >= 1,
        ).length;
        return (
          <section key={ch.title} className="mt-6" aria-label={ch.title}>
            <h2 className="flex items-baseline justify-between gap-2 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">
              <span>{ch.title}</span>
              <span>
                {starred}/{chRows.length}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-cream-dimmer">{ch.blurb}</p>
            <ol className="mt-2 space-y-2">
              {chRows.map(({ level, progress, unlocked }) => {
                const stars = progress?.bestStars ?? 0;
                const body = (
                  <div className="flex items-center gap-3">
                    <span className="w-8 shrink-0 font-display text-2xl text-cream-dim">
                      {rows.findIndex((r) => r.level.id === level.id) + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-lg text-cream">
                        {level.title}
                      </span>
                      <span className="block text-sm text-cream-dim">
                        {level.blurb}
                      </span>
                      <span className="block font-mono text-[0.65rem] text-cream-dimmer">
                        {level.bpm} bpm
                        {progress
                          ? ` · best ${progress.bestAccuracy}% · ${progress.plays} ${progress.plays === 1 ? "play" : "plays"}`
                          : ""}
                      </span>
                    </span>
                    <span
                      className="shrink-0 text-lg tracking-widest"
                      aria-label={unlocked ? `${stars} of 3 stars` : "locked"}
                    >
                      {unlocked ? (
                        <>
                          <span className="text-cat-practice">
                            {"★".repeat(stars)}
                          </span>
                          <span className="text-cream-dimmer/60">
                            {"★".repeat(3 - stars)}
                          </span>
                        </>
                      ) : (
                        <span className="font-mono text-xs uppercase tracking-kicker text-cream-dimmer">
                          locked
                        </span>
                      )}
                    </span>
                  </div>
                );
                return (
                  <li key={level.id}>
                    {unlocked ? (
                      <Link
                        href={`/practice/scale-hero/level/${level.id}`}
                        data-kb-item
                        className={`block rounded border p-3 transition-colors hover:border-cat-practice/70 ${
                          nextUp?.level.id === level.id
                            ? "border-cat-practice/70 bg-cat-practice/10"
                            : "border-rule/60 bg-ink-raised/30"
                        }`}
                      >
                        {body}
                      </Link>
                    ) : (
                      <div className="rounded border border-rule/40 p-3 opacity-60">
                        {body}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </article>
  );
}
