"use client";

import { useScaleHeroSettings } from "./useSettings";

/** The click's loudness, beside Play. Takes effect on the next run. */
export function ClickVolume() {
  const [settings, save] = useScaleHeroSettings();
  return (
    <label className="ml-auto flex items-center gap-2 self-center font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dim">
      Click
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={settings.clickVolume}
        onChange={(e) => save({ clickVolume: Number(e.target.value) })}
        aria-label="Click volume"
        className="w-24 accent-cat-practice"
      />
    </label>
  );
}
