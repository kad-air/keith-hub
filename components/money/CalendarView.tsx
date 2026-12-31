"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { DaySummary, HealthDot, MoneyEmptyState } from "./ui";
import {
  DAY_MS,
  LONG,
  WD,
  addMonths,
  cap1,
  dayNum,
  eventTone,
  goalAt,
  goalLabel,
  idxAt,
  isoDay,
  kfmt,
  monthEnd,
  monthHealth,
  monthLong,
  num,
  parseDay,
  pointAt,
  shortEventLabel,
  ym,
} from "@/lib/money/view.ts";

export default function CalendarView() {
  const router = useRouter();
  const { model, series } = useMoney();
  const monthKeys = useMemo(
    () => (model?.days.months ?? []).map((r) => String(r[0])),
    [model],
  );
  const defaultMonth = useMemo(() => {
    if (!model || monthKeys.length === 0) return "";
    const cur = model.as_of.slice(0, 7);
    return monthKeys.includes(cur) ? cur : monthKeys[0];
  }, [model, monthKeys]);

  const [calMonth, setCalMonth] = useState<string>("");
  const [calSel, setCalSel] = useState<string | null>(null);

  if (!model || !series) {
    return (
      <>
        <MoneyNav active="calendar" />
        <MoneyEmptyState />
      </>
    );
  }

  const activeMonth = monthKeys.includes(calMonth) ? calMonth : defaultMonth;
  const { y, m } = ym(activeMonth);
  const first = new Date(y, m - 1, 1);
  const daysInMonth = monthEnd(activeMonth).getDate();
  const md = series.months.get(activeMonth);
  const cells = Array.from({ length: daysInMonth }, (_, k) => {
    const t = new Date(y, m - 1, k + 1);
    return { t, p: pointAt(series, t) };
  });
  const liveCells = cells.filter((c) => c.p != null);
  const selectedKey =
    calSel && calSel.startsWith(activeMonth) && liveCells.some((c) => c.p?.k === calSel)
      ? calSel
      : liveCells[0]?.p?.k ?? null;
  const selectedPoint = selectedKey ? pointAt(series, parseDay(selectedKey)) : null;

  const top = Math.max(...liveCells.map((c) => c.p!.cash), 1);
  const lo = Math.min(...liveCells.map((c) => c.p!.cash), 0);
  const base = lo - (top - lo) * 0.12;
  const tide = (v: number) =>
    top - base < 1 ? 100 : Math.max(0, Math.min(100, ((v - base) / (top - base)) * 100));
  const camt = (a: number) => (Math.abs(a) >= 1000 ? kfmt(Math.abs(a)) : num(Math.abs(a)));
  const goal = goalAt(model, activeMonth);
  const h = monthHealth(model, series, activeMonth);

  const allEvents = liveCells.flatMap((c) =>
    c.p!.today ? [] : series.events.get(c.p!.i) ?? [],
  );
  const earned = allEvents
    .filter((e) => (e.kind === "pay" || e.kind === "bonus" || e.kind === "stock" || e.kind === "other") && e.amount > 0)
    .reduce((s, e) => s + e.amount, 0);
  const checks = allEvents.filter((e) => e.kind === "pay").length;
  const lumps = allEvents.filter((e) => e.kind === "stock" || e.kind === "bonus").length;
  const hasBonus = allEvents.some((e) => e.kind === "bonus");
  const extra = -allEvents.filter((e) => e.kind === "extra").reduce((s, e) => s + e.amount, 0);
  const partial = liveCells.length > 0 && Boolean(liveCells[0].p?.today);

  const go = (key: string) => {
    setCalMonth(key);
    setCalSel(null);
  };

  return (
    <>
      <MoneyNav active="calendar" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl font-bold text-cream">
          {monthLong(activeMonth, model.horizon)}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={activeMonth === monthKeys[0]}
            onClick={() => go(addMonths(activeMonth, -1))}
            className="border border-rule px-2.5 py-1.5 text-xs text-cream hover:border-cat-money/60 disabled:opacity-40"
          >
            ‹ Earlier
          </button>
          <select
            aria-label="Go to a month"
            value={activeMonth}
            onChange={(e) => go(e.target.value)}
            className="border border-rule bg-ink px-2 py-1.5 text-xs text-cream"
          >
            {monthKeys.map((k) => (
              <option key={k} value={k}>
                {monthLong(k, model.horizon)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={activeMonth === monthKeys[monthKeys.length - 1]}
            onClick={() => go(addMonths(activeMonth, 1))}
            className="border border-rule px-2.5 py-1.5 text-xs text-cream hover:border-cat-money/60 disabled:opacity-40"
          >
            Later ›
          </button>
          <button
            type="button"
            disabled={activeMonth === defaultMonth}
            onClick={() => go(defaultMonth)}
            className="border border-rule px-2.5 py-1.5 text-xs text-cream hover:border-cat-money/60 disabled:opacity-40"
          >
            This month
          </button>
        </div>
      </div>

      {/* Month KPIs */}
      <div className="mt-4 grid grid-cols-2 border-t-2 border-cream sm:grid-cols-4">
        {h && (
          <div className="border-r border-rule py-2.5 pr-3">
            <div className="text-xs text-cream-dim">Above {goalLabel(model, activeMonth)}</div>
            <div className="mt-0.5 font-display text-xl font-bold text-cream">
              <HealthDot state={h.state} />
              {h.value}
            </div>
            <div className="text-[11px] text-cream-dimmer">{h.sub}</div>
          </div>
        )}
        <div className="py-2.5 pl-3 sm:border-r sm:border-rule sm:pr-3">
          <div className="text-xs text-cream-dim">Fidelity at month-end</div>
          <div className="mt-0.5 font-display text-xl font-bold tabular-nums text-cream">
            {md ? num(md.end) : "—"}
          </div>
          <div className="text-[11px] text-cream-dimmer">
            {md ? `from ${num(md.start)}${partial ? " today" : " at the start"}` : ""}
          </div>
        </div>
        <div className="border-r border-t border-rule py-2.5 pr-3 sm:border-t-0 sm:pl-3">
          <div className="text-xs text-cream-dim">Coming in</div>
          <div className="mt-0.5 font-display text-xl font-bold tabular-nums text-cream">
            {num(earned)}
          </div>
          <div className="text-[11px] text-cream-dimmer">
            {checks} paycheck{checks === 1 ? "" : "s"}
            {lumps
              ? `, ${lumps === 1 ? "a vest" : `${lumps} vests`}${hasBonus ? " with the bonus" : ""}`
              : ""}
            {partial ? " from tomorrow" : ""}
          </div>
        </div>
        <div className="border-t border-rule py-2.5 pl-3 sm:border-t-0">
          <div className="text-xs text-cream-dim">Extra to debt</div>
          <div className="mt-0.5 font-display text-xl font-bold tabular-nums text-cream">
            {extra > 0.5 ? num(extra) : "None"}
          </div>
          <div className="text-[11px] text-cream-dimmer">
            {md && md.refill > 0.5
              ? `after ${num(md.refill)} of vest cash went back into Fidelity`
              : extra > 0.5
                ? "the day after vest cash lands"
                : md && md.carried > 0.5
                  ? `cards on minimums; ${num(md.carried)} stays on them`
                  : "each card's charges and minimum, nothing more"}
          </div>
        </div>
      </div>

      {/* Calendar grid + day panel */}
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <div className="grid grid-cols-7 pb-1 text-[11px] text-cream-dimmer">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <span key={d} className="pl-1 sm:pl-2">
                {d}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 border-l border-t-2 border-l-rule border-t-cream">
            {Array.from({ length: first.getDay() }).map((_, k) => (
              <div
                key={`pad-${k}`}
                aria-hidden="true"
                className="min-h-[60px] border-b border-r border-rule sm:min-h-[96px]"
              />
            ))}
            {cells.map(({ t, p }) => {
              const dnum = t.getDate();
              if (!p) {
                return (
                  <div
                    key={dnum}
                    className="min-h-[60px] border-b border-r border-rule p-1 text-xs text-cream-dimmer sm:min-h-[96px] sm:p-1.5"
                  >
                    {dnum}
                  </div>
                );
              }
              const evs = p.today
                ? []
                : (series.events.get(p.i) ?? [])
                    .filter((e) => Math.abs(e.amount) >= 0.5)
                    .slice()
                    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
              const lump = evs.some((e) => e.kind === "stock" || e.kind === "bonus");
              const isLow = Boolean(md && !p.today && t.getDate() === md.lowDay);
              const isNeg = p.cash < -0.5;
              const isUnder = !isNeg && p.cash < goal - 0.5;
              const selected = p.k === selectedKey;

              return (
                <button
                  key={p.k}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${WD[t.getDay()]} ${LONG[t.getMonth()]} ${dnum}: Fidelity ${num(p.cash)}${evs.length ? `, ${evs.length} event${evs.length > 1 ? "s" : ""}` : ""}${isLow ? ", the month's lowest day" : ""}`}
                  onClick={() => setCalSel(p.k)}
                  className={`relative flex min-h-[60px] flex-col gap-0.5 overflow-hidden border-b border-r border-rule p-1 text-left text-[11px] leading-tight transition-colors sm:min-h-[96px] sm:p-1.5 ${
                    selected ? "z-10 outline outline-2 -outline-offset-2 outline-cream" : "hover:bg-ink-raised/50"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0"
                    style={{
                      height: `${tide(p.cash).toFixed(1)}%`,
                      background: lump ? "var(--money-tide2)" : "var(--money-tide)",
                    }}
                  />
                  <div className="relative flex flex-col justify-between gap-0.5 sm:flex-row sm:items-baseline">
                    <span
                      className={`text-xs ${
                        p.today
                          ? "inline-block w-fit rounded-full bg-cream px-1.5 font-semibold text-ink"
                          : "font-semibold text-cream"
                      }`}
                    >
                      {dnum}
                    </span>
                    <span
                      className={`whitespace-nowrap tabular-nums ${
                        isNeg
                          ? "font-bold text-[var(--money-debt)]"
                          : isUnder
                            ? "font-semibold text-[var(--money-warn)]"
                            : isLow
                              ? "font-bold text-cream"
                              : "text-cream-dim"
                      }`}
                    >
                      <span className="hidden sm:inline">{num(p.cash)}</span>
                      <span className="sm:hidden">{kfmt(p.cash)}</span>
                    </span>
                  </div>
                  <div className="relative mt-0.5 hidden space-y-0.5 sm:block">
                    {evs.slice(0, 3).map((e, i) => {
                      const tone = eventTone(e.kind, e.amount);
                      return (
                        <div
                          key={i}
                          className={`flex justify-between gap-1 text-[10px] ${
                            tone === "in"
                              ? "font-semibold text-[var(--money-cash)]"
                              : tone === "dbt"
                                ? "font-semibold text-[var(--money-debt)]"
                                : "text-cream-dim"
                          }`}
                        >
                          <span className="overflow-hidden text-ellipsis whitespace-nowrap">
                            {cap1(shortEventLabel(e.label))}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            {e.amount < 0 ? "−" : "+"}
                            {camt(e.amount)}
                          </span>
                        </div>
                      );
                    })}
                    {evs.length > 3 && (
                      <div className="text-[10px] text-cream-dimmer">
                        {evs.length - 3} more
                      </div>
                    )}
                  </div>
                  <div className="relative mt-auto flex gap-1 sm:hidden">
                    {evs.slice(0, 4).map((e, i) => {
                      const tone = eventTone(e.kind, e.amount);
                      return (
                        <span
                          key={i}
                          className={`h-1.5 w-1.5 rounded-full ${
                            tone === "in"
                              ? "bg-[var(--money-cash)]"
                              : tone === "dbt"
                                ? "bg-[var(--money-debt)]"
                                : "bg-cream-dim"
                          }`}
                        />
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-cream-dimmer">
            Where Fidelity closes each day, with every bill and card payment on its day and nothing
            borrowed to hold it up. Figures under the month&apos;s goal are amber, under zero red;
            the month&apos;s lowest is bold. Shading runs from the month&apos;s lowest day to its
            highest.
          </p>
        </div>

        <aside className="border-t-2 border-cream pt-3" aria-live="polite">
          {selectedPoint && (
            <DaySummary
              d={selectedPoint}
              series={series}
              onSeeWeek={() => {
                const mon = new Date(
                  selectedPoint.t.getFullYear(),
                  selectedPoint.t.getMonth(),
                  selectedPoint.t.getDate() - ((selectedPoint.t.getDay() + 6) % 7),
                );
                const endIdx = Math.min(series.points.length - 1, idxAt(series, isoDay(mon)) + 6);
                const startIdx = Math.max(0, endIdx - 6);
                const from = series.points[startIdx].k;
                const to = series.points[endIdx].k;
                void DAY_MS;
                void dayNum;
                router.push(`/money/days?from=${from}&to=${to}`);
              }}
            />
          )}
        </aside>
      </div>
    </>
  );
}
