"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { HealthDot, Kicker, MoneyEmptyState, SectionBand, useBoxSize } from "./ui";
import {
  DAY_MS,
  MON,
  addMonths,
  atEnd,
  cap1,
  dayLong,
  dayShort,
  extraIn,
  goalLabel,
  kfmt,
  listWords,
  monthEnd,
  monthHealth,
  monthLong,
  monthShort,
  niceStep,
  num,
  ord,
  signed,
  ym,
} from "@/lib/money/view.ts";
import type { MoneyPayment } from "@/lib/money/types.ts";

const SV_LOAN = "color-mix(in srgb, var(--money-debt) 38%, rgb(var(--ink)))";

function splitParts(p: MoneyPayment, goalLbl: string) {
  return [
    ...(p.refill >= 1
      ? [{ name: `Fidelity refill (${goalLbl})`, v: p.refill, done: false, fill: true }]
      : []),
    ...p.to.map(([name, v, done]) => ({ name, v, done: Boolean(done), fill: false })),
  ];
}

export default function PlanView() {
  const router = useRouter();
  const { model, series, liveOverlay } = useMoney();
  const longBox = useBoxSize();
  const svBox = useBoxSize();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [svHoverIdx, setSvHoverIdx] = useState<number | null>(null);
  const [vestFilter, setVestFilter] = useState<"all" | "awarded" | "projected">("all");
  const pointerTypeRef = useRef("mouse");
  const lastTapRef = useRef<string | null>(null);

  const chartPoints = useMemo(() => {
    if (!model || !series) return [];
    return [
      {
        m: null as string | null,
        t: series.asOf,
        debt: series.points[0].debt,
        cash: series.points[0].cash,
        stock: 0,
        bonus: 0,
      },
      ...series.monthRows.map((r) => {
        const e = atEnd(series, r.m);
        return { m: r.m, t: monthEnd(r.m), debt: e.debt, cash: e.cash, stock: r.stock, bonus: r.bonus };
      }),
    ];
  }, [model, series]);

  if (!model || !series) {
    return (
      <>
        <MoneyNav active="plan" />
        <MoneyEmptyState />
      </>
    );
  }

  const endPt = series.points[series.points.length - 1];
  const liveDebt = liveOverlay?.debtTotal ?? null;
  const payments = model.payments ?? [];
  const firstPay = payments[0] ?? null;
  const goneCount = firstPay ? firstPay.to.filter((t) => t[2]).length : 0;

  // Longview Debt & Cash chart geometry (moved from Overview)
  const W = longBox.width;
  const H = Math.max(250, longBox.height || 320);
  const narrow = W < 520;
  const margin = { l: narrow ? 42 : 54, r: narrow ? 38 : 54, t: 24, b: 28 };
  const pw = Math.max(10, W - margin.l - margin.r);
  const ph = Math.max(10, H - margin.t - margin.b);
  const T0 = chartPoints[0]?.t.getTime() ?? 0;
  const T1 = chartPoints[chartPoints.length - 1]?.t.getTime() ?? 1;
  const x = (t: number) => margin.l + ((t - T0) / Math.max(1, T1 - T0)) * pw;
  const withoutCollegePoints = (model.college?.without_cash ?? []).map(([m, cash]) => ({
    m,
    t: monthEnd(m),
    cash,
  }));
  const withoutCollegeMap = new Map(withoutCollegePoints.map((p) => [p.m, p.cash]));

  const hiVal = Math.max(
    1,
    ...chartPoints.map((p) => Math.max(p.debt, p.cash)),
    ...withoutCollegePoints.map((p) => p.cash),
    liveDebt ?? 0,
  );
  const step = niceStep(hiVal, narrow ? 3 : 4);
  const topVal = Math.ceil(hiVal / step) * step;
  const botVal = Math.min(0, 1.15 * Math.min(0, ...chartPoints.map((p) => p.cash)));
  const y = (v: number) => margin.t + ph - ((v - botVal) / Math.max(1, topVal - botVal)) * ph;

  const yTicks: number[] = [];
  for (let v = Math.ceil(botVal / step) * step; v <= topVal + 1; v += step) yTicks.push(v);

  const yearsShown = (T1 - T0) / (365 * DAY_MS);
  const yrSkip = narrow && yearsShown > 5 ? 2 : 1;
  const yrTicks: Array<{ yr: number; xx: number }> = [];
  for (let yr = series.asOf.getFullYear() + 1; new Date(yr, 0, 1).getTime() <= T1; yr++) {
    if (!((yr - series.asOf.getFullYear() - 1) % yrSkip)) {
      yrTicks.push({ yr, xx: x(new Date(yr, 0, 1).getTime()) });
    }
  }
  const debtLine = chartPoints.map((p) => `${x(p.t.getTime())},${y(p.debt)}`).join(" ");
  const cashLine = chartPoints.map((p) => `${x(p.t.getTime())},${y(p.cash)}`).join(" ");
  const withoutLine = withoutCollegePoints
    .map((p) => `${x(p.t.getTime())},${y(p.cash)}`)
    .join(" ");
  const hoverPt = hoverIdx != null ? chartPoints[hoverIdx] : null;
  const hoverMo = hoverPt?.m ? series.months.get(hoverPt.m) : null;
  const pickNearest = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left;
    let best = 0;
    let bestD = Infinity;
    chartPoints.forEach((p, i) => {
      const d = Math.abs(x(p.t.getTime()) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  // Pay-order ladder geometry
  const L = model.debts;
  const N = Math.max(1, ...L.map((d) => d.path.length));
  const pathFrom = model.path_from ?? model.as_of.slice(0, 7);
  const atMonth = (key: string) => {
    const a = ym(pathFrom);
    const b = ym(key);
    return (b.y - a.y) * 12 + b.m - a.m;
  };
  const pctX = (i: number) => Math.max(0, Math.min(100, (i / N) * 100));
  const paySum = (p: MoneyPayment) => p.refill + p.to.reduce((s, t) => s + t[1], 0);
  const bigPays = payments.filter((p) => paySum(p) >= 1000);
  const nextPayMonth = firstPay?.month ?? null;
  const totalNow = L.reduce((sum, d) => {
    const lv =
      d.id_hash && liveOverlay?.debtByHash && d.id_hash in liveOverlay.debtByHash
        ? liveOverlay.debtByHash[d.id_hash]
        : null;
    return sum + (lv ?? d.balance);
  }, 0);

  // Scenario dot plot geometry
  const scenarios = model.scenarios;
  const ends = scenarios.map((s) => (s.free ? monthEnd(s.free) : null));
  const known = ends.filter((e): e is Date => Boolean(e));
  const minT = known.length ? new Date(Math.min(...known.map(Number))) : new Date();
  const maxT = known.length ? new Date(Math.max(...known.map(Number))) : new Date();
  const loYear = new Date(minT.getFullYear(), 0, 1);
  const hiYear = new Date(Math.max(maxT.getFullYear() + 1, loYear.getFullYear() + 2), 0, 1);
  const anyNever = ends.some((e) => !e);
  const dotPos = (t: Date | null) =>
    t
      ? ((t.getTime() - loYear.getTime()) / Math.max(1, hiYear.getTime() - loYear.getTime())) *
        (anyNever ? 92 : 100)
      : 98;
  const yearTicks: number[] = [];
  const spanYrs = hiYear.getFullYear() - loYear.getFullYear();
  for (let yr = loYear.getFullYear(); yr <= hiYear.getFullYear(); yr++) {
    if (spanYrs <= 4 || (yr - loYear.getFullYear()) % 2 === 0) yearTicks.push(yr);
  }

  // Monthly debt payments chart (service block)
  const svc = model.service ?? null;
  const svW = svBox.width;
  const svH = Math.max(220, svBox.height || 260);
  const svNarrow = svW < 520;
  const svM = { l: svNarrow ? 42 : 52, r: svNarrow ? 10 : 16, t: 24, b: 28 };
  const svPW = Math.max(10, svW - svM.l - svM.r);
  const svPH = Math.max(10, svH - svM.t - svM.b);
  const svMonths = svc?.months ?? [];
  const svBW = svMonths.length > 0 ? svPW / svMonths.length : 0;
  const svGap = Math.min(3, svBW * 0.18);
  const svTop0 = Math.max(1, ...svMonths.map((r) => r[1]));
  const svStep = niceStep(svTop0, svNarrow ? 3 : 4);
  const svTop = Math.ceil(svTop0 / svStep) * svStep;
  const svY = (v: number) => svM.t + svPH - (Math.max(0, v) / svTop) * svPH;
  const svX = (i: number) => svM.l + i * svBW;
  const svYTicks: number[] = [];
  for (let v = 0; v <= svTop + 0.5; v += svStep) svYTicks.push(v);

  const svcBare = svMonths.filter((m) => m[3] < 0.5);
  const svcFloor = svcBare[0] ?? null;
  const svcLoans = svc?.by.filter((b) => b.kind === "loan") ?? [];
  const svcInst = svc?.installments[0] ?? 0;

  // Card strategy (moved from Overview)
  const spend = model.spend ?? null;
  const hold = model.hold ?? null;
  const curGoal = goalLabel(model);
  const appleZero = spend?.apple.find((a) => a[1] <= 0.5);
  const spendPeaksAfter =
    spend?.limit && spend.peaks.length
      ? spend.peaks.filter((p) => p[0] >= spend.plan.from)
      : [];
  const topPeak = spendPeaksAfter.length
    ? spendPeaksAfter.reduce((a, b) => (b[1] > a[1] ? b : a))
    : null;

  const kimCol = model.years.some((r) => r.kim > 0.5);

  return (
    <>
      <MoneyNav active="plan" />

      {/* Header + 3-tile multi-year summary */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-bold text-cream sm:text-3xl">Debt Plan</h2>
        {model.free && (
          <p className="font-mono text-[0.68rem] uppercase tracking-kicker text-cream-dim">
            Debt-free {monthShort(model.free, model.horizon)} · {num(endPt.cash)} cash by{" "}
            {model.horizon.slice(0, 4)}
          </p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 border-y border-rule border-t-2 border-t-cream sm:grid-cols-3">
        <div className="border-r border-rule py-3 pr-4">
          <Kicker>Debt-free</Kicker>
          <div className="mt-1 font-display text-2xl font-bold text-cream sm:text-3xl">
            {model.free ? monthShort(model.free, model.horizon) : "—"}
          </div>
          <div className="mt-0.5 text-xs text-cream-dimmer">{model.after || "Stays clear"}</div>
        </div>
        <div className="py-3 pl-4 sm:border-r sm:border-rule sm:pr-4">
          <Kicker>Cash by {model.horizon.slice(0, 4)}</Kicker>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-cream sm:text-3xl">
            {num(endPt.cash)}
          </div>
          <div className="mt-0.5 text-xs text-cream-dimmer">After debt · uninvested cash</div>
        </div>
        <div className="col-span-2 border-t border-rule py-3 sm:col-span-1 sm:border-t-0 sm:pl-4">
          <Kicker>Cleared next vest</Kicker>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-cream sm:text-3xl">
            {goneCount}
          </div>
          <div className="mt-0.5 text-xs text-cream-dimmer">
            {firstPay ? `In ${monthShort(firstPay.month, model.horizon)} vests` : "None upcoming"}
          </div>
        </div>
      </div>

      {/* Longview Debt & Cash month-end chart */}
      <SectionBand className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h3 className="font-display text-xl font-bold text-cream">Debt &amp; Cash</h3>
          <div className="flex flex-wrap gap-4 font-mono text-[11px] text-cream-dim">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 bg-[var(--money-debt)]" />
              Debt
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 bg-[var(--money-cash)]" />
              Fidelity
            </span>
            {withoutCollegePoints.length > 1 && (
              <span className="flex items-center gap-1.5 text-cream-dimmer">
                <span className="inline-block h-0 w-4 border-t border-dashed border-[var(--money-cash)]/50" />
                without college
              </span>
            )}
          </div>
        </div>

        <div ref={longBox.ref} className="relative mt-3 h-[280px] w-full sm:h-[340px]">
          {W > 0 && (
            <svg
              width={W}
              height={H}
              role="img"
              aria-label="Debt and Fidelity checking at each month-end"
              className="overflow-visible text-[12px]"
            >
              {yTicks.map((v) => (
                <g key={v}>
                  <line
                    x1={margin.l}
                    x2={W - margin.r}
                    y1={y(v)}
                    y2={y(v)}
                    stroke={v === 0 ? "rgb(var(--cream-dimmer))" : "rgb(var(--rule))"}
                    strokeWidth={1}
                  />
                  <text
                    x={margin.l - 8}
                    y={y(v) + 4}
                    textAnchor="end"
                    fill="rgb(var(--cream-dimmer))"
                  >
                    {kfmt(v)}
                  </text>
                </g>
              ))}
              {yrTicks.map(({ yr, xx }) => (
                <g key={yr}>
                  <line
                    x1={xx}
                    x2={xx}
                    y1={margin.t + ph}
                    y2={margin.t + ph + 5}
                    stroke="rgb(var(--cream-dimmer))"
                  />
                  <text
                    x={xx}
                    y={margin.t + ph + 19}
                    textAnchor="middle"
                    fill="rgb(var(--cream-dimmer))"
                  >
                    {yr}
                  </text>
                </g>
              ))}
              <polygon
                points={`${x(T0)},${y(0)} ${debtLine} ${x(T1)},${y(0)}`}
                fill="var(--money-debt)"
                opacity={0.12}
              />
              <polyline
                points={debtLine}
                fill="none"
                stroke="var(--money-debt)"
                strokeWidth={2.25}
                strokeLinejoin="round"
              />
              <polygon
                points={`${x(T0)},${y(0)} ${cashLine} ${x(T1)},${y(0)}`}
                fill="var(--money-cash)"
                opacity={0.12}
              />
              <polyline
                points={cashLine}
                fill="none"
                stroke="var(--money-cash)"
                strokeWidth={2.25}
                strokeLinejoin="round"
              />
              {withoutCollegePoints.length > 1 && (
                <polyline
                  points={withoutLine}
                  fill="none"
                  stroke="var(--money-cash)"
                  strokeOpacity={0.45}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  strokeLinejoin="round"
                />
              )}
              {model.free && (() => {
                const xf = x(monthEnd(model.free).getTime());
                const right = xf < W * 0.62;
                return (
                  <g>
                    <line
                      x1={xf}
                      x2={xf}
                      y1={margin.t - 4}
                      y2={margin.t + ph}
                      stroke="rgb(var(--cream))"
                      strokeWidth={1}
                      strokeDasharray="2 3"
                    />
                    <text
                      x={xf + (right ? 6 : -6)}
                      y={margin.t + 10}
                      textAnchor={right ? "start" : "end"}
                      fill="rgb(var(--cream))"
                      fontWeight={600}
                    >
                      Debt-free {monthShort(model.free, model.horizon)}
                    </text>
                  </g>
                );
              })()}
              <circle
                cx={x(T0)}
                cy={y(model.today.debt)}
                r={5}
                fill="var(--money-debt)"
                stroke="rgb(var(--ink))"
                strokeWidth={2}
              />
              <text
                x={x(T0) + 10}
                y={y(model.today.debt) - 10}
                fill="rgb(var(--cream))"
                fontWeight={600}
              >
                {kfmt(model.today.debt)}
              </text>
              {liveDebt != null && (
                <circle
                  cx={x(T0) + 8}
                  cy={y(liveDebt)}
                  r={5}
                  fill="none"
                  stroke="rgb(var(--cream))"
                  strokeWidth={2}
                />
              )}
              {chartPoints.length > 0 && (
                <>
                  <circle
                    cx={x(T1)}
                    cy={y(chartPoints[chartPoints.length - 1].cash)}
                    r={4}
                    fill="var(--money-cash)"
                    stroke="rgb(var(--ink))"
                    strokeWidth={2}
                  />
                  <text
                    x={x(T1) + 8}
                    y={y(chartPoints[chartPoints.length - 1].cash) + 4}
                    fill="rgb(var(--cream))"
                    fontWeight={600}
                  >
                    {kfmt(chartPoints[chartPoints.length - 1].cash)}
                  </text>
                </>
              )}
              {hoverPt && (
                <g>
                  <line
                    x1={x(hoverPt.t.getTime())}
                    x2={x(hoverPt.t.getTime())}
                    y1={margin.t - 4}
                    y2={margin.t + ph}
                    stroke="rgb(var(--cream-dimmer))"
                    strokeWidth={1}
                  />
                  <circle
                    cx={x(hoverPt.t.getTime())}
                    cy={y(hoverPt.debt)}
                    r={5}
                    fill="var(--money-debt)"
                    stroke="rgb(var(--ink))"
                    strokeWidth={2}
                  />
                  <circle
                    cx={x(hoverPt.t.getTime())}
                    cy={y(hoverPt.cash)}
                    r={5}
                    fill="var(--money-cash)"
                    stroke="rgb(var(--ink))"
                    strokeWidth={2}
                  />
                </g>
              )}
              <rect
                x={margin.l}
                y={0}
                width={pw}
                height={H}
                fill="transparent"
                style={{ cursor: "pointer" }}
                onPointerDown={(e) => {
                  pointerTypeRef.current = e.pointerType;
                }}
                onPointerMove={(e) => {
                  const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!rect) return;
                  setHoverIdx(pickNearest(e.clientX, rect));
                }}
                onPointerLeave={() => setHoverIdx(null)}
                onClick={(e) => {
                  const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!rect) return;
                  const i = pickNearest(e.clientX, rect);
                  const pt = chartPoints[i];
                  if (pointerTypeRef.current !== "mouse") {
                    setHoverIdx(i);
                    if (lastTapRef.current !== pt.m) {
                      lastTapRef.current = pt.m;
                      return;
                    }
                  }
                  lastTapRef.current = null;
                  if (pt.m) router.push(`/money/days?month=${pt.m}`);
                }}
              />
            </svg>
          )}
          {hoverPt && W > 0 && (
            <div
              className="pointer-events-none absolute top-2 z-10 min-w-[196px] border border-rule-strong bg-ink-raised px-3 py-2 text-xs shadow-lg"
              style={{
                left:
                  x(hoverPt.t.getTime()) + 220 > W
                    ? Math.max(0, x(hoverPt.t.getTime()) - 216)
                    : x(hoverPt.t.getTime()) + 14,
              }}
            >
              <p className="font-semibold text-cream">
                {hoverPt.m
                  ? monthLong(hoverPt.m, model.horizon)
                  : `Today · ${series.asOfText}`}
              </p>
              <div className="mt-1 space-y-0.5 tabular-nums">
                <div className="flex justify-between gap-4">
                  <span className="text-cream-dim">Debt</span>
                  <span className="text-cream">{num(hoverPt.debt)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-cream-dim">Fidelity</span>
                  <span className="text-cream">{num(hoverPt.cash)}</span>
                </div>
                {hoverPt.m && withoutCollegeMap.has(hoverPt.m) && (
                  <div className="flex justify-between gap-4">
                    <span className="text-cream-dimmer">w/o college</span>
                    <span className="text-cream-dimmer">
                      {num(withoutCollegeMap.get(hoverPt.m)!)}
                    </span>
                  </div>
                )}
                {hoverMo && (
                  <div className="flex justify-between gap-4">
                    <span className="text-cream-dim">Low</span>
                    <span className="text-cream">
                      {num(hoverMo.low)} ({ord(hoverMo.lowDay)})
                    </span>
                  </div>
                )}
              </div>
              {hoverPt.m && (
                <p className="mt-1 border-t border-rule pt-1 font-mono text-[10px] text-cream-dimmer">
                  {hoverPt.stock > 0.5 && `Vest ${num(hoverPt.stock)} · `}
                  {hoverPt.bonus > 0.5 && `Bonus ${num(hoverPt.bonus)} · `}
                  {extraIn(series, hoverPt.m) > 0.5 &&
                    `Extra ${num(extraIn(series, hoverPt.m))} · `}
                  Click for days
                </p>
              )}
            </div>
          )}
        </div>
        <p className="mt-2 font-mono text-[11px] text-cream-dimmer">
          Month-end balances
          {model.price ? ` · NTRA flat at $${model.price.price.toFixed(2)}` : ""} · click any month
          to inspect
        </p>
      </SectionBand>

      {/* Payoff order ladder */}
      <SectionBand className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-xl font-bold text-cream">Payoff order</h3>
          <p className="font-mono text-[11px] text-cream-dimmer">
            Ordered by year-ahead APR · cards before loans
          </p>
        </div>
        <div className="mt-3 border-t-2 border-cream">
          <div className="hidden grid-cols-[1.8rem_minmax(0,14rem)_5.8rem_minmax(0,1fr)_5.2rem] items-center gap-3 border-b border-cream py-1.5 text-xs text-cream-dimmer md:grid">
            <span />
            <span>Debt</span>
            <span className="text-right">Balance</span>
            <div className="relative h-4">
              {bigPays
                .filter((p) => ym(p.month).m === 3)
                .map((p) => {
                  const xx = pctX(atMonth(p.month) + 0.5);
                  return (
                    <span
                      key={p.month}
                      className="absolute top-0 whitespace-nowrap"
                      style={{
                        left: `${xx.toFixed(2)}%`,
                        transform: xx > 88 ? "translateX(-100%)" : "translateX(-50%)",
                      }}
                    >
                      {MON[2]} &apos;{p.month.slice(2, 4)}
                    </span>
                  );
                })}
            </div>
            <span className="text-right">Paid off</span>
          </div>

          {L.map((d) => {
            const lv =
              d.id_hash && liveOverlay?.debtByHash && d.id_hash in liveOverlay.debtByHash
                ? liveOverlay.debtByHash[d.id_hash]
                : null;
            const max = Math.max(d.balance, ...d.path) || 1;
            const sx = (k: number) => ((k / N) * 1000).toFixed(1);
            const sy = (v: number) => (26 - (Math.max(0, v) / max) * 24).toFixed(2);
            let topPath = `M0,${sy(d.balance)}`;
            d.path.forEach((v, i) => {
              topPath += ` H${sx(i + 0.5)} V${sy(v)}`;
            });
            topPath += " H1000";

            const placed: number[] = [];
            const hits = [...d.hits]
              .sort((a, b) => b[1] - a[1])
              .filter(([mk, v]) => {
                const p = pctX(atMonth(mk) + 0.5);
                if (v < Math.min(1000, 0.15 * max) || placed.some((q) => Math.abs(q - p) < 13)) {
                  return false;
                }
                placed.push(p);
                return true;
              });
            const goneIdx = d.path.findIndex((v) => v <= 0.5);
            const src =
              d.source === "monarch-estimate" || d.source === "estimate"
                ? " est."
                : d.source === "statement" || d.source === "keith"
                  ? ""
                  : " assumed";
            let rate = d.promo_end
              ? `${d.rate_now}% → ${d.apr}% (${dayShort(d.promo_end)} '${d.promo_end.slice(2, 4)})${src}`
              : `${d.apr}%${src}`;
            if (d.promo_end && Math.abs(d.ranked_at - d.rate_now) > 0.05) {
              rate += ` · ranked ${d.ranked_at}%`;
            }
            if (d.kind === "loan" && d.payment != null) rate += ` · ${num(d.payment)}/mo`;
            if (d.own) rate += " · self-pay";

            return (
              <div
                key={`${d.rank}-${d.name}`}
                className="grid grid-cols-[1.6rem_minmax(0,1fr)_auto_4.8rem] items-center gap-x-3 gap-y-1 border-b border-rule py-2 text-sm md:grid-cols-[1.8rem_minmax(0,14rem)_5.8rem_minmax(0,1fr)_5.2rem]"
              >
                <span className="font-display text-base font-bold tabular-nums text-cream-dimmer">
                  {d.rank}
                </span>
                <span className="min-w-0 font-semibold leading-snug text-cream">
                  {d.name}
                  <small className="block text-[11px] font-normal text-cream-dimmer">{rate}</small>
                </span>
                <span className="whitespace-nowrap text-right tabular-nums text-cream">
                  {num(lv ?? d.balance)}
                  {lv != null && (
                    <span className="ml-1 font-mono text-[10px] uppercase text-[var(--money-cash)]">
                      live
                    </span>
                  )}
                </span>
                <div className="relative col-span-3 col-start-2 h-9 md:col-span-1 md:col-start-auto">
                  {bigPays.map((p) => (
                    <span
                      key={p.month}
                      aria-hidden="true"
                      className={`absolute -inset-y-1 border-l ${
                        ym(p.month).m === 3
                          ? "border-dashed border-cream-dimmer/50"
                          : "border-dotted border-rule-strong"
                      }`}
                      style={{ left: `${pctX(atMonth(p.month) + 0.5).toFixed(2)}%` }}
                    />
                  ))}
                  <svg
                    viewBox="0 0 1000 26"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="absolute bottom-0.5 left-0 h-[26px] w-full overflow-visible"
                  >
                    <path
                      d={`${topPath} V26 H0 Z`}
                      fill="color-mix(in srgb, var(--money-debt) 20%, transparent)"
                    />
                    <path
                      d={topPath}
                      fill="none"
                      stroke="var(--money-debt)"
                      strokeWidth={1.5}
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                  {hits.map(([mk, v]) => {
                    const p = pctX(atMonth(mk) + 0.5);
                    return (
                      <span
                        key={mk}
                        title={`${monthShort(mk, model.horizon)}: ${num(v)} from vests`}
                        style={{
                          left: `${p.toFixed(2)}%`,
                          transform: p > 82 ? "translateX(calc(-100% - 4px))" : "translateX(4px)",
                        }}
                        className="absolute top-0 whitespace-nowrap text-[11px] tabular-nums text-cream-dim"
                      >
                        −{kfmt(v)}
                      </span>
                    );
                  })}
                  {goneIdx >= 0 && (
                    <span
                      title={`Paid off ${monthShort(d.cleared, model.horizon)}`}
                      className="absolute -bottom-0.5 -ml-[5px] h-2.5 w-2.5 rounded-full bg-[var(--money-cash)] ring-2 ring-ink"
                      style={{ left: `${pctX(goneIdx + 0.5).toFixed(2)}%` }}
                    />
                  )}
                </div>
                <span
                  className={`whitespace-nowrap text-right tabular-nums ${
                    d.cleared && d.cleared === nextPayMonth
                      ? "font-bold text-[var(--money-cash)]"
                      : "text-cream-dim"
                  }`}
                >
                  {d.cleared ? monthShort(d.cleared, model.horizon) : "—"}
                </span>
              </div>
            );
          })}

          <div className="grid grid-cols-[1.6rem_minmax(0,1fr)_auto_4.8rem] items-center gap-3 border-t border-cream py-2 text-sm font-semibold md:grid-cols-[1.8rem_minmax(0,14rem)_5.8rem_minmax(0,1fr)_5.2rem]">
            <span />
            <span className="text-cream">Total</span>
            <span className="text-right tabular-nums text-cream">{num(totalNow)}</span>
            <div className="hidden md:block" />
            <span className="text-right tabular-nums text-cream">
              {model.free ? monthShort(model.free, model.horizon) : "—"}
            </span>
          </div>
        </div>
        <p className="mt-2 font-mono text-[11px] text-cream-dimmer">
          Each sparkline scaled to its own balance · dashed = March vests · dotted = other vests
        </p>
      </SectionBand>

      {/* Monthly minimums */}
      {svc && svMonths.length > 0 && (
        <SectionBand className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-xl font-bold text-cream">Monthly minimums</h3>
            <div className="flex flex-wrap gap-3 font-mono text-[11px] text-cream-dim">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--money-debt)]" />
                Cards
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SV_LOAN }} />
                Loans{svcLoans.length ? ` (${listWords(svcLoans.map((l) => l.name))})` : ""}
              </span>
            </div>
          </div>

          <div ref={svBox.ref} className="relative mt-3 h-[240px] w-full sm:h-[280px]">
            {svW > 0 && (
              <svg
                width={svW}
                height={svH}
                role="img"
                aria-label="Required debt payments each month to debt-free"
                className="overflow-visible text-[12px]"
              >
                {svYTicks.map((v) => (
                  <g key={v}>
                    <line
                      x1={svM.l}
                      x2={svW - svM.r}
                      y1={svY(v)}
                      y2={svY(v)}
                      stroke={v === 0 ? "rgb(var(--cream-dimmer))" : "rgb(var(--rule))"}
                    />
                    <text
                      x={svM.l - 8}
                      y={svY(v) + 4}
                      textAnchor="end"
                      fill="rgb(var(--cream-dimmer))"
                    >
                      {kfmt(v)}
                    </text>
                  </g>
                ))}
                {svMonths.map((r, i) => {
                  const w = Math.max(1, svBW - svGap);
                  const xx = svX(i) + svGap / 2;
                  return (
                    <g key={r[0]}>
                      {r[0].endsWith("-01") && i > 0 && (
                        <>
                          <line
                            x1={svX(i)}
                            x2={svX(i)}
                            y1={svM.t + svPH}
                            y2={svM.t + svPH + 5}
                            stroke="rgb(var(--cream-dimmer))"
                          />
                          <text
                            x={svX(i)}
                            y={svM.t + svPH + 19}
                            textAnchor="middle"
                            fill="rgb(var(--cream-dimmer))"
                          >
                            {r[0].slice(0, 4)}
                          </text>
                        </>
                      )}
                      <rect x={xx} y={svY(r[2])} width={w} height={svY(0) - svY(r[2])} fill={SV_LOAN} />
                      {r[3] >= 0.5 && (
                        <rect
                          x={xx}
                          y={svY(r[1])}
                          width={w}
                          height={svY(r[2]) - svY(r[1])}
                          fill="var(--money-debt)"
                        />
                      )}
                    </g>
                  );
                })}
                {svc.steps
                  .filter((s) => Math.abs(s[1]) >= (svNarrow ? 500 : 250))
                  .map((s) => {
                    const i = svMonths.findIndex((r) => r[0] === s[0]);
                    if (i < 0) return null;
                    const xx = svX(i) + svBW / 2;
                    const anchor = xx > svW - 40 ? "end" : xx < svM.l + 30 ? "start" : "middle";
                    const topBar = Math.max(svMonths[i][1], svMonths[i - 1]?.[1] ?? svMonths[i][1]);
                    return (
                      <text
                        key={s[0]}
                        x={xx}
                        y={svY(topBar) - 7}
                        textAnchor={anchor}
                        fontSize={11}
                        fontWeight={s[1] < 0 ? 600 : 400}
                        fill="rgb(var(--cream))"
                      >
                        {s[1] < 0 ? "−" : "+"}
                        {num(Math.abs(s[1]))}
                      </text>
                    );
                  })}
                {svHoverIdx != null && (
                  <rect
                    x={svX(svHoverIdx)}
                    y={svM.t}
                    width={svBW}
                    height={svPH}
                    fill="rgb(var(--cream))"
                    opacity={0.08}
                  />
                )}
                <rect
                  x={svM.l}
                  y={0}
                  width={svPW}
                  height={svH}
                  fill="transparent"
                  onPointerMove={(e) => {
                    const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                    if (!rect) return;
                    setSvHoverIdx(
                      Math.max(
                        0,
                        Math.min(
                          svMonths.length - 1,
                          Math.floor((e.clientX - rect.left - svM.l) / svBW),
                        ),
                      ),
                    );
                  }}
                  onPointerLeave={() => setSvHoverIdx(null)}
                />
              </svg>
            )}
            {svHoverIdx != null && svW > 0 && (() => {
              const r = svMonths[svHoverIdx];
              const stepRow = svc.steps.find((s) => s[0] === r[0]);
              const withVest = svc.with_vest?.[svHoverIdx] ?? [];
              const inst = svc.installments[svHoverIdx] ?? 0;
              const xx = svX(svHoverIdx) + svBW / 2;
              return (
                <div
                  className="pointer-events-none absolute top-1 z-10 w-[236px] max-w-[calc(100%-16px)] border border-rule-strong bg-ink-raised p-2.5 text-xs shadow-lg"
                  style={{ left: xx + 250 > svW ? Math.max(0, xx - 244) : xx + 12 }}
                >
                  <p className="font-semibold text-cream">
                    {monthLong(r[0], model.horizon)}: {num(r[1])}
                  </p>
                  <div className="mt-1 space-y-0.5 tabular-nums">
                    {svc.by
                      .filter((d) => (d.dues[svHoverIdx] ?? 0) >= 0.5)
                      .map((d) => (
                        <div key={d.name} className="flex justify-between gap-3">
                          <span className="text-cream-dim">{d.name}</span>
                          <span className="text-cream">{num(d.dues[svHoverIdx])}</span>
                        </div>
                      ))}
                  </div>
                  {stepRow && (
                    <p className="mt-1 border-t border-rule pt-1 font-mono text-[10px] text-cream-dimmer">
                      {stepRow[1] < 0 ? "−" : "+"}
                      {num(Math.abs(stepRow[1]))} vs{" "}
                      {monthShort(addMonths(r[0], -1), model.horizon)}
                    </p>
                  )}
                  {withVest.length > 0 && (
                    <p className="mt-1 font-mono text-[10px] text-cream-dimmer">
                      {dayShort(withVest[0][2])} vest clears {listWords(withVest.map((x) => x[0]))}
                    </p>
                  )}
                  {inst >= 0.5 && (
                    <p className="mt-1 font-mono text-[10px] text-cream-dimmer">
                      Excl. {num(inst)} installments
                    </p>
                  )}
                </div>
              );
            })()}
          </div>
          <p className="mt-2 font-mono text-[11px] text-cream-dimmer">
            Required minimums &amp; loan payments (excl. vest extras)
            {svcFloor && svcFloor[0] > svMonths[0][0]
              ? ` · ${num(svMonths[0][1])} → ${num(svcFloor[1])} by ${monthShort(svcFloor[0], model.horizon)}`
              : ""}
            {svcInst >= 0.5 ? ` · excl. ${num(svcInst)}/mo device installments` : ""}
          </p>
        </SectionBand>
      )}

      {/* Vest payments + What moves the date */}
      <SectionBand className="mt-8 grid gap-8 md:grid-cols-2">
        <div>
          <h3 className="font-display text-xl font-bold text-cream">Vest payments</h3>
          <p className="font-mono text-[11px] text-cream-dimmer">
            Surplus after bills until the next vest
          </p>
          <ul className="mt-3">
            {payments.map((p, idx) => {
              const parts = splitParts(p, goalLabel(model, p.month));
              const sum = parts.reduce((s, q) => s + q.v, 0);
              const when =
                p.days.length > 1
                  ? `${dayShort(p.days[0][0])}–${dayShort(p.days[p.days.length - 1][0])} '${p.days[0][0].slice(2, 4)}`
                  : p.day
                    ? dayLong(new Date(p.day + "T12:00:00"))
                    : monthLong(p.month, model.horizon);
              return (
                <li key={idx} className="border-t border-rule py-2.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <b className="text-cream">{when}</b>
                    <span className="tabular-nums text-cream">{num(sum)}</span>
                  </div>
                  <div className="my-1.5 flex h-3 gap-0.5 overflow-hidden rounded" aria-hidden="true">
                    {parts.map((part, i) => {
                      const w = sum > 0 ? (part.v / sum) * 100 : 0;
                      return (
                        <span
                          key={part.name}
                          style={{
                            flex: `0 0 calc(${w.toFixed(2)}% - 2px)`,
                            background: part.fill
                              ? "var(--money-cash)"
                              : i % 2 === 0
                                ? "var(--money-debt)"
                                : "color-mix(in srgb, var(--money-debt) 62%, rgb(var(--ink)))",
                          }}
                          className="min-w-[3px]"
                        />
                      );
                    })}
                  </div>
                  <p className="text-xs text-cream-dimmer">
                    {parts
                      .map((pt) => `${pt.name} ${num(pt.v)}${pt.done ? " (paid)" : ""}`)
                      .join(" · ")}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <h3 className="font-display text-xl font-bold text-cream">What moves the date</h3>
          <p className="font-mono text-[11px] text-cream-dimmer">One change vs base case</p>
          <div className="mt-3 grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_5rem] gap-2 text-[11px] text-cream-dimmer">
            <span />
            <div className="relative h-4">
              {yearTicks.map((yr) => (
                <span
                  key={yr}
                  className="absolute -translate-x-1/2"
                  style={{ left: `${dotPos(new Date(yr, 0, 1))}%` }}
                >
                  {yr}
                </span>
              ))}
            </div>
            <span />
          </div>
          <div>
            {scenarios.map((s, i) => (
              <div
                key={s.label}
                className={`grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_5rem] items-center gap-2 border-t border-rule/70 py-1.5 text-xs ${
                  s.base ? "font-semibold text-cream" : "text-cream-dim"
                }`}
              >
                <span className="truncate">{s.base ? "Base case" : cap1(s.label)}</span>
                <div className="relative h-4">
                  <span className="absolute inset-x-0 top-1/2 border-t border-rule" />
                  <span
                    title={s.after}
                    className={`absolute top-1/2 rounded-full ring-2 ring-ink ${
                      s.base
                        ? "-ml-1.5 -mt-1.5 h-3 w-3 bg-[var(--money-debt)]"
                        : "-ml-1.5 -mt-1.5 h-2.5 w-2.5 bg-cream-dimmer"
                    }`}
                    style={{ left: `${dotPos(ends[i])}%` }}
                  />
                </div>
                <span className="whitespace-nowrap text-right tabular-nums">
                  {monthShort(s.free, model.horizon)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </SectionBand>

      {/* RSU Vest Schedule — every future vest through horizon */}
      {model.vests && (() => {
        const vb = model.vests;
        const allItems = vb.items;
        const awardedItems = allItems.filter((v) => v.tier === "awarded");
        const projectedItems = allItems.filter((v) => v.tier !== "awarded");
        const filtered =
          vestFilter === "awarded"
            ? awardedItems
            : vestFilter === "projected"
              ? projectedItems
              : allItems;
        const awardedNet = awardedItems.reduce((s, v) => s + v.net, 0);
        const projectedNet = projectedItems.reduce((s, v) => s + v.net, 0);
        const nextVest = allItems[0] ?? null;
        const cutoffMs = series.asOf.getTime() + 365 * DAY_MS;
        const next12 = allItems.filter((v) => Date.parse(v.date + "T00:00:00") <= cutoffMs);
        const next12Filtered = filtered.filter(
          (v) => Date.parse(v.date + "T00:00:00") <= cutoffMs,
        );
        const next12Net = next12.reduce((s, v) => s + v.net, 0);
        const next12Shares = next12.reduce((s, v) => s + v.shares, 0);
        const filteredGrants =
          vestFilter === "all"
            ? vb.grants
            : vb.grants.filter((g) =>
                vestFilter === "awarded" ? g.tier === "awarded" : g.tier !== "awarded",
              );
        const roleMeta = (role: string) =>
          role === "debt"
            ? { label: "Debt paydown", cls: "text-[var(--money-debt)]" }
            : role === "cushion"
              ? { label: "Fidelity cushion", cls: "text-[var(--money-warn)]" }
              : { label: "Cash & college", cls: "text-[var(--money-cash)]" };
        const renderVestRows = (rows: typeof filtered) =>
          rows.map((v, i) => {
            const rm = roleMeta(v.role);
            return (
              <tr
                key={`${v.date}-${v.grant}-${i}`}
                className="border-b border-rule tabular-nums text-cream-dim"
              >
                <td className="py-1.5 pr-2 font-medium text-cream">{dayShort(v.date)}</td>
                <td className="px-2 py-1.5 font-mono text-[11px] text-cream-dimmer">
                  {dayShort(v.cash)}
                </td>
                <td className="px-2 py-1.5 text-cream">{v.grant}</td>
                <td className="px-2 py-1.5">
                  <span
                    className={`border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-kicker ${
                      v.tier === "awarded"
                        ? "border-cat-money/60 bg-cat-money/10 text-cat-money"
                        : "border-rule text-cream-dimmer"
                    }`}
                  >
                    {v.tier === "awarded" ? "Awarded" : "Projected"}
                  </span>
                </td>
                <td className="px-2 py-1.5 text-right">{num(v.shares)}</td>
                <td className="px-2 py-1.5 text-right text-cream">{num(v.net)}</td>
                <td className={`py-1.5 pl-2 text-right font-medium ${rm.cls}`}>{rm.label}</td>
              </tr>
            );
          });

        return (
          <SectionBand id="vests" className="mt-8 scroll-mt-16">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold text-cream">RSU Vest Schedule</h3>
                <p className="mt-0.5 font-mono text-[11px] text-cream-dimmer">
                  All vests through {model.horizon.slice(0, 4)} · at ${vb.price.toFixed(2)} (
                  {Math.round(vb.net_fraction * 1000) / 10}% net)
                </p>
              </div>
              <div
                role="group"
                aria-label="Filter vests by tier"
                className="flex flex-wrap gap-1 border border-rule bg-ink-raised/40 p-1"
              >
                {(
                  [
                    ["all", `All (${allItems.length})`],
                    ["awarded", `Awarded (${awardedItems.length})`],
                    ["projected", `Projected (${projectedItems.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={vestFilter === key}
                    onClick={() => setVestFilter(key)}
                    className={`whitespace-nowrap px-2.5 py-1 font-mono text-[10px] uppercase tracking-kicker transition-colors sm:text-[11px] ${
                      vestFilter === key
                        ? "bg-cat-money/15 text-cat-money ring-1 ring-inset ring-cat-money/60"
                        : "text-cream-dim hover:text-cream"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="border border-rule bg-ink-raised/30 p-3">
                <div className="font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                  Awarded remaining
                </div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums text-cream">
                  {num(vb.awarded_shares)} sh
                </div>
                <div className="text-[11px] text-cream-dimmer">
                  {num(awardedNet)} net ({awardedItems.length} vests)
                </div>
              </div>
              <div className="border border-rule bg-ink-raised/30 p-3">
                <div className="font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                  Projected refreshers
                </div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums text-cream">
                  {num(vb.projected_shares)} sh
                </div>
                <div className="text-[11px] text-cream-dimmer">
                  {num(projectedNet)} net ({projectedItems.length} vests)
                </div>
              </div>
              <div className="border border-rule bg-ink-raised/30 p-3">
                <div className="font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                  Next vest
                </div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums text-cream">
                  {nextVest ? dayShort(nextVest.date) : "—"}
                </div>
                <div className="text-[11px] text-cream-dimmer">
                  {nextVest
                    ? `${nextVest.grant} · ${nextVest.shares} sh · ${num(nextVest.net)} net`
                    : "None remaining"}
                </div>
              </div>
              <div className="border border-rule bg-ink-raised/30 p-3">
                <div className="font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                  Next 12 months
                </div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums text-[var(--money-cash)]">
                  {num(next12Net)}
                </div>
                <div className="text-[11px] text-cream-dimmer">
                  {next12.length} vests ({num(next12Shares)} sh)
                </div>
              </div>
            </div>

            {next12Filtered.length > 0 && (
              <div className="mt-4">
                <p className="font-mono text-[11px] text-cream-dimmer">
                  Upcoming 12 months ({next12Filtered.length})
                </p>
                <div className="mt-1.5 overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-cream text-cream-dimmer">
                        <th className="py-1.5 pr-2 text-left font-medium">Vest date</th>
                        <th className="px-2 py-1.5 text-left font-medium">Lands</th>
                        <th className="px-2 py-1.5 text-left font-medium">Grant</th>
                        <th className="px-2 py-1.5 text-left font-medium">Tier</th>
                        <th className="px-2 py-1.5 text-right font-medium">Shares</th>
                        <th className="px-2 py-1.5 text-right font-medium">Est. net</th>
                        <th className="py-1.5 pl-2 text-right font-medium">Use</th>
                      </tr>
                    </thead>
                    <tbody>{renderVestRows(next12Filtered)}</tbody>
                  </table>
                </div>
              </div>
            )}

            <details className="mt-3 text-xs">
              <summary className="cursor-pointer py-1 font-mono uppercase tracking-kicker text-cream-dim hover:text-cream">
                All vests through {model.horizon.slice(0, 4)} ({filtered.length})
              </summary>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-cream text-cream-dimmer">
                      <th className="py-1.5 pr-2 text-left font-medium">Vest date</th>
                      <th className="px-2 py-1.5 text-left font-medium">Lands</th>
                      <th className="px-2 py-1.5 text-left font-medium">Grant</th>
                      <th className="px-2 py-1.5 text-left font-medium">Tier</th>
                      <th className="px-2 py-1.5 text-right font-medium">Shares</th>
                      <th className="px-2 py-1.5 text-right font-medium">Est. net</th>
                      <th className="py-1.5 pl-2 text-right font-medium">Use</th>
                    </tr>
                  </thead>
                  <tbody>{renderVestRows(filtered)}</tbody>
                </table>
              </div>
            </details>

            <details className="mt-2 text-xs">
              <summary className="cursor-pointer py-1 font-mono uppercase tracking-kicker text-cream-dim hover:text-cream">
                By grant ({filteredGrants.length})
              </summary>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-cream text-cream-dimmer">
                      <th className="py-1.5 pr-2 text-left font-medium">Grant</th>
                      <th className="px-2 py-1.5 text-left font-medium">Tier</th>
                      <th className="px-2 py-1.5 text-left font-medium">Granted</th>
                      <th className="px-2 py-1.5 text-right font-medium">Total sh</th>
                      <th className="px-2 py-1.5 text-right font-medium">Remaining</th>
                      <th className="px-2 py-1.5 text-right font-medium">Est. net</th>
                      <th className="px-2 py-1.5 text-right font-medium">Tranches</th>
                      <th className="py-1.5 pl-2 text-right font-medium">Last vest</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGrants.map((g) => {
                      const estNet = Math.round(g.remaining_shares * vb.price * vb.net_fraction);
                      return (
                        <tr key={g.id} className="border-b border-rule tabular-nums text-cream-dim">
                          <td className="py-1.5 pr-2 font-medium text-cream">{g.id}</td>
                          <td className="px-2 py-1.5">
                            <span
                              className={`border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-kicker ${
                                g.tier === "awarded"
                                  ? "border-cat-money/60 bg-cat-money/10 text-cat-money"
                                  : "border-rule text-cream-dimmer"
                              }`}
                            >
                              {g.tier === "awarded" ? "Awarded" : "Projected"}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 font-mono text-[11px] text-cream-dimmer">
                            {dayShort(g.grant_date)}
                          </td>
                          <td className="px-2 py-1.5 text-right">{num(g.units)}</td>
                          <td className="px-2 py-1.5 text-right text-cream">
                            {num(g.remaining_shares)}
                          </td>
                          <td className="px-2 py-1.5 text-right text-cream">{num(estNet)}</td>
                          <td className="px-2 py-1.5 text-right">{g.remaining_tranches}</td>
                          <td className="py-1.5 pl-2 text-right font-mono text-[11px] text-cream-dimmer">
                            {dayShort(g.last_vest)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          </SectionBand>
        );
      })()}

      {/* Card strategy (moved from Overview) */}
      {spend && (
        <SectionBand className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-xl font-bold text-cream">Card strategy</h3>
            {hold && hold.over > 0.5 && (
              <span className="border border-[var(--money-warn)]/50 bg-[var(--money-warn)]/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-kicker text-[var(--money-warn)]">
                {hold.card} min-only thru {monthShort(hold.until, model.horizon)} → {hold.to}
              </span>
            )}
          </div>

          <div className="mt-3 grid border-t-2 border-cream sm:grid-cols-3">
            <div className="border-b border-rule py-3 sm:border-b-0 sm:border-r sm:pr-4">
              <Kicker>Everyday</Kicker>
              <div className="mt-0.5 font-semibold text-cream">{spend.plan.to}</div>
              <div className="mt-0.5 text-xs tabular-nums text-cream-dim">
                +{num(spend.plan.store)}/mo off debit
              </div>
            </div>
            {spend.plan.own.map(([name, amt]) => (
              <div
                key={name}
                className="border-b border-rule py-3 sm:border-b-0 sm:border-r sm:px-4"
              >
                <Kicker>Costco</Kicker>
                <div className="mt-0.5 font-semibold text-cream">{name}</div>
                <div className="mt-0.5 text-xs tabular-nums text-cream-dim">
                  +{num(amt)}/mo off debit
                </div>
              </div>
            ))}
            <div className="py-3 sm:pl-4">
              <Kicker>Non-card only</Kicker>
              <div className="mt-0.5 font-semibold text-cream">Fidelity Debit</div>
              <div className="mt-0.5 text-xs tabular-nums text-cream-dim">
                ~{num(spend.plan.debit)}/mo (loans, bills, Venmo)
              </div>
            </div>
          </div>

          <div className="mt-4">
            <div className="grid grid-flow-col auto-cols-fr gap-0.5">
              {spend.apple.map(([m, bal, left]) => {
                const z = bal <= 0.5;
                return (
                  <span
                    key={m}
                    title={`${monthLong(m, model.horizon)}: ${
                      z ? "$0 (paid in full)" : num(bal)
                    }${left > 0.5 ? ` · ${num(left)} carried` : ""}`}
                    className={`flex h-7 items-end justify-center pb-0.5 text-[10px] font-semibold tabular-nums text-cream first:rounded-l last:rounded-r sm:h-8 sm:text-[11px] ${
                      z
                        ? "bg-[color-mix(in_srgb,var(--money-cash)_26%,transparent)]"
                        : "bg-[color-mix(in_srgb,var(--money-warn)_40%,transparent)]"
                    } ${left >= 100 ? "shadow-[inset_0_3px_0_var(--money-warn)]" : ""}`}
                  >
                    <span className="hidden sm:inline">{z ? "0" : kfmt(bal)}</span>
                  </span>
                );
              })}
            </div>
            <div className="mt-1 grid grid-flow-col auto-cols-fr gap-0.5 text-center text-[10px] text-cream-dimmer">
              {spend.apple.map(([m], i) => {
                const { y: yr, m: mm } = ym(m);
                const showYr =
                  mm === 1 || (i === 0 && !(spend.apple[1] && ym(spend.apple[1][0]).m <= 2));
                return (
                  <span key={m} className={showYr ? "text-cream" : "hidden sm:inline"}>
                    {MON[mm - 1][0]}
                    {showYr ? ` '${String(yr).slice(2)}` : ""}
                  </span>
                );
              })}
            </div>
            <p className="mt-2 font-mono text-[11px] text-cream-dimmer">
              Apple Card month-end · teal = $0 · amber = carrying
              {appleZero ? ` · $0 from ${monthShort(appleZero[0], model.horizon)}` : ""}
              {spend.limit ? ` · limit ${num(spend.limit)}` : ""}
              {topPeak ? ` · peak ~${num(topPeak[1])}` : ""}
            </p>
          </div>

          <details className="mt-4 text-xs">
            <summary className="cursor-pointer py-1 font-mono uppercase tracking-kicker text-cream-dim hover:text-cream">
              Compare card options
            </summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-cream text-xs text-cream-dimmer">
                    <th className="py-2 pr-3 text-left font-medium">Option</th>
                    <th className="px-2 py-2 text-right font-medium">Interest</th>
                    <th className="px-2 py-2 text-right font-medium">Daily Cash</th>
                    <th className="px-2 py-2 text-right font-medium">Vs plan</th>
                    <th className="px-2 py-2 text-right font-medium">Jan low</th>
                    <th className="py-2 pl-2 text-right font-medium">Apple at $0</th>
                  </tr>
                </thead>
                <tbody>
                  {spend.options.map((o) => {
                    const jan = o.under.find((u) => u[0].endsWith("-01"));
                    return (
                      <tr
                        key={o.key}
                        className={`border-b border-rule tabular-nums ${
                          o.key === "plan" ? "font-semibold text-cream" : "text-cream-dim"
                        }`}
                      >
                        <td className="py-2 pr-3 text-left">{o.label}</td>
                        <td className="px-2 py-2 text-right">{num(o.interest)}</td>
                        <td className="px-2 py-2 text-right">
                          {Math.abs(o.daily_cash) >= 0.5 ? signed(o.daily_cash) : ""}
                        </td>
                        <td className="px-2 py-2 text-right">
                          {o.key === "plan"
                            ? "—"
                            : `${o.vs < 0 ? "saves" : "costs"} ${num(Math.abs(o.vs))}`}
                        </td>
                        <td className="px-2 py-2 text-right">
                          {jan ? num(jan[1]) : `≥${curGoal}`}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          {monthShort(o.apple_clear, model.horizon)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        </SectionBand>
      )}

      {/* Kids' College concise callout -> dedicated /money/college page */}
      {model.college && (
        <SectionBand id="college" className="mt-8 scroll-mt-16">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-xl font-bold text-cream">Kids&apos; College</h3>
              <p className="mt-1 text-xs text-cream-dim">
                Total <span className="tabular-nums text-cream">{num(model.college.totals.total_cost)}</span>{" "}
                ({model.college.kids[0]?.start_year ?? ""}–{model.college.end_year}) · my529{" "}
                <span className="tabular-nums text-[var(--money-cash)]">{num(model.college.totals.from_529)}</span>{" "}
                · Cash-flow{" "}
                <span className="tabular-nums text-cream">{num(model.college.totals.from_cash)}</span>{" "}
                · {monthShort(model.horizon, model.horizon)} Fidelity{" "}
                <span className="tabular-nums text-cream">{num(model.college.horizon_cash_with)}</span>{" "}
                (vs <span className="tabular-nums">{num(model.college.horizon_cash_without)}</span> without)
              </p>
            </div>
            <Link
              href="/money/college"
              className="whitespace-nowrap border border-cat-money/60 bg-cat-money/10 px-3 py-1.5 font-mono text-[11px] uppercase tracking-kicker text-cat-money transition-colors hover:bg-cat-money/20"
            >
              College &amp; Kim&apos;s MSW →
            </Link>
          </div>
        </SectionBand>
      )}

      {/* Timeline (integrated from AheadView) */}
      <SectionBand id="timeline" className="mt-8 scroll-mt-16">
        <h3 className="font-display text-xl font-bold text-cream">Timeline</h3>
        <p className="font-mono text-[11px] text-cream-dimmer">Next 12 months</p>
        <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
          {model.events.map((e, i) => (
            <li
              key={i}
              className="grid grid-cols-[5.2rem_1fr_auto] items-baseline gap-3 border-t border-rule py-2 text-sm"
            >
              <span className="whitespace-nowrap font-semibold text-cream">
                {e.month_only ? monthShort(e.date.slice(0, 7), model.horizon) : dayShort(e.date)}
              </span>
              <span className="text-cream-dim">{cap1(e.what)}</span>
              <span className="whitespace-nowrap tabular-nums text-cream-dimmer">
                {e.amount == null
                  ? ""
                  : e.amount < 0
                    ? `−${num(-e.amount)}`
                    : `+${num(e.amount)}`}
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="font-display text-lg font-bold text-cream">Year by year</h4>
            <p className="font-mono text-[11px] text-cream-dimmer">
              Year-end balances · stock is after-tax vest cash
            </p>
          </div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-cream text-xs text-cream-dimmer">
                  <th className="py-2 pr-3 text-left font-medium">Year</th>
                  <th className="px-2 py-2 text-right font-medium">Net pay</th>
                  {kimCol && <th className="px-2 py-2 text-right font-medium">Kim</th>}
                  <th className="px-2 py-2 text-right font-medium">Bonus</th>
                  <th className="px-2 py-2 text-right font-medium">Stock</th>
                  <th className="px-2 py-2 text-right font-medium">Spending</th>
                  <th className="px-2 py-2 text-right font-medium">Interest</th>
                  <th className="px-2 py-2 text-right font-medium">Debt</th>
                  <th className="py-2 pl-2 text-right font-medium">Fidelity</th>
                </tr>
              </thead>
              <tbody>
                {model.years.map((r) => {
                  const e = atEnd(series, `${r.year}-12`);
                  const isFreeYear = Boolean(model.free && r.year === ym(model.free).y);
                  return (
                    <tr
                      key={r.year}
                      className={`border-b border-rule tabular-nums ${
                        isFreeYear ? "font-semibold text-cream" : "text-cream-dim"
                      }`}
                    >
                      <td className="py-2 pr-3 text-left">{r.label}</td>
                      <td className="px-2 py-2 text-right">{num(r.pay)}</td>
                      {kimCol && (
                        <td className="px-2 py-2 text-right">
                          {r.kim > 0.5 ? num(r.kim) : ""}
                        </td>
                      )}
                      <td className="px-2 py-2 text-right">{num(r.bonus)}</td>
                      <td className="px-2 py-2 text-right">{num(r.stock)}</td>
                      <td className="px-2 py-2 text-right">{num(r.spend)}</td>
                      <td className="px-2 py-2 text-right">{num(r.interest)}</td>
                      <td className="px-2 py-2 text-right">
                        {e.debt > 0.5 ? num(e.debt) : "0"}
                      </td>
                      <td className="py-2 pl-2 text-right">{num(e.cash)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <details className="mt-4 text-xs">
          <summary className="cursor-pointer py-1 font-mono uppercase tracking-kicker text-cream-dim hover:text-cream">
            Month by month
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-cream text-cream-dimmer">
                  <th className="py-1.5 pr-3 text-left font-medium">Month</th>
                  <th className="px-2 py-1.5 text-right font-medium">Debt</th>
                  <th className="px-2 py-1.5 text-right font-medium">Fidelity</th>
                  <th className="px-2 py-1.5 text-right font-medium">Low day</th>
                  <th className="py-1.5 pl-2 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {series.monthRows.map((r) => {
                  const lo = series.months.get(r.m);
                  const d = atEnd(series, r.m);
                  const h = monthHealth(model, series, r.m);
                  return (
                    <tr key={r.m} className="border-b border-rule tabular-nums text-cream-dim">
                      <td className="py-1.5 pr-3 text-left">{monthShort(r.m, model.horizon)}</td>
                      <td className="px-2 py-1.5 text-right text-cream">{num(d.debt)}</td>
                      <td className="px-2 py-1.5 text-right text-cream">{num(d.cash)}</td>
                      <td className="px-2 py-1.5 text-right">
                        {lo ? (
                          <>
                            {num(lo.low)}
                            <span className="ml-1 text-[10px] text-cream-dimmer">
                              ({ord(lo.lowDay)})
                            </span>
                          </>
                        ) : (
                          ""
                        )}
                      </td>
                      <td className="py-1.5 pl-2 text-right text-cream">
                        {h ? (
                          <>
                            <HealthDot state={h.state} />
                            {h.value}
                          </>
                        ) : (
                          ""
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      </SectionBand>
    </>
  );
}
