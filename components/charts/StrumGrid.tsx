// One bar of strumming as eight eighth-note cells: D down, U up, - rest.
// The pattern is the AI reading's guess for a section (lib/chart-analysis.ts),
// so it is drawn small and labelled a suggestion wherever it appears.

const COUNT = ["1", "&", "2", "&", "3", "&", "4", "&"];

export function StrumGrid({ pattern, label, className = "" }: { pattern: string; label?: string; className?: string }) {
  const cells = pattern.toUpperCase().padEnd(8, "-").slice(0, 8).split("");
  return (
    <span
      className={`inline-flex items-center gap-1.5 align-middle font-mono text-[11px] leading-none not-italic ${className}`}
      aria-label={`${label ? label + " strum" : "Strum"}: ${cells.map((c) => (c === "D" ? "down" : c === "U" ? "up" : "rest")).join(", ")}`}
      title="Suggested strum (eighth notes)"
    >
      {label && <span className="uppercase tracking-kicker text-cream-dimmer">{label}</span>}
      <span className="inline-flex overflow-hidden rounded-sm border border-rule/60" aria-hidden>
        {cells.map((c, i) => (
          <span
            key={i}
            className={`flex w-[1.35rem] flex-col items-center gap-0.5 py-0.5 ${i % 2 === 0 ? "bg-cat-practice/5" : ""} ${i > 0 ? "border-l border-rule/30" : ""}`}
          >
            <span className={c === "-" ? "text-cream-dimmer" : "text-cream"}>{c === "D" ? "↓" : c === "U" ? "↑" : "·"}</span>
            <span className="text-[8px] text-cream-dimmer">{COUNT[i]}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
