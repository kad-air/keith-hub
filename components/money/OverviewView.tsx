"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { HealthDot, MoneyEmptyState, SectionBand, useBoxSize } from "./ui";
import {
  DAY_MS,
  LONG,
  MON,
  atEnd,
  cap1,
  clockTime,
  dayLong,
  dayShort,
  effectiveSynced,
  extraIn,
  goalLabel,
  isAccountStale,
  kfmt,
  monthEnd,
  monthHealth,
  monthLong,
  monthShort,
  monthsUntil,
  niceStep,
  num,
  ord,
  signed,
  syncAgeDays,
  ym,
} from "@/lib/money/view.ts";
import type { MoneyPayment } from "@/lib/money/types.ts";

function payParts(p: MoneyPayment, goalLbl: string) {
  return [
    ...(p.refill >= 1 ? [{ name: `Fidelity back to its ${goalLbl} goal`, v: p.refill, done: false, fill: true }] : []),
    ...p.to.map(([name, v, done]) => ({ name, v, done: Boolean(done), fill: false })),
  ];
}

export default function OverviewView() {
  const router = useRouter();
  const { model, series, liveOverlay, monarchStatus, nowMs, effectiveDebtTotal } = useMoney();
  const chartBox = useBoxSize();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const pointerTypeRef = useRef("mouse");
  const lastTapRef = useRef<string | null>(null);

  const chartPoints = useMemo(() => {
    if (!model || !series) return [];
    return [
      { m: null as string | null, t: series.asOf, debt: series.points[0].debt, cash: series.points[0].cash, stock: 0, bonus: 0 },
      ...series.monthRows.map((r) => {
        const e = atEnd(series, r.m);
        return { m: r.m, t: monthEnd(r.m), debt: e.debt, cash: e.cash, stock: r.stock, bonus: r.bonus };
      }),
    ];
  }, [model, series]);

  if (!model || !series) {
    return (
      <>
        <MoneyNav active="overview" />
        <MoneyEmptyState />
      </>
    );
  }

  const ck = model.checking;
  const apple = model.debts.find((d) => /apple/i.test(d.name));
  const curYm = model.as_of.slice(0, 7);
  const h = monthHealth(model, series, curYm);
  const curGoal = goalLabel(model, curYm);
  const staleDays = model.rules?.stale_days ?? 3;

  const appleLive =
    apple?.id_hash && liveOverlay?.debtByHash && apple.id_hash in liveOverlay.debtByHash
      ? liveOverlay.debtByHash[apple.id_hash]
      : null;
  const appleSynced = apple ? effectiveSynced(apple.synced, apple.id_hash, liveOverlay) : null;
  const appleStaleText =
    apple && nowMs != null && isAccountStale(appleSynced, staleDays, nowMs)
      ? `Monarch last synced it ${dayShort(appleSynced!.slice(0, 10))}, ${Math.floor(syncAgeDays(appleSynced, nowMs) ?? 0)} days ago` +
        (apple.sync_note ? `: ${apple.sync_note}` : "")
      : null;

  const endPt = series.points[series.points.length - 1];
  const nextVest = model.events.find((e) => / vests /.test(e.what));
  const vestExtra = nextVest ? extraIn(series, (nextVest.lands || nextVest.date).slice(0, 7)) : 0;
  const liveDebt = liveOverlay?.debtTotal ?? null;

  // Chart geometry
  const W = chartBox.width;
  const H = Math.max(260, chartBox.height || 340);
  const narrow = W < 520;
  const margin = { l: narrow ? 42 : 54, r: narrow ? 38 : 54, t: 24, b: 28 };
  const pw = Math.max(10, W - margin.l - margin.r);
  const ph = Math.max(10, H - margin.t - margin.b);
  const T0 = chartPoints[0]?.t.getTime() ?? 0;
  const T1 = chartPoints[chartPoints.length - 1]?.t.getTime() ?? 1;
  const x = (t: number) => margin.l + ((t - T0) / Math.max(1, T1 - T0)) * pw;
  const hiVal = Math.max(
    1,
    ...chartPoints.map((p) => Math.max(p.debt, p.cash)),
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
  const hoverPt = hoverIdx != null ? chartPoints[hoverIdx] : null;
  const hoverMo = hoverPt?.m ? series.months.get(hoverPt.m) : null;

  const pickNearest = (clientX: number, rect: DOMRect) => {
    const t = T0 + ((clientX - rect.left - margin.l) / pw) * (T1 - T0);
    let best = 0;
    for (let i = 1; i < chartPoints.length; i++) {
      if (Math.abs(chartPoints[i].t.getTime() - t) < Math.abs(chartPoints[best].t.getTime() - t)) {
        best = i;
      }
    }
    return best;
  };

  // Next vest split
  const nextPay = model.payments?.[0] ?? null;
  const nextPayParts = nextPay ? payParts(nextPay, goalLabel(model, nextPay.month)) : [];
  const nextPaySum = nextPayParts.reduce((s, q) => s + q.v, 0);

  // Spend band
  const spend = model.spend ?? null;
  const hold = model.hold ?? null;
  const movedNames = spend?.plan.moved ?? [];
  const movedWords = movedNames.length
    ? movedNames.slice(0, -1).join(", ") +
      (movedNames.length > 1 ? " and " : "") +
      movedNames[movedNames.length - 1]
    : "";
  const holdMins = hold ? hold.months.filter((m) => m[3] != null) : [];
  const appleZero = spend?.apple.find((a) => a[1] <= 0.5);
  const tightMonths = spend?.apple.filter((a) => a[2] >= 100 && appleZero && a[0] > appleZero[0]) ?? [];
  const spendPeaksAfter =
    spend?.limit && spend.peaks.length
      ? spend.peaks.filter((p) => p[0] >= spend.plan.from)
      : [];
  const topPeak = spendPeaksAfter.length
    ? spendPeaksAfter.reduce((a, b) => (b[1] > a[1] ? b : a))
    : null;
  const limitDown = spend?.peaks.filter((p) => p[2] >= 100) ?? [];

  // Month progress
  const mo = model.month;

  return (
    <>
      <MoneyNav active="overview" />

      {/* Top 3-tile status strip */}
      <div className="grid grid-cols-2 border-y border-rule border-t-2 border-t-cream sm:grid-cols-3">
        {ck && (
          <div className="border-r border-rule py-3 pr-4">
            <div className="text-xs text-cream-dim">{ck.name} checking</div>
            <div className="mt-0.5 font-display text-3xl font-bold tabular-nums text-cream sm:text-4xl">
              {num(ck.balance)}
            </div>
            <div className="mt-0.5 text-xs text-cream-dimmer">
              {ck.read ? "Your reading" : "Monarch"}, {dayShort(model.as_of)}
              {ck.out > 0.5 ? `, after ${num(ck.out)} still to leave` : ""}
              {liveOverlay?.checkingBalance != null &&
              Math.abs(liveOverlay.checkingBalance - ck.monarch) >= 1 &&
              liveOverlay.readAt
                ? `. Monarch shows ${num(liveOverlay.checkingBalance)} at ${clockTime(new Date(liveOverlay.readAt))}`
                : ""}
            </div>
          </div>
        )}
        {apple && (
          <div className="py-3 pl-4 sm:border-r sm:border-rule sm:pr-4">
            <div className="text-xs text-cream-dim">
              {apple.name}
              {appleLive != null && (
                <span className="ml-1.5 font-mono text-[0.65rem] uppercase text-[var(--money-cash)]">
                  live
                </span>
              )}
            </div>
            <div className="mt-0.5 font-display text-3xl font-bold tabular-nums text-cream sm:text-4xl">
              {num(appleLive ?? apple.balance)}
            </div>
            <div className="mt-0.5 text-xs text-cream-dimmer">
              {appleLive != null && liveOverlay?.readAt
                ? `Live from Monarch at ${clockTime(new Date(liveOverlay.readAt))}`
                : `Monarch, ${dayShort(model.as_of)}`}
              {apple.later ? ", device installments left out" : ""}
              {apple.cleared ? `. Paid off ${monthShort(apple.cleared, model.horizon)}` : ""}
            </div>
            {appleStaleText && (
              <div className="mt-0.5 text-xs font-medium text-[var(--money-warn)]">
                {appleStaleText}
              </div>
            )}
          </div>
        )}
        {h && (
          <div className="col-span-2 border-t border-rule py-3 sm:col-span-1 sm:border-t-0 sm:pl-4">
            <div className="text-xs text-cream-dim">
              {h.month} above {curGoal}
            </div>
            <div className="mt-0.5 font-display text-2xl font-bold text-cream sm:text-3xl">
              <HealthDot state={h.state} />
              {h.value}
            </div>
            <div className="mt-0.5 text-xs text-cream-dimmer">{h.sub}</div>
          </div>
        )}
      </div>

      {/* Headline + 4 KPIs */}
      <div className="mt-6">
        <h2 className="font-display text-3xl font-bold leading-tight text-cream sm:text-4xl">
          {model.free
            ? `Debt-free by ${monthLong(model.free, model.horizon)}, then savings build`
            : "Debt keeps coming down"}
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-cream-dim">
          The base case: still at Natera, a new grant each year, raises a bit above inflation, the
          March bonus, and spending held to everyday costs plus Christmas and a summer trip.
        </p>

        <div className="mt-5 grid grid-cols-2 border-t-2 border-cream sm:grid-cols-4">
          <div className="border-r border-rule py-3 pr-3">
            <div className="text-xs text-cream-dim">Debt in scope</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular-nums text-cream sm:text-3xl">
              {num(effectiveDebtTotal)}
            </div>
            <div className="text-xs text-cream-dimmer">
              {liveDebt == null
                ? `cards ${num(model.today.cards)}, loans ${num(model.today.fixed)}`
                : `live, ${signed(liveDebt - model.today.debt)} since ${dayShort(model.as_of)}`}
            </div>
          </div>
          <div className="py-3 pl-3 sm:border-r sm:border-rule sm:pr-3">
            <div className="text-xs text-cream-dim">Debt-free</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular-nums text-cream sm:text-3xl">
              {model.free ? monthShort(model.free, model.horizon) : "—"}
            </div>
            <div className="text-xs text-cream-dimmer">
              {model.free
                ? `in ${monthsUntil(series.asOf, model.free)} months, ${model.after ?? ""}`
                : "not inside the forecast"}
            </div>
          </div>
          <div className="border-r border-t border-rule py-3 pr-3 sm:border-t-0 sm:pl-3">
            <div className="text-xs text-cream-dim">
              Fidelity by end of {model.horizon.slice(0, 4)}
            </div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular-nums text-cream sm:text-3xl">
              {num(endPt.cash)}
            </div>
            <div className="text-xs text-cream-dimmer">
              after the debt; held as cash, no growth assumed
            </div>
          </div>
          <div className="border-t border-rule py-3 pl-3 sm:border-t-0">
            <div className="text-xs text-cream-dim">Next vest</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular-nums text-cream sm:text-3xl">
              {nextVest ? dayShort(nextVest.date) : "—"}
            </div>
            <div className="text-xs text-cream-dimmer">
              {nextVest && nextVest.amount != null
                ? `about ${num(nextVest.amount)} after tax` +
                  (vestExtra > 0.5
                    ? `; ${num(vestExtra)} to debt that month`
                    : ", kept in Fidelity for the weeks after it")
                : ""}
            </div>
          </div>
        </div>

        <div className="mt-2 min-h-[22px] text-xs text-cream-dimmer">
          {!monarchStatus.connected ? (
            <span>
              Showing morning snapshot figures.{" "}
              <a
                href="/api/money/monarch/connect"
                className="underline hover:text-cream"
              >
                Connect Monarch (read-only)
              </a>{" "}
              for live balances.
            </span>
          ) : liveOverlay?.needsReconnect ? (
            <span className="text-[var(--money-warn)]">
              Monarch session needs reconnecting.{" "}
              <a href="/api/money/monarch/connect" className="underline">
                Reconnect Monarch
              </a>
            </span>
          ) : liveOverlay?.error ? (
            <span>
              Live balances unavailable right now; showing {dayShort(model.as_of)}&apos;s.
            </span>
          ) : liveOverlay?.debtTotal != null && liveOverlay.readAt ? (
            <span>
              Live from Monarch, read {clockTime(new Date(liveOverlay.readAt))}
              {liveOverlay.missingDebts
                ? `; ${liveOverlay.missingDebts} still at ${dayShort(model.as_of)}'s balance`
                : ""}
              {model.unlinked
                ? `. Unlinked debt stays at ${num(model.unlinked)}.`
                : "."}
            </span>
          ) : null}
        </div>
      </div>

      {/* Month-end chart */}
      <SectionBand className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 className="font-display text-xl font-bold text-cream">
            Debt down, then cash building
          </h2>
          <div className="flex flex-wrap gap-4 text-xs text-cream-dim">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 bg-[var(--money-debt)]" />
              Debt in scope
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 bg-[var(--money-cash)]" />
              Fidelity at month-end
            </span>
          </div>
        </div>

        <div ref={chartBox.ref} className="relative mt-3 h-[320px] w-full sm:h-[380px]">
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
                      Debt-free, {monthShort(model.free, model.horizon)}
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
                {kfmt(model.today.debt)} today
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
              className="pointer-events-none absolute top-2 z-10 min-w-[200px] border border-rule-strong bg-ink-raised px-3 py-2 text-xs shadow-lg"
              style={{
                left:
                  x(hoverPt.t.getTime()) + 224 > W
                    ? Math.max(0, x(hoverPt.t.getTime()) - 220)
                    : x(hoverPt.t.getTime()) + 14,
              }}
            >
              <p className="font-semibold text-cream">
                {hoverPt.m
                  ? `${monthLong(hoverPt.m, model.horizon)}, month-end`
                  : `Today, ${series.asOfText}`}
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
                {hoverMo && (
                  <div className="flex justify-between gap-4">
                    <span className="text-cream-dim">Lowest day</span>
                    <span className="text-cream">
                      {num(hoverMo.low)} on the {ord(hoverMo.lowDay)}
                    </span>
                  </div>
                )}
              </div>
              {hoverPt.m && (
                <p className="mt-1 border-t border-rule pt-1 text-cream-dimmer">
                  {hoverPt.stock > 0.5 && `Vest cash ${num(hoverPt.stock)} · `}
                  {hoverPt.bonus > 0.5 && `Bonus ${num(hoverPt.bonus)} · `}
                  {extraIn(series, hoverPt.m) > 0.5 &&
                    `Extra ${num(extraIn(series, hoverPt.m))} · `}
                  Click for day by day
                </p>
              )}
            </div>
          )}
        </div>
        <p className="mt-2 max-w-3xl text-xs text-cream-dimmer">
          Debt and Fidelity at each month-end, in dollars of the day
          {model.price ? `, with NTRA held at ${model.price.price.toFixed(2)} at every vest` : ""}.
          Once the debt is clear the surplus stays as cash. Click a month to see it day by day.
        </p>
      </SectionBand>

      {/* When the next vests land */}
      <SectionBand className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-cream">
            {nextPay
              ? `When the ${LONG[ym(nextPay.month).m - 1]} ${ym(nextPay.month).y} vests land`
              : "No big payment ahead"}
          </h2>
          <Link href="/money/plan" className="text-xs font-medium text-cream underline hover:text-cat-money">
            See the whole pay order
          </Link>
        </div>
        {nextPay && (
          <>
            <p className="mt-1 text-xs text-cream-dim">
              {nextPay.days.length > 1
                ? `${nextPay.days.map(([d, a]) => `${dayShort(d)} ${num(a)}`).join(", ")}, each the day after that cash reaches Fidelity`
                : `${nextPay.day ? dayLong(new Date(nextPay.day + "T12:00:00")) : monthLong(nextPay.month, model.horizon)}, the day after the vest cash${nextPay.month.endsWith("-03") ? " and bonus" : ""} arrive`}
              : {num(nextPay.kept)} stays in Fidelity for the weeks to the next vest, and{" "}
              {num(nextPaySum)} goes out in this order: {model.rules?.order ?? "pay order"}.
            </p>
            <div className="mt-3 flex h-7 gap-0.5 overflow-hidden rounded" aria-hidden="true">
              {nextPayParts.map((part, i) => {
                const w = nextPaySum > 0 ? (part.v / nextPaySum) * 100 : 0;
                return (
                  <span
                    key={part.name}
                    title={`${part.name}: ${num(part.v)}`}
                    style={{
                      flex: `0 0 calc(${w.toFixed(2)}% - 2px)`,
                      background: part.fill
                        ? "var(--money-cash)"
                        : i % 2 === 0
                          ? "var(--money-debt)"
                          : "color-mix(in srgb, var(--money-debt) 62%, rgb(var(--ink)))",
                    }}
                    className="flex min-w-[3px] items-center justify-center text-[11px] font-semibold text-ink"
                  >
                    {w >= 4 ? i + 1 : ""}
                  </span>
                );
              })}
            </div>
            <ol className="mt-3 grid gap-x-8 sm:grid-cols-2">
              {nextPayParts.map((part, i) => (
                <li
                  key={part.name}
                  className="grid grid-cols-[1.5rem_1fr_auto] items-baseline gap-2 border-t border-rule py-1.5 text-sm"
                >
                  <span className="font-display font-bold text-cream-dimmer">{i + 1}</span>
                  <span className="text-cream">
                    {part.name}
                    {part.done && (
                      <span className="ml-1.5 text-xs font-semibold text-[var(--money-cash)]">
                        paid off
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums text-cream-dim">{num(part.v)}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </SectionBand>

      {/* Where to spend */}
      {spend && (
        <SectionBand className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-cream">Where to spend</h2>
            <Link href="/money/plan" className="text-xs font-medium text-cream underline hover:text-cat-money">
              How the options compare
            </Link>
          </div>
          <p className="mt-1 max-w-3xl text-xs text-cream-dim">
            {spend.plan.started ? "Since" : "From"} {monthLong(spend.plan.from, model.horizon)},
            every everyday purchase goes on the {spend.plan.to}, for both of you
            {spend.plan.own.length > 0
              ? `, and Costco goes on the ${spend.plan.own.map((o) => o[0]).join(" and ")}`
              : ""}
            .{spend.plan.apple_first ? ` The ${spend.plan.to} is paid first at the vests.` : ""}
            {hold && hold.over > 0.5 && (
              <>
                {" "}
                Until the {monthLong(hold.until, model.horizon)} vests the {hold.card} gets only its
                minimum
                {holdMins.length
                  ? ` (${holdMins.map((m) => `${num(m[3]!)} in ${monthShort(m[0], model.horizon)}`).join(", ")})`
                  : ""}
                ; when it&apos;s full, everyday spending goes on the {hold.to} instead, about{" "}
                {num(hold.over)} in all, and the pay order clears that{" "}
                {hold.to_clear ? `by ${monthLong(hold.to_clear, model.horizon)}` : "later"}.
              </>
            )}
          </p>

          <div className="mt-4 grid border-t-2 border-cream sm:grid-cols-3">
            <div className="border-b border-rule py-3 sm:border-b-0 sm:border-r sm:pr-4">
              <div className="font-semibold text-cream">{spend.plan.to}</div>
              <div className="text-xs font-semibold text-[var(--money-cash)]">
                Everything everyday
              </div>
              <p className="mt-1 text-xs text-cream-dim">
                What&apos;s on it now, about {num(spend.plan.store)} a month of store spending that
                was on the Fidelity debit card
                {movedWords ? `, and what went on ${movedWords}` : ""}.
              </p>
            </div>
            {spend.plan.own.map(([name, amt]) => (
              <div
                key={name}
                className="border-b border-rule py-3 sm:border-b-0 sm:border-r sm:px-4"
              >
                <div className="font-semibold text-cream">{name}</div>
                <div className="text-xs font-semibold text-[var(--money-cash)]">Costco</div>
                <p className="mt-1 text-xs text-cream-dim">
                  Including about {num(amt)} a month of Costco runs that were on the debit card.
                </p>
              </div>
            ))}
            <div className="py-3 sm:pl-4">
              <div className="font-semibold text-cream">Fidelity debit</div>
              <div className="text-xs font-semibold text-[var(--money-cash)]">
                Only what a card can&apos;t take
              </div>
              <p className="mt-1 text-xs text-cream-dim">
                Venmo, cash, taxes, loan payments and utilities: about {num(spend.plan.debit)} a
                month.
              </p>
            </div>
          </div>

          <h3 className="mt-5 text-sm font-semibold text-cream">The Apple Card at each month-end</h3>
          <div className="mt-2 grid grid-flow-col auto-cols-fr gap-0.5">
            {spend.apple.map(([m, bal, left]) => {
              const z = bal <= 0.5;
              return (
                <span
                  key={m}
                  title={`${monthLong(m, model.horizon)}: ${
                    z
                      ? "at zero, statement paid in full"
                      : `${num(bal)} at month-end` +
                        (left > 0.5 ? `; ${num(left)} of the month's statement stays on it` : "")
                  }`}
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
              const { y, m: mm } = ym(m);
              const showYr =
                mm === 1 || (i === 0 && !(spend.apple[1] && ym(spend.apple[1][0]).m <= 2));
              return (
                <span key={m} className={showYr ? "text-cream" : "hidden sm:inline"}>
                  {MON[mm - 1][0]}
                  {showYr ? ` '${String(y).slice(2)}` : ""}
                </span>
              );
            })}
          </div>
          <p className="mt-2 max-w-3xl text-xs text-cream-dimmer">
            {appleZero
              ? `Paid to zero with the ${monthLong(appleZero[0], model.horizon)} vests. After that its statement is paid in full each month`
              : `It carries a balance to ${monthLong(spend.apple[spend.apple.length - 1]?.[0], model.horizon)}`}
            {tightMonths.length > 0
              ? `, except in tight months: ${tightMonths.map((a) => `${monthShort(a[0], model.horizon)} ${num(a[2])}`).join(", ")}.`
              : "."}
            {spend.limit && topPeak
              ? ` Limit ${num(spend.limit)}; peak after the switch about ${num(topPeak[1])} (${monthShort(topPeak[0], model.horizon)}).`
              : ""}
            {limitDown.length > 0
              ? ` ${limitDown.map((p) => `${LONG[ym(p[0]).m - 1]} starts with ${num(p[2])} paid on it`).join(" and ")}.`
              : ""}
          </p>
        </SectionBand>
      )}

      {/* Bottom 2-column: This month + Next up */}
      <SectionBand className="mt-8 grid gap-8 md:grid-cols-2">
        {mo && (
          <div>
            <h2 className="font-display text-xl font-bold text-cream">
              {mo.label.split(" ")[0]} so far
            </h2>
            <p className="text-xs text-cream-dim">
              Everyday spending against the target, from raw transactions
            </p>
            <div className="mt-3 flex justify-between text-xs text-cream-dim tabular-nums">
              <span>
                <b className="text-cream">{num(mo.everyday)}</b> spent
              </span>
              <span>
                target <b className="text-cream">{num(mo.target)}</b>
              </span>
            </div>
            <div className="relative my-2 h-6 rounded bg-cream/10">
              <div
                className="absolute inset-y-0 left-0 rounded bg-[var(--money-cash)]"
                style={{ width: `${Math.min(100, (mo.everyday / Math.max(1, mo.target)) * 100)}%` }}
              />
              <div
                className="absolute -inset-y-1 w-0.5 bg-cream"
                style={{ left: `${(mo.day / Math.max(1, mo.days)) * 100}%` }}
                title="how far through the month"
              />
            </div>
            <p className="text-xs text-cream-dimmer">
              Day {mo.day} of {mo.days}, {Math.round((mo.day / Math.max(1, mo.days)) * 100)}% of
              the month (the line).
            </p>
            <ul className="mt-3 text-sm tabular-nums">
              <li className="flex justify-between gap-4 border-t border-rule py-1.5">
                <span className="text-cream-dim">Non-routine so far</span>
                <span className="text-cream">
                  {num(mo.nonroutine)}
                  {mo.lump ? ` of ${num(mo.lump)} for ${mo.lump_label}` : ""}
                </span>
              </li>
              {(mo.work > 0 || mo.reimbursed > 0) && (
                <li className="flex justify-between gap-4 border-t border-rule py-1.5">
                  <span className="text-cream-dim">Work trips charged / reimbursed</span>
                  <span className="text-cream">
                    {num(mo.work)} / {num(mo.reimbursed)}
                  </span>
                </li>
              )}
              <li className="flex justify-between gap-4 border-t border-rule py-1.5">
                <span className="text-cream-dim">Target for a month like this</span>
                <span className="text-cream">{num(mo.target + mo.lump)}</span>
              </li>
            </ul>
          </div>
        )}

        <div>
          <h2 className="font-display text-xl font-bold text-cream">Next up</h2>
          <p className="text-xs text-cream-dim">The next few things that move the money</p>
          <ul className="mt-3">
            {model.events.slice(0, 5).map((e, i) => (
              <li
                key={i}
                className="grid grid-cols-[5rem_1fr_auto] items-baseline gap-3 border-t border-rule py-2 text-sm"
              >
                <span className="font-semibold text-cream">
                  {e.month_only ? monthShort(e.date.slice(0, 7), model.horizon) : dayShort(e.date)}
                </span>
                <span className="text-cream-dim">{cap1(e.what)}</span>
                <span className="tabular-nums text-cream-dimmer">
                  {e.amount == null
                    ? ""
                    : e.amount < 0
                      ? `−${num(-e.amount)}`
                      : `+${num(e.amount)}`}
                </span>
              </li>
            ))}
          </ul>
          <Link
            href="/money/calendar"
            className="mt-2 inline-block text-xs font-medium text-cream underline hover:text-cat-money"
          >
            See it on the calendar
          </Link>
        </div>
      </SectionBand>
    </>
  );
}
