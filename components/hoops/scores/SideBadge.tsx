export default function SideBadge({ side }: { side: "away" | "home" }) {
  const cls =
    side === "home"
      ? "border-rule-strong bg-ink-hover/80 font-medium text-cream"
      : "border-rule/60 text-cream-dimmer";
  return (
    <span
      className={`inline-block shrink-0 rounded-sm border px-1.5 py-[2px] font-mono text-kicker uppercase leading-none tracking-kicker ${cls}`}
    >
      {side === "home" ? "Home" : "Away"}
    </span>
  );
}
