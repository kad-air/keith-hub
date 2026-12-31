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

export function Kicker({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer ${className}`}
    >
      {children}
    </div>
  );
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
      <p className="mt-1.5 max-w-prose text-sm text-cream-dim">
        Run <code className="font-mono text-xs text-cream">make push-hub</code> in{" "}
        <code className="font-mono text-xs text-cream">~/Code/money</code> on the Mac Mini.
      </p>
      <div className="mt-4">
        <Link
          href="/money/status"
          className="inline-block border border-cat-money/70 px-3 py-1.5 font-mono text-xs uppercase tracking-kicker text-cat-money hover:bg-cat-money/10"
        >
          Status &amp; setup
        </Link>
      </div>
    </section>
  );
}

export function SectionBand({
  children,
  className = "",
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`border-t border-rule pt-6 ${className}`}>
      {children}
    </section>
  );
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
        {d.today ? " · today" : ""}
      </p>
      <div className="mt-1.5 space-y-0.5 tabular-nums">
        <div className="flex justify-between gap-4">
          <span className="flex items-center gap-1.5 text-cream-dim">
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--money-cash)]" />
            Fidelity (EOD)
          </span>
          <span className="text-cream">{num(d.cash)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="flex items-center gap-1.5 text-cream-dim">
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--money-debt)]" />
            Total debt
          </span>
          <span className="text-cream">{num(d.debt)}</span>
        </div>
      </div>

      {evs.length > 0 ? (
        <div className="mt-2 space-y-0.5 border-t border-rule pt-2 tabular-nums">
          {evs.slice(0, 12).map((e, idx) => (
            <div key={idx} className="flex justify-between gap-4 text-xs">
              <span className="text-cream-dim">{e.label}</span>
              <span
                className={
                  e.amount > 0 ? "font-semibold text-[var(--money-cash)]" : "text-cream"
                }
              >
                {signed(e.amount)}
              </span>
            </div>
          ))}
          {evs.length > 12 && (
            <p className="text-xs text-cream-dimmer">+{evs.length - 12} more</p>
          )}
        </div>
      ) : (
        !d.today && (
          <p className="mt-2 border-t border-rule pt-2 text-xs text-cream-dim">
            No scheduled items (everyday spend only).
          </p>
        )
      )}

      {rf > 0 && (
        <p className="mt-1.5 text-xs text-cream-dim">
          Vest refill to Fidelity: <span className="tabular-nums text-cream">{num(rf)}</span>
        </p>
      )}
      {chs.length > 0 && (
        <p className="mt-1.5 text-xs text-cream-dim">
          On cards: {chs.map((c) => `${c.label} ${num(c.amount)} (${c.card})`).join(", ")}
        </p>
      )}
      {mo && !d.today && (
        <p className="mt-2 border-t border-rule pt-2 font-mono text-[11px] text-cream-dimmer">
          {LONG[d.t.getMonth()]} low {num(mo.low)} ({ord(mo.lowDay)}) · ~{num(mo.daily)}/day
          checking spend
        </p>
      )}
      {onSeeWeek && (
        <button
          type="button"
          onClick={onSeeWeek}
          className="mt-3 border border-rule-strong px-2.5 py-1 font-mono text-[11px] uppercase tracking-kicker text-cream hover:border-cat-money/60"
        >
          Zoom to week →
        </button>
      )}
    </div>
  );
}
