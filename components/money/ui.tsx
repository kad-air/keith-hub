"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { MonthHealthView, DayPoint, MoneySeries } from "@/lib/money/view.ts";
import { LONG, WD, dayLong, num, ord, signed } from "@/lib/money/view.ts";

export function useBoxSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize((prev) =>
        Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1
          ? prev
          : { width: Math.round(r.width), height: Math.round(r.height) },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width: size.width, height: size.height };
}

export function HealthDot({ state }: { state: MonthHealthView["state"] }) {
  const cls =
    state === "short"
      ? "bg-[var(--money-debt)]"
      : state === "under" || state === "min"
        ? "bg-[var(--money-warn)]"
        : "bg-[var(--money-cash)]";
  return (
    <span
      aria-hidden="true"
      className={`mr-1.5 inline-block h-[0.45em] w-[0.45em] rounded-full align-[0.12em] ${cls}`}
    />
  );
}

export function MoneyEmptyState() {
  return (
    <section className="border border-rule bg-ink-raised/60 p-6">
      <h2 className="font-display text-2xl text-cream">No forecast pushed yet</h2>
      <p className="mt-2 max-w-prose text-sm text-cream-dim">
        The Mac Mini pushes derived forecast figures here each morning (and whenever hand-kept
        inputs change) via <code className="font-mono text-xs">make push-hub</code>. Raw Monarch
        data, statements, and RSU documents stay on the Mac.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          href="/money/how"
          className="border border-cat-money/70 px-3 py-1.5 font-mono text-xs uppercase tracking-kicker text-cat-money hover:bg-cat-money/10"
        >
          Monarch connection &amp; setup
        </Link>
      </div>
    </section>
  );
}

export function SectionBand({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={`border-t border-rule pt-6 ${className}`}>{children}</section>;
}

export function DaySummary({
  d,
  series,
  onSeeWeek,
}: {
  d: DayPoint;
  series: MoneySeries;
  onSeeWeek?: () => void;
}) {
  const evs = d.today
    ? []
    : (series.events.get(d.i) ?? [])
        .filter((e) => Math.abs(e.amount) >= 0.5)
        .slice()
        .sort((a, b) => b.amount - a.amount);
  const chs = d.today ? [] : series.charges.get(d.i) ?? [];
  const mo = series.months.get(d.k.slice(0, 7));
  const rf = d.today ? 0 : series.refills.get(d.i) ?? 0;

  return (
    <div className="text-sm leading-relaxed">
      <p className="font-semibold text-cream">
        {WD[d.t.getDay()]}, {dayLong(d.t)}
        {d.today ? ", today" : ""}
      </p>
      <div className="mt-1.5 space-y-0.5 tabular-nums">
        <div className="flex justify-between gap-4">
          <span className="flex items-center gap-1.5 text-cream-dim">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--money-cash)]" />
            Fidelity, end of day
          </span>
          <span className="text-cream">{num(d.cash)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="flex items-center gap-1.5 text-cream-dim">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--money-debt)]" />
            Debt
          </span>
          <span className="text-cream">{num(d.debt)}</span>
        </div>
      </div>

      {evs.length > 0 ? (
        <div className="mt-2 space-y-0.5 border-t border-rule pt-2 tabular-nums">
          {evs.slice(0, 12).map((e, idx) => (
            <div key={idx} className="flex justify-between gap-4 text-xs">
              <span className="text-cream-dim">{e.label}</span>
              <span className={e.amount > 0 ? "font-semibold text-[var(--money-cash)]" : "text-cream"}>
                {signed(e.amount)}
              </span>
            </div>
          ))}
          {evs.length > 12 && (
            <p className="text-xs text-cream-dimmer">and {evs.length - 12} more</p>
          )}
        </div>
      ) : (
        !d.today && (
          <p className="mt-2 border-t border-rule pt-2 text-xs text-cream-dim">
            Nothing lands or leaves on its own today; only everyday spending.
          </p>
        )
      )}

      {rf > 0 && (
        <p className="mt-1.5 text-xs text-cream-dim">
          {num(rf)} of the vest cash goes back into Fidelity first, before any extra to debt.
        </p>
      )}
      {chs.length > 0 && (
        <p className="mt-1.5 text-xs text-cream-dim">
          Charged to cards:{" "}
          {chs.map((c) => `${c.label} ${num(c.amount)} (${c.card})`).join(", ")}
        </p>
      )}
      {mo && !d.today && (
        <p className="mt-2 border-t border-rule pt-2 text-xs text-cream-dimmer">
          {LONG[d.t.getMonth()]}: lowest {num(mo.low)} on the {ord(mo.lowDay)}; about{" "}
          {num(mo.daily)} a day of everyday spending leaves checking.
        </p>
      )}
      {onSeeWeek && (
        <button
          type="button"
          onClick={onSeeWeek}
          className="mt-3 border border-rule-strong px-3 py-1.5 text-xs font-medium text-cream hover:border-cat-money/60"
        >
          See this week on the chart
        </button>
      )}
    </div>
  );
}
