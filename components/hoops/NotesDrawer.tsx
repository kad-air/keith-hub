/**
 * Consistent collapsed disclosure for secondary methodology, column legends,
 * caveats, and run provenance across `/hoops/sim` pages.
 */
export default function NotesDrawer({
  label = "Notes & method",
  summaryMeta,
  children,
  className = "mt-8 border-t border-rule/60 pt-3",
}: {
  label?: string;
  summaryMeta?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <details className={className}>
      <summary className="cursor-pointer select-none font-mono text-kicker uppercase tracking-kicker text-cream-dimmer hover:text-cream-dim">
        {label}
        {summaryMeta ? <span className="text-cream-dim"> · {summaryMeta}</span> : null}
      </summary>
      <div className="mt-3 space-y-2.5 text-meta leading-relaxed text-cream-dimmer">{children}</div>
    </details>
  );
}
