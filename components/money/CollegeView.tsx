"use client";

import { useMemo, useState } from "react";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { Kicker, MoneyEmptyState, SectionBand, useBoxSize } from "./ui";
import {
  kfmt,
  monthShort,
  niceStep,
  num,
} from "@/lib/money/view.ts";
import type { MoneyCollegeKid, MoneyCollegeYear } from "@/lib/money/types.ts";

function shortTierLabel(label: string, annual: number): string {
  const short = label.includes("Utah")
    ? "Utah in-state"
    : label.includes("WUE")
      ? "WUE / out-of-state"
      : "Private";
  return `${short} (${kfmt(annual)})`;
}

function monthIndex(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return y + (m - 1) / 12;
}

export default function CollegeView() {
  const { model, series } = useMoney();
  const [tierIdx, setTierIdx] = useState(0);
  const [hoverYr, setHoverYr] = useState<number | null>(null);
  const chartBox = useBoxSize();

  const col = model?.college ?? null;
  const tiers = useMemo(() => col?.tiers ?? [], [col]);
  const safeTierIdx = tierIdx < tiers.length ? tierIdx : 0;
  const activeTier = tiers[safeTierIdx] ?? null;

  const activeKids: MoneyCollegeKid[] = activeTier?.kids ?? col?.kids ?? [];
  const activeYears: MoneyCollegeYear[] = activeTier?.years ?? col?.years ?? [];

  if (!model || !series || (!col && !model.inputs?.kim_loans && !model.inputs?.kim)) {
    return (
      <>
        <MoneyNav active="college" />
        <MoneyEmptyState />
      </>
    );
  }

  const kim = model.inputs?.kim ?? null;
  const kimLoans = model.inputs?.kim_loans ?? null;
  const kimLoanDebt = model.debts.find((d) => /student/i.test(d.name)) ?? null;

  // Timeline axis: 2026.0 through end_year + 0.5 (e.g. 2044.5)
  const axisStart = 2026;
  const axisEnd = (col?.end_year ?? 2030) + 0.5;
  const axisSpan = Math.max(1, axisEnd - axisStart);
  const pct = (val: number) => Math.max(0, Math.min(100, ((val - axisStart) / axisSpan) * 100));

  const tickYears: number[] = [];
  for (let y = axisStart; y <= Math.floor(axisEnd); y += 3) {
    tickYears.push(y);
  }

  // Overlap bands: contiguous year spans where >= 2 kids are in school (based on kids' acad windows)
  const overlapBands: Array<{ start: number; end: number }> = [];
  if (col && col.kids.length >= 2) {
    for (let y = axisStart; y <= col.end_year; y++) {
      const mid = y + 0.2;
      const count = col.kids.filter((k) => {
        const s = k.start_year + 7 / 12;
        const e = k.end_year + 4 / 12;
        return s <= mid && mid <= e;
      }).length;
      if (count >= 2) {
        const prev = overlapBands[overlapBands.length - 1];
        if (prev && prev.end === y) prev.end = y + 1;
        else overlapBands.push({ start: y, end: y + 1 });
      } else {
        // Also check fall semester
        const fall = y + 0.75;
        const fallCount = col.kids.filter((k) => {
          const s = k.start_year + 7 / 12;
          const e = k.end_year + 4 / 12;
          return s <= fall && fall <= e;
        }).length;
        if (fallCount >= 2) {
          const prev = overlapBands[overlapBands.length - 1];
          if (prev && Math.abs(prev.end - (y + 0.6)) < 0.05) prev.end = y + 1;
          else overlapBands.push({ start: y + 0.6, end: y + 1 });
        }
      }
    }
  }

  // Active tier KPI totals
  const totalCost = activeTier?.total_cost ?? col?.totals.total_cost ?? 0;
  const from529 = activeTier?.from_529 ?? col?.totals.from_529 ?? 0;
  const fromCash = activeTier?.from_cash ?? col?.totals.from_cash ?? 0;
  const growth = activeTier?.growth ?? col?.totals.growth ?? 0;
  const utahCredit = activeTier?.utah_credit ?? col?.totals.utah_credit ?? 0;
  const isBaseTier = activeTier ? activeTier.base : true;

  // Annual Funding & my529 Balance SVG Chart geometry
  const W = chartBox.width;
  const H = 250;
  const narrow = W < 480;
  const margin = { l: narrow ? 44 : 54, r: 16, t: 18, b: 28 };
  const pw = Math.max(10, W - margin.l - margin.r);
  const ph = Math.max(10, H - margin.t - margin.b);
  const maxVal = Math.max(
    1,
    ...activeYears.map((y) => Math.max(y.total_from_fidelity, y.bal_529)),
  );
  const step = niceStep(maxVal, narrow ? 3 : 4);
  const topVal = Math.ceil(maxVal / step) * step;
  const yScale = (v: number) => margin.t + ph - (v / Math.max(1, topVal)) * ph;
  const yTicks: number[] = [];
  for (let v = 0; v <= topVal + 1; v += step) yTicks.push(v);

  const slotW = activeYears.length > 0 ? pw / activeYears.length : pw;
  const barW = Math.max(4, Math.min(26, slotW * 0.64));
  const barX = (idx: number) => margin.l + idx * slotW + (slotW - barW) / 2;
  const cxOf = (idx: number) => margin.l + idx * slotW + slotW / 2;
  const balLine = activeYears
    .map((yr, i) => `${cxOf(i).toFixed(1)},${yScale(yr.bal_529).toFixed(1)}`)
    .join(" ");

  const activeYrRow =
    hoverYr != null ? activeYears.find((y) => y.year === hoverYr) ?? null : null;

  return (
    <>
      <MoneyNav active="college" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-cream sm:text-3xl">
            Household Education
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-cream-dimmer">
            2026–{col?.end_year ?? 2044} · Kim&apos;s MSW &amp; {col?.kids.length ?? 4} kids&apos;
            college
          </p>
        </div>

        {tiers.length > 1 && (
          <div
            role="group"
            aria-label="College cost tier"
            className="flex flex-wrap gap-1 border border-rule bg-ink-raised/40 p-1"
          >
            {tiers.map((t, idx) => (
              <button
                key={t.label}
                type="button"
                aria-pressed={idx === safeTierIdx}
                onClick={() => setTierIdx(idx)}
                className={`whitespace-nowrap px-2.5 py-1 font-mono text-[10px] uppercase tracking-kicker transition-colors sm:text-[11px] ${
                  idx === safeTierIdx
                    ? "bg-cat-money/15 text-cat-money ring-1 ring-inset ring-cat-money/60"
                    : "text-cream-dim hover:text-cream"
                }`}
              >
                {shortTierLabel(t.label, t.annual_cost)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Section 1: 2026–2044 Timeline overlap strip */}
      <SectionBand className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-xl font-bold text-cream">Timeline</h3>
          <div className="flex flex-wrap gap-3 font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 bg-[var(--money-warn)]" />
              Kim MSW
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 bg-[var(--money-cash)]" />
              Kids
            </span>
            {overlapBands.length > 0 && (
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-3 bg-cream/10" />
                2+ in school
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          <div className="relative">
            {/* Overlap shading & Debt-free line behind all rows */}
            <div className="pointer-events-none absolute inset-y-0 left-[5.4rem] right-0 sm:left-[6.2rem]">
              {overlapBands.map((b, i) => (
                <div
                  key={i}
                  aria-hidden="true"
                  className="absolute inset-y-0 bg-cream/[0.06]"
                  style={{
                    left: `${pct(b.start).toFixed(2)}%`,
                    width: `${Math.max(0.5, pct(b.end) - pct(b.start)).toFixed(2)}%`,
                  }}
                />
              ))}
              {model.free && (
                <div
                  aria-hidden="true"
                  className="absolute -inset-y-1 border-l border-dashed border-[var(--money-cash)]/80"
                  style={{ left: `${pct(monthIndex(model.free)).toFixed(2)}%` }}
                >
                  <span className="ml-1 whitespace-nowrap font-mono text-[9px] uppercase tracking-kicker text-[var(--money-cash)]">
                    Debt-free {monthShort(model.free, "2044-12")}
                  </span>
                </div>
              )}
            </div>

            <div className="relative space-y-2 pt-4">
              {(kim || kimLoans) && (
                <div className="flex items-center gap-2">
                  <span className="w-20 shrink-0 truncate font-mono text-[11px] text-cream sm:w-24">
                    Kim · MSW
                  </span>
                  <div className="relative h-6 flex-1 bg-ink-raised/40">
                    <div
                      className="absolute inset-y-0.5 flex items-center overflow-hidden bg-[var(--money-warn)]/75 px-1.5 font-mono text-[10px] font-medium text-ink"
                      style={{
                        left: `${pct(2026 + 7 / 12).toFixed(2)}%`,
                        width: `${Math.max(2, pct(2028 + 4 / 12) - pct(2026 + 7 / 12)).toFixed(2)}%`,
                      }}
                    >
                      <span className="truncate">&apos;28</span>
                    </div>
                  </div>
                </div>
              )}

              {(col?.kids ?? []).map((k) => {
                const left = pct(k.start_year + 7 / 12);
                const width = Math.max(2, pct(k.end_year + 4 / 12) - left);
                return (
                  <div key={k.label} className="flex items-center gap-2">
                    <span className="w-20 shrink-0 truncate font-mono text-[11px] text-cream sm:w-24">
                      {k.label}
                    </span>
                    <div className="relative h-6 flex-1 bg-ink-raised/40">
                      <div
                        className="absolute inset-y-0.5 flex items-center overflow-hidden bg-[var(--money-cash)]/75 px-1.5 font-mono text-[10px] font-medium text-ink"
                        style={{
                          left: `${left.toFixed(2)}%`,
                          width: `${width.toFixed(2)}%`,
                        }}
                      >
                        <span className="truncate">
                          {k.start_year}–{String(k.end_year).slice(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom axis labels */}
            <div className="relative mt-2 h-4 pl-[5.4rem] sm:pl-[6.2rem]">
              <div className="relative h-full">
                {tickYears.map((y) => (
                  <span
                    key={y}
                    className="absolute -translate-x-1/2 font-mono text-[10px] tabular-nums text-cream-dimmer"
                    style={{ left: `${pct(y).toFixed(2)}%` }}
                  >
                    {y}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </SectionBand>

      {/* Section 2: Kim's MSW (2026–2028) */}
      {(kim || kimLoans) && (
        <SectionBand className="mt-6">
          <h3 className="font-display text-xl font-bold text-cream">Kim&apos;s MSW (2026–2028)</h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {kimLoans && (
              <div className="border border-rule bg-ink-raised/30 p-4">
                <Kicker>Loans &amp; payoff</Kicker>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums text-cream">
                  {num(kimLoans.total)}
                </div>
                <p className="mt-1 text-xs text-cream-dim">
                  {kimLoans.rate}% fixed federal unsubsidized · {num(kimLoans.now)} disbursed so far
                </p>
                <p className="mt-2 font-mono text-[11px] text-cream-dimmer">
                  {kimLoanDebt?.cleared ? (
                    <>
                      Cleared{" "}
                      <span className="font-semibold text-[var(--money-cash)]">
                        {monthShort(kimLoanDebt.cleared, model.horizon)}
                      </span>{" "}
                      with the rest of consumer debt
                    </>
                  ) : (
                    `Repayment starts ${monthShort(kimLoans.repay_from.slice(0, 7), model.horizon)} (${num(kimLoans.payment)}/mo)`
                  )}
                </p>
                {kimLoans.refunds.length > 0 && (
                  <p className="mt-1 font-mono text-[11px] text-cream-dimmer">
                    Next aid refund: {num(kimLoans.refunds[0][1])} ({kimLoans.refunds[0][0]})
                  </p>
                )}
              </div>
            )}

            {kim && (
              <div className="border border-rule bg-ink-raised/30 p-4">
                <Kicker>Post-grad income ramp</Kicker>
                <ul className="mt-2 space-y-2 text-xs">
                  {kim.steps.map((s) => (
                    <li
                      key={s.from}
                      className="flex items-baseline justify-between gap-3 border-b border-rule/60 pb-1.5 last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-cream">
                          {monthShort(s.from.slice(0, 7), "2044-12")}
                        </span>{" "}
                        <span className="text-cream-dim">{s.role.split(",")[0]}</span>
                      </div>
                      <span className="shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums text-[var(--money-cash)]">
                        {num(s.monthly)}/mo net
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 font-mono text-[10px] text-cream-dimmer">
                  {Math.round(kim.net_share * 100)}% take-home (today&apos;s dollars) · helps cash-flow
                  the kids&apos; degrees
                </p>
              </div>
            )}
          </div>
        </SectionBand>
      )}

      {/* Section 3: Kids' College Funding */}
      {col && (
        <SectionBand className="mt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-xl font-bold text-cream">Kids&apos; College Funding</h3>
            <p className="font-mono text-[11px] text-cream-dimmer">
              {num(activeTier?.annual_cost ?? col.annual_cost)}/yr ·{" "}
              {Math.round(col.tuition_inflation * 100)}% tuition infl. · my529{" "}
              {Math.round(col.return_rate * 100)}% return
            </p>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="border border-rule bg-ink-raised/30 p-3">
              <div className="font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                Total ({col.kids[0]?.start_year ?? ""}–{col.end_year})
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums text-cream">
                {num(totalCost)}
              </div>
              <div className="text-[11px] text-cream-dimmer">
                {col.kids.length} kids × 4 yrs
              </div>
            </div>
            <div className="border border-rule bg-ink-raised/30 p-3">
              <div className="font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                From my529
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums text-[var(--money-cash)]">
                {num(from529)}
              </div>
              <div className="text-[11px] text-cream-dimmer">
                {growth > 0 ? `incl. ${num(growth)} growth` : "tax-advantaged draw"}
              </div>
            </div>
            <div className="border border-rule bg-ink-raised/30 p-3">
              <div className="font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                Cash-flow
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums text-cream">
                {num(fromCash)}
              </div>
              <div className="text-[11px] text-cream-dimmer">Aug / Jan bills</div>
            </div>
            <div className="border border-rule bg-ink-raised/30 p-3">
              <div className="font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                Utah tax credits
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums text-[var(--money-cash)]">
                {num(utahCredit)}
              </div>
              <div className="text-[11px] text-cream-dimmer">
                {(col.utah_credit_rate * 100).toFixed(2)}% my529 credit
              </div>
            </div>
          </div>

          {isBaseTier && (
            <p className="mt-3 text-xs text-cream-dim">
              By {monthShort(model.horizon, model.horizon)}: Fidelity{" "}
              <span className="font-semibold tabular-nums text-cream">
                {num(col.horizon_cash_with)}
              </span>{" "}
              (vs{" "}
              <span className="tabular-nums text-cream">
                {num(col.horizon_cash_without)}
              </span>{" "}
              without college) +{" "}
              <span className="font-semibold tabular-nums text-[var(--money-cash)]">
                {num(col.horizon_529_balance)}
              </span>{" "}
              in my529 balances.
            </p>
          )}

          {/* Annual Outflow & my529 Balance SVG chart */}
          {activeYears.length > 0 && (
            <div className="mt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-mono text-[11px] text-cream-dim">
                  {activeYrRow ? (
                    <>
                      <span className="font-semibold text-cream">{activeYrRow.year}</span> (
                      {activeYrRow.kids_in_school} in school) · Billed {num(activeYrRow.billed)} ·
                      my529 in {num(activeYrRow.contrib)} · Cash-flow {num(activeYrRow.from_cash)} ·
                      Total out{" "}
                      <span className="font-semibold text-cream">
                        {num(activeYrRow.total_from_fidelity)}
                      </span>{" "}
                      · 529 bal{" "}
                      <span className="text-[var(--money-cash)]">
                        {num(activeYrRow.bal_529)}
                      </span>
                    </>
                  ) : (
                    "Annual Fidelity outflow & year-end my529 balance"
                  )}
                </p>
                <div className="flex flex-wrap gap-3 font-mono text-[10px] text-cream-dimmer">
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 bg-[var(--money-cash)]/55" />
                    my529 in
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 bg-[var(--money-warn)]/80" />
                    Cash-flow
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-0.5 w-3 bg-[var(--money-cash)]" />
                    529 bal
                  </span>
                </div>
              </div>

              <div ref={chartBox.ref} className="relative mt-2 h-[250px] w-full">
                {W > 0 && (
                  <svg
                    width={W}
                    height={H}
                    role="img"
                    aria-label="Annual college funding outflow and my529 balance"
                    className="overflow-visible text-[11px]"
                    onPointerLeave={() => setHoverYr(null)}
                  >
                    {yTicks.map((v) => (
                      <g key={v}>
                        <line
                          x1={margin.l}
                          x2={W - margin.r}
                          y1={yScale(v)}
                          y2={yScale(v)}
                          stroke={v === 0 ? "rgb(var(--cream-dimmer))" : "rgb(var(--rule))"}
                          strokeWidth={1}
                        />
                        <text
                          x={margin.l - 6}
                          y={yScale(v) + 4}
                          textAnchor="end"
                          fill="rgb(var(--cream-dimmer))"
                        >
                          {kfmt(v)}
                        </text>
                      </g>
                    ))}

                    {activeYears.map((yr, i) => {
                      const bx = barX(i);
                      const y0 = yScale(0);
                      const yContribTop = yScale(yr.contrib);
                      const yTotalTop = yScale(yr.contrib + yr.from_cash);
                      const isActive = hoverYr === yr.year;
                      const showLabel =
                        activeYears.length <= 8 ||
                        i === 0 ||
                        i === activeYears.length - 1 ||
                        (narrow ? i % 4 === 0 : i % 2 === 0);

                      return (
                        <g
                          key={yr.year}
                          className="cursor-pointer"
                          onPointerEnter={() => setHoverYr(yr.year)}
                          onClick={() => setHoverYr(yr.year)}
                        >
                          <rect
                            x={margin.l + i * slotW}
                            y={margin.t}
                            width={slotW}
                            height={ph}
                            fill={isActive ? "rgb(var(--cream))" : "transparent"}
                            opacity={isActive ? 0.05 : 0}
                          />
                          {yr.contrib > 0 && (
                            <rect
                              x={bx}
                              y={yContribTop}
                              width={barW}
                              height={Math.max(0, y0 - yContribTop)}
                              fill="var(--money-cash)"
                              opacity={isActive ? 0.78 : 0.45}
                            />
                          )}
                          {yr.from_cash > 0 && (
                            <rect
                              x={bx}
                              y={yTotalTop}
                              width={barW}
                              height={Math.max(0, yContribTop - yTotalTop)}
                              fill="var(--money-warn)"
                              opacity={isActive ? 0.95 : 0.75}
                            />
                          )}
                          {showLabel && (
                            <text
                              x={cxOf(i)}
                              y={margin.t + ph + 16}
                              textAnchor="middle"
                              fill="rgb(var(--cream-dimmer))"
                              fontSize={10}
                            >
                              &apos;{String(yr.year).slice(2)}
                            </text>
                          )}
                        </g>
                      );
                    })}

                    <polyline
                      points={balLine}
                      fill="none"
                      stroke="var(--money-cash)"
                      strokeWidth={2}
                      strokeLinejoin="round"
                      className="pointer-events-none"
                    />
                    {activeYears.map((yr, i) => (
                      <circle
                        key={`dot-${yr.year}`}
                        cx={cxOf(i)}
                        cy={yScale(yr.bal_529)}
                        r={hoverYr === yr.year ? 4.5 : 2.5}
                        fill="var(--money-cash)"
                        stroke="rgb(var(--ink))"
                        strokeWidth={1.5}
                        className="pointer-events-none"
                      />
                    ))}
                  </svg>
                )}
              </div>
            </div>
          )}

          {/* Per-kid table */}
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-cream text-cream-dimmer">
                  <th className="py-1.5 pr-3 text-left font-medium">Kid</th>
                  <th className="px-2 py-1.5 text-left font-medium">Years</th>
                  <th className="px-2 py-1.5 text-right font-medium">Total cost</th>
                  <th className="px-2 py-1.5 text-right font-medium">From 529</th>
                  <th className="px-2 py-1.5 text-right font-medium">Cash-flow</th>
                  <th className="py-1.5 pl-2 text-right font-medium">Peak 529</th>
                </tr>
              </thead>
              <tbody>
                {activeKids.map((k) => (
                  <tr key={k.label} className="border-b border-rule tabular-nums text-cream-dim">
                    <td className="py-1.5 pr-3 font-medium text-cream">{k.label}</td>
                    <td className="px-2 py-1.5 text-left font-mono text-[11px] text-cream-dimmer">
                      {k.start_year}–{k.end_year}
                    </td>
                    <td className="px-2 py-1.5 text-right text-cream">{num(k.total_cost)}</td>
                    <td className="px-2 py-1.5 text-right text-[var(--money-cash)]">
                      {num(k.from_529)}
                    </td>
                    <td className="px-2 py-1.5 text-right">{num(k.from_cash)}</td>
                    <td className="py-1.5 pl-2 text-right">{num(k.peak_529)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <details className="mt-3 text-xs">
            <summary className="cursor-pointer py-1 font-mono uppercase tracking-kicker text-cream-dim hover:text-cream">
              Year by year ({activeYears[0]?.year ?? ""}–{col.end_year})
            </summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-cream text-cream-dimmer">
                    <th className="py-1.5 pr-2 text-left font-medium">Year</th>
                    <th className="px-2 py-1.5 text-right font-medium">Kids</th>
                    <th className="px-2 py-1.5 text-right font-medium">Billed</th>
                    <th className="px-2 py-1.5 text-right font-medium">my529 in</th>
                    <th className="px-2 py-1.5 text-right font-medium">Cash-flow</th>
                    <th className="px-2 py-1.5 text-right font-medium">Total out</th>
                    <th className="py-1.5 pl-2 text-right font-medium">529 bal</th>
                  </tr>
                </thead>
                <tbody>
                  {activeYears.map((y) => (
                    <tr key={y.year} className="border-b border-rule tabular-nums text-cream-dim">
                      <td className="py-1.5 pr-2 font-medium text-cream">{y.year}</td>
                      <td className="px-2 py-1.5 text-right">{y.kids_in_school}</td>
                      <td className="px-2 py-1.5 text-right">{y.billed > 0 ? num(y.billed) : "—"}</td>
                      <td className="px-2 py-1.5 text-right">{num(y.contrib)}</td>
                      <td className="px-2 py-1.5 text-right">
                        {y.from_cash > 0 ? num(y.from_cash) : "—"}
                      </td>
                      <td className="px-2 py-1.5 text-right font-medium text-cream">
                        {num(y.total_from_fidelity)}
                      </td>
                      <td className="py-1.5 pl-2 text-right text-[var(--money-cash)]">
                        {num(y.bal_529)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </SectionBand>
      )}
    </>
  );
}
