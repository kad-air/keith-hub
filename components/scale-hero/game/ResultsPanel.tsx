"use client";

import type { RunResults } from "@/lib/scale-hero/judge";
import { STAR_THRESHOLDS } from "@/lib/scale-hero/judge";
import { noteLabel } from "@/lib/scale-hero/notes";

const STRING = ["", "e", "B", "G", "D", "A", "E"];

export function ResultsPanel({ results: r, demo }: { results: RunResults; demo?: boolean }) {
  return (
    <section className="mt-4 rounded border border-rule/60 bg-ink-raised/30 p-4" aria-live="polite" aria-label="Results">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p className="font-display text-4xl text-cream">{r.accuracy}%</p>
        <p className="text-2xl tracking-widest text-cat-practice" aria-label={`${r.stars} of 3 stars`}>
          {"★".repeat(r.stars)}
          <span className="text-cream-dimmer">{"★".repeat(3 - r.stars)}</span>
        </p>
        {demo && <p className="font-mono text-xs uppercase tracking-kicker text-cream-dimmer">demo</p>}
      </div>
      <p className="mt-1 font-mono text-xs text-cream-dim">
        {r.counts.perfect} perfect · {r.counts.good} good · {r.counts.ok} ok · {r.counts.miss} missed
        {r.extras ? ` · ${r.extras} extra` : ""} · best combo {r.maxCombo} · {r.score} pts
      </p>
      <p className="mt-2 text-sm text-cream-dim">
        {r.tendency === null
          ? "Not enough hits to read your timing."
          : r.tendency === "on time"
            ? `Timing: on the beat (average ${r.meanOffsetMs! >= 0 ? "+" : ""}${r.meanOffsetMs} ms).`
            : `Timing: a little ${r.tendency}, ${Math.abs(r.meanOffsetMs!)} ms on average.`}
      </p>
      {r.trouble.length > 0 && (
        <p className="mt-1 text-sm text-cream-dim">
          Trouble spots:{" "}
          {r.trouble
            .map((t) => `${STRING[t.string]} string fret ${t.fret} (${noteLabel(t.midi)}${t.misses ? `, missed ${t.misses}` : ""}${t.oks ? `, late/early ${t.oks}` : ""})`)
            .join("; ")}
        </p>
      )}
      <p className="mt-2 text-xs text-cream-dimmer">
        Stars at {STAR_THRESHOLDS[0]}%, {STAR_THRESHOLDS[1]}% and {STAR_THRESHOLDS[2]}%.
      </p>
    </section>
  );
}
