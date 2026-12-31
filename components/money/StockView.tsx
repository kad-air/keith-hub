"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { HealthDot, MoneyEmptyState, SectionBand, useBoxSize } from "./ui";
import {
  buildStockSteps,
  clampStockPrice,
  clockTime,
  dayShort,
  goalWords,
  interpolateStockRun,
  kfmt,
  monthEnd,
  monthLong,
  monthShort,
  niceStep,
  num,
  signed,
  stockFirstVest,
  stockMonthsApart,
  stockShiftLabel,
  stockTodayRun,
  usd,
  addMonths,
} from "@/lib/money/view.ts";

const QUOTE_MAX_AGE_MS = 4 * 86_400_000;

export default function StockView() {
  const { model, quote, nowMs } = useMoney();
  const box = useBoxSize();
  const [price, setPrice] = useState<number | null>(null);
  const [typed, setTyped] = useState<string>("");
  const [typedNote, setTypedNote] = useState<string>("");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const inputFocusedRef = useRef(false);

  const S = model?.stock ?? null;

  const validQuote = useMemo(() => {
    if (!S || !quote || nowMs == null) return null;
    const lo = S.runs[0].price;
    const hi = S.runs[S.runs.length - 1].price;
    const age = nowMs - Date.parse(quote.at);
    if (age >= QUOTE_MAX_AGE_MS || quote.price < lo || quote.price > hi) return null;
    return quote;
  }, [S, quote, nowMs]);

  const homePrice = useMemo(() => {
    if (!S) return null;
    const t = stockTodayRun(S);
    return validQuote ? clampStockPrice(S, validQuote.price) : t.price;
  }, [S, validQuote]);

  const prevHomeRef = useRef<number | null>(null);
  useEffect(() => {
    if (!S || homePrice == null) return;
    const lo = S.runs[0].price;
    const hi = S.runs[S.runs.length - 1].price;
    setPrice((prev) => {
      if (prev == null || prev < lo || prev > hi) return homePrice;
      if (prevHomeRef.current != null && Math.abs(prev - prevHomeRef.current) < 0.005) {
        return homePrice;
      }
      return prev;
    });
    prevHomeRef.current = homePrice;
  }, [S, homePrice]);

  useEffect(() => {
    if (price != null && !inputFocusedRef.current) {
      setTyped(usd(price).slice(1));
    }
  }, [price]);

  const steps = useMemo(() => (S ? buildStockSteps(S) : []), [S]);

  if (!model) {
    return (
      <>
        <MoneyNav active="stock" />
        <MoneyEmptyState />
      </>
    );
  }
  if (!S || !S.runs.length) {
    return (
      <>
        <MoneyNav active="stock" />
        <p className="text-sm text-cream-dim">No NTRA price sensitivity runs in this snapshot.</p>
      </>
    );
  }

  const runs = S.runs;
  const lo = runs[0].price;
  const hi = runs[runs.length - 1].price;
  const todayRun = stockTodayRun(S);
  const curPrice = price ?? homePrice ?? todayRun.price;
  const r = interpolateStockRun(runs, curPrice);
  const stopBelow = r.a;
  const srcNote = r.exact ? "" : ` (from the run at ${usd(stopBelow.price)})`;
  const about = r.exact ? "" : "about ";
  const atHome = homePrice != null && Math.abs(curPrice - homePrice) < 0.005;

  const march = stockFirstVest(todayRun, model.as_of.slice(0, 7));
  const firstTo = (run: typeof todayRun) =>
    run.to_debt.find(([mk]) => mk === march)?.[1] ?? 0;
  const di = r.interest - todayRun.interest;
  const dm = firstTo(r) - firstTo(todayRun);
  const roundInt = (v: number) => (r.exact ? v : Math.round(v / 100) * 100);

  let low = Infinity;
  let lowAt: string | null = null;
  let under = 0;
  let zero = 0;
  S.months.forEach((mk, i) => {
    if (!march || mk <= march || (r.free && mk > r.free)) return;
    if (r.low[i] < low) {
      low = r.low[i];
      lowAt = mk;
    }
    if (r.state[i] >= 2) under++;
    if (r.state[i] === 3) zero++;
  });

  const winterLow = S.months
    .map((mk, i) => ({ mk, i }))
    .filter(({ mk, i }) => march && mk <= march && todayRun.state[i] >= 2)
    .reduce<{ mk: string; v: number } | null>(
      (acc, { mk, i }) => (!acc || todayRun.low[i] < acc.v ? { mk, v: todayRun.low[i] } : acc),
      null,
    );

  const setPriceClamped = (val: number, fromTyped = false) => {
    const next = clampStockPrice(S, val);
    setPrice(next);
    setTyped(usd(next).slice(1));
    setTypedNote(
      fromTyped && Math.abs(val - next) > 0.004
        ? ` · the runs go from ${usd(lo)} to ${usd(hi)}`
        : "",
    );
  };

  const applyTyped = () => {
    const v = parseFloat(typed.replace(/[$,\s]/g, ""));
    if (Number.isFinite(v) && v > 0) setPriceClamped(v, true);
    else setTyped(usd(curPrice).slice(1));
  };

  const stepStop = (dir: 1 | -1) => {
    const next =
      dir > 0
        ? runs.find((run) => run.price > curPrice + 0.004)
        : [...runs].reverse().find((run) => run.price < curPrice - 0.004);
    if (next) setPriceClamped(next.price);
  };

  const pct = (curPrice / S.now - 1) * 100;
  const refWord = validQuote ? "the forecast's" : "today's";
  const posPct = (p: number) => ((p - lo) / Math.max(1, hi - lo)) * 100;
  const quoteWhen = validQuote ? clockTime(new Date(validQuote.at)) : "";

  // Chart geometry
  const W = box.width;
  const H = Math.max(260, box.height || 340);
  const narrow = W < 520;
  const lastIdxCandidates = [r.free, todayRun.free].map((k) => {
    if (!k) return S.months.length - 1;
    const i = S.months.indexOf(addMonths(k, 6));
    return i < 0 ? S.months.length - 1 : i;
  });
  const nMonths = Math.max(...lastIdxCandidates) + 1;
  const chartKeys = S.months.slice(0, nMonths);
  const margin = { l: narrow ? 42 : 54, r: narrow ? 16 : 24, t: 18, b: 28 };
  const pw = Math.max(10, W - margin.l - margin.r);
  const ph = Math.max(10, H - margin.t - margin.b);
  const T0 = monthEnd(chartKeys[0]).getTime();
  const T1 = monthEnd(chartKeys[nMonths - 1]).getTime();
  const x = (t: number) => margin.l + ((t - T0) / Math.max(1, T1 - T0)) * pw;
  const top0 = Math.max(1, ...r.debt.slice(0, nMonths), ...todayRun.debt.slice(0, nMonths));
  const ySt = niceStep(top0, narrow ? 4 : 5);
  const yTop = Math.ceil(top0 / ySt) * ySt;
  const y = (v: number) => margin.t + ph - (Math.max(0, v) / yTop) * ph;
  const yTicks: number[] = [];
  for (let v = 0; v <= yTop + 0.5; v += ySt) yTicks.push(v);
  const yrsSpan = Number(chartKeys[nMonths - 1].slice(0, 4)) - Number(chartKeys[0].slice(0, 4));
  const yrEvery = yrsSpan > 6 ? 2 : 1;
  const yrTicks: number[] = [];
  for (let yr = Number(chartKeys[0].slice(0, 4)) + 1; new Date(yr, 0, 1).getTime() <= T1; yr++) {
    if ((yr - Number(chartKeys[0].slice(0, 4))) % yrEvery === 0) yrTicks.push(yr);
  }
  const lineOf = (vals: number[]) =>
    chartKeys.map((mk, i) => `${x(monthEnd(mk).getTime())},${y(vals[i] ?? 0)}`).join(" ");

  const debtNames = model.debts
    .map((d) => d.name)
    .filter((n) => n in stopBelow.cleared && (stopBelow.cleared[n] || todayRun.cleared[n]));
  const vestMonths = Array.from(
    new Set([...stopBelow.to_debt, ...todayRun.to_debt].map((v) => v[0])),
  ).sort();
  const vestEnd =
    [stopBelow.free, todayRun.free].filter(Boolean).sort().pop() ?? model.horizon;

  return (
    <>
      <MoneyNav active="stock" />

      <h2 className="font-display text-2xl font-bold text-cream sm:text-3xl">
        {r.free
          ? `At ${usd(curPrice)}, debt-free by ${monthLong(r.free, model.horizon)}`
          : `At ${usd(curPrice)}, the debt isn't clear by ${model.horizon.slice(0, 4)}`}
      </h2>
      <p className="mt-1.5 max-w-3xl text-sm text-cream-dim">
        Drag NTRA&apos;s price, or type one, held flat at every vest from now on. Full runs at{" "}
        {runs.length} prices from {usd(lo)} to {usd(hi)} (every ${S.step} plus each flip point).
        Forecast uses {usd(S.now)} ({dayShort(S.date)})
        {validQuote
          ? `; latest quote is ${usd(validQuote.price)} (${quoteWhen}, ${validQuote.source}).`
          : "."}
      </p>

      {/* Slider control block */}
      <div className="mt-5 grid gap-5 border-t-2 border-cream pt-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
        <div>
          <span className="block text-xs text-cream-dim">NTRA at every vest</span>
          <span className="block font-display text-5xl font-bold leading-none tabular-nums text-cream">
            {usd(curPrice)}
          </span>
          <span className="mt-1 block text-xs text-cream-dim">
            {validQuote && atHome ? "NTRA's latest price · " : ""}
            {r.exact === todayRun
              ? validQuote
                ? `the forecast's price (${dayShort(S.date)})`
                : "today's price"
              : Math.abs(pct) < 0.05
                ? `${refWord} price, to the cent`
                : `${pct > 0 ? "+" : "−"}${Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0)}% from ${refWord} ${usd(S.now)}`}
            {typedNote}
          </span>
          <label className="mt-2 flex items-center gap-2 text-xs text-cream-dim">
            Or type a price
            <span className="inline-flex items-center border border-rule bg-ink px-2 py-1 text-cream">
              $
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                value={typed}
                aria-label="NTRA's price at every vest, in dollars"
                onFocus={() => {
                  inputFocusedRef.current = true;
                }}
                onChange={(e) => setTyped(e.target.value)}
                onBlur={() => {
                  inputFocusedRef.current = false;
                  applyTyped();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyTyped();
                  }
                }}
                className="w-[7ch] bg-transparent pl-0.5 text-sm tabular-nums text-cream outline-none"
              />
            </span>
          </label>
          <div className="mt-2.5">
            <button
              type="button"
              disabled={atHome}
              onClick={() => homePrice != null && setPriceClamped(homePrice)}
              className={`border px-3 py-1.5 text-xs font-semibold ${
                atHome
                  ? "cursor-default border-rule text-cream-dimmer"
                  : "border-cream text-cream hover:bg-cream/10"
              }`}
            >
              {atHome
                ? validQuote
                  ? `At NTRA's latest price, ${usd(homePrice!)} (${quoteWhen})`
                  : `At today's price, ${usd(homePrice!)} (${dayShort(S.date)})`
                : validQuote
                  ? `↺ Reset to NTRA's latest price, ${usd(homePrice!)} (${quoteWhen})`
                  : `↺ Reset to today's price, ${usd(homePrice!)} (${dayShort(S.date)})`}
            </button>
          </div>
        </div>

        <div>
          <div className="relative pb-8">
            <input
              type="range"
              min={lo}
              max={hi}
              step="any"
              value={curPrice}
              aria-label="NTRA's price at every vest from now on"
              onChange={(e) => setPriceClamped(Math.round(Number(e.target.value)))}
              className="h-10 w-full cursor-grab accent-[var(--money-debt)] active:cursor-grabbing"
            />
            <div className="pointer-events-none absolute inset-x-2 bottom-0 h-7 text-[11px] tabular-nums text-cream-dimmer">
              {S.flips.map(([fp]) => (
                <span
                  key={fp}
                  className="absolute top-0 h-1 border-l border-rule-strong"
                  style={{ left: `${posPct(fp)}%` }}
                />
              ))}
              <span className="absolute left-0 top-1">{usd(lo)}</span>
              <span className="absolute right-0 top-1">{usd(hi)}</span>
              <span
                className="absolute top-1 -translate-x-1/2 whitespace-nowrap font-semibold text-cream"
                style={{ left: `${posPct(todayRun.price)}%` }}
              >
                {validQuote ? "forecast" : "today"} {usd(todayRun.price)}
              </span>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => stepStop(-1)}
              className="border border-rule px-3 py-1.5 text-xs text-cream hover:border-cat-money/60"
            >
              ‹ Lower stop
            </button>
            <button
              type="button"
              onClick={() => stepStop(1)}
              className="border border-rule px-3 py-1.5 text-xs text-cream hover:border-cat-money/60"
            >
              Higher stop ›
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPIs */}
      <div className="mt-5 grid grid-cols-2 border-t-2 border-cream sm:grid-cols-4">
        <div className="border-r border-rule py-3 pr-3">
          <div className="text-xs text-cream-dim">Debt-free</div>
          <div className="mt-0.5 font-display text-2xl font-bold text-cream">
            {r.free ? monthShort(r.free, model.horizon) : `Not by ${model.horizon.slice(0, 4)}`}
          </div>
          <div className="text-xs text-cream-dimmer">{stockShiftLabel(r, todayRun, model.horizon)}</div>
        </div>
        <div className="py-3 pl-3 sm:border-r sm:border-rule sm:pr-3">
          <div className="text-xs text-cream-dim">Interest to debt-free</div>
          <div className="mt-0.5 font-display text-2xl font-bold tabular-nums text-cream">
            {r.free ? `${about}${num(roundInt(r.interest))}` : "—"}
          </div>
          <div className="text-xs text-cream-dimmer">
            {!r.free
              ? `not clear by ${model.horizon.slice(0, 4)}`
              : r.exact === todayRun
                ? "at today's price"
                : `${di < 0 ? "saves" : "costs"} ${about}${num(roundInt(Math.abs(di)))} vs today`}
          </div>
        </div>
        <div className="border-r border-t border-rule py-3 pr-3 sm:border-t-0 sm:pl-3">
          <div className="text-xs text-cream-dim">
            {march ? `${monthShort(march, model.horizon)} vests to debt` : "Vests to debt"}
          </div>
          <div className="mt-0.5 font-display text-2xl font-bold tabular-nums text-cream">
            {num(firstTo(r))}
          </div>
          <div className="text-xs text-cream-dimmer">
            {r.exact === todayRun
              ? "after Fidelity is back to its goal"
              : `${Math.abs(dm) < 1 ? "same" : signed(dm)} vs today${srcNote}`}
          </div>
        </div>
        <div className="border-t border-rule py-3 pl-3 sm:border-t-0">
          <div className="text-xs text-cream-dim">Fidelity lowest after vests</div>
          <div className="mt-0.5 font-display text-2xl font-bold tabular-nums text-cream">
            {!Number.isFinite(low)
              ? "—"
              : !r.free && zero > 0
                ? "Runs short"
                : under === 0
                  ? "Holds its goal"
                  : zero > 0
                    ? `Short ${kfmt(-low)}`
                    : `Dips to ${kfmt(low)}`}
          </div>
          <div className="text-xs text-cream-dimmer">
            {!Number.isFinite(low)
              ? ""
              : !r.free && zero > 0
                ? `under zero in ${zero} months`
                : under === 0
                  ? `lowest ${num(low)} (${monthShort(lowAt, model.horizon)})${srcNote}`
                  : `${under} mo under goal${zero ? `, ${zero} under zero` : ""}${srcNote}`}
          </div>
        </div>
      </div>

      {/* Warning sentence */}
      <p className="mt-4 max-w-3xl text-sm text-cream-dim">
        {!r.free ? (
          <>
            <HealthDot state="short" />
            At this price the vests don&apos;t cover the gap between pay and spending: the debt
            isn&apos;t clear by {model.horizon.slice(0, 4)} unless spending changes. Clears from
            about {usd(S.flips.length ? S.flips[0][0] : runs[0].price)}.
          </>
        ) : zero > 0 ? (
          <>
            <HealthDot state="short" />
            Fidelity runs out between vests in {zero} month{zero === 1 ? "" : "s"} (lowest{" "}
            {num(low)} in {monthShort(lowAt, model.horizon)}).
          </>
        ) : under > 0 ? (
          <>
            <HealthDot state="under" />
            Fidelity dips under its goal ({goalWords(model)}) in {under} month
            {under === 1 ? "" : "s"} after the {monthShort(march, model.horizon)} vests, lowest{" "}
            {num(low)} in {monthShort(lowAt, model.horizon)}.
          </>
        ) : (
          <>
            <HealthDot state="ok" />
            Fidelity holds its goal ({goalWords(model)}) every month after the{" "}
            {monthShort(march, model.horizon)} vests at this price.
          </>
        )}
        {winterLow && (
          <>
            {" "}
            This winter dips under its goal at any price (lowest {num(winterLow.v)} in{" "}
            {monthShort(winterLow.mk, model.horizon)}), before the {monthShort(march, model.horizon)}{" "}
            vests land.
          </>
        )}
      </p>

      {/* Month-end debt comparison chart */}
      <SectionBand className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-cream">Debt at each month-end</h2>
          <div className="flex gap-4 text-xs text-cream-dim">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 bg-[var(--money-debt)]" />
              At {usd(curPrice)}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dashed border-cream-dimmer" />
              At today&apos;s price
            </span>
          </div>
        </div>
        <div ref={box.ref} className="relative mt-3 h-[280px] w-full sm:h-[340px]">
          {W > 0 && (
            <svg
              width={W}
              height={H}
              role="img"
              aria-label="Debt at each month-end at chosen NTRA price vs today's price"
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
              {yrTicks.map((yr) => {
                const xx = x(new Date(yr, 0, 1).getTime());
                return (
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
                );
              })}
              <polyline
                points={lineOf(todayRun.debt)}
                fill="none"
                stroke="rgb(var(--cream-dimmer))"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
              <polyline
                points={lineOf(r.debt)}
                fill="none"
                stroke="var(--money-debt)"
                strokeWidth={2.5}
                strokeLinejoin="round"
              />
              {(r.exact === todayRun ? [r] : [todayRun, r]).map((run, idx) => {
                if (!run.free || !chartKeys.includes(run.free)) return null;
                const mine = run === r;
                const xx = x(monthEnd(run.free).getTime());
                return (
                  <g key={idx}>
                    <circle
                      cx={xx}
                      cy={y(0)}
                      r={mine ? 5.5 : 4}
                      fill={mine ? "var(--money-cash)" : "rgb(var(--ink))"}
                      stroke={mine ? "rgb(var(--ink))" : "rgb(var(--cream-dimmer))"}
                      strokeWidth={2}
                    />
                    {(mine || r.free !== todayRun.free) && (
                      <text
                        x={xx}
                        y={y(0) - (mine ? 12 : 26)}
                        textAnchor="middle"
                        fontSize={11}
                        fontWeight={mine ? 600 : 400}
                        fill="rgb(var(--cream))"
                      >
                        {monthShort(run.free, model.horizon)}
                      </text>
                    )}
                  </g>
                );
              })}
              {hoverIdx != null && (
                <g>
                  <line
                    x1={x(monthEnd(chartKeys[hoverIdx]).getTime())}
                    x2={x(monthEnd(chartKeys[hoverIdx]).getTime())}
                    y1={margin.t}
                    y2={margin.t + ph}
                    stroke="rgb(var(--cream-dimmer))"
                  />
                  <circle
                    cx={x(monthEnd(chartKeys[hoverIdx]).getTime())}
                    cy={y(todayRun.debt[hoverIdx])}
                    r={4}
                    fill="rgb(var(--cream-dimmer))"
                    stroke="rgb(var(--ink))"
                    strokeWidth={2}
                  />
                  <circle
                    cx={x(monthEnd(chartKeys[hoverIdx]).getTime())}
                    cy={y(r.debt[hoverIdx])}
                    r={4.5}
                    fill="var(--money-debt)"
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
                onPointerMove={(e) => {
                  const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!rect) return;
                  const tt = T0 + ((e.clientX - rect.left - margin.l) / pw) * (T1 - T0);
                  let best = 0;
                  chartKeys.forEach((mk, j) => {
                    if (
                      Math.abs(monthEnd(mk).getTime() - tt) <
                      Math.abs(monthEnd(chartKeys[best]).getTime() - tt)
                    ) {
                      best = j;
                    }
                  });
                  setHoverIdx(best);
                }}
                onPointerLeave={() => setHoverIdx(null)}
              />
            </svg>
          )}
          {hoverIdx != null && W > 0 && (() => {
            const mk = chartKeys[hoverIdx];
            const xx = x(monthEnd(mk).getTime());
            const paid = r.to_debt.find((v) => v[0] === mk)?.[1] ?? 0;
            return (
              <div
                className="pointer-events-none absolute top-2 z-10 min-w-[210px] border border-rule-strong bg-ink-raised p-2.5 text-xs shadow-lg"
                style={{ left: xx + 225 > W ? Math.max(0, xx - 220) : xx + 12 }}
              >
                <p className="font-semibold text-cream">
                  {monthLong(mk, model.horizon)}, month-end
                </p>
                <div className="mt-1 space-y-0.5 tabular-nums">
                  <div className="flex justify-between gap-3">
                    <span className="text-cream-dim">Debt at {usd(curPrice)}</span>
                    <span className="text-cream">
                      {r.exact ? "" : "about "}
                      {num(r.debt[hoverIdx])}
                    </span>
                  </div>
                  {r.exact !== todayRun && (
                    <div className="flex justify-between gap-3">
                      <span className="text-cream-dim">At today&apos;s price</span>
                      <span className="text-cream">{num(todayRun.debt[hoverIdx])}</span>
                    </div>
                  )}
                  {paid > 0 && (
                    <div className="flex justify-between gap-3">
                      <span className="text-[var(--money-debt)]">Vests to debt</span>
                      <span className="text-cream">{num(paid)}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-3">
                    <span className="text-cream-dim">Fidelity low</span>
                    <span
                      className={
                        r.state[hoverIdx] >= 2 ? "text-[var(--money-debt)]" : "text-cream"
                      }
                    >
                      {num(r.low[hoverIdx])}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </SectionBand>

      {/* Steps + payoff/vest tables */}
      <SectionBand className="mt-8 grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="font-display text-xl font-bold text-cream">Where the date moves</h2>
          <p className="text-xs text-cream-dim">Click a row to jump there</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-cream text-xs text-cream-dimmer">
                  <th className="py-2 pr-3 text-left font-medium">NTRA at every vest</th>
                  <th className="px-2 py-2 text-right font-medium">Debt-free</th>
                  <th className="py-2 pl-2 text-right font-medium">Interest</th>
                </tr>
              </thead>
              <tbody>
                {steps.map((s, i) => {
                  const inBand = runs.filter(
                    (run) => run.price >= s.lo - 0.005 && run.price <= s.hi + 0.995,
                  );
                  const firstIn = inBand[0];
                  const active = curPrice >= s.lo - 0.005 && curPrice < s.hi + 1;
                  const isTodayBand = S.now >= s.lo - 0.005 && S.now < s.hi + 1;
                  const rangeLbl =
                    i === 0
                      ? `${usd(s.lo)} and up`
                      : i === steps.length - 1
                        ? `under ${usd(s.hi + 1)}`
                        : s.lo === s.hi
                          ? usd(s.lo)
                          : `${usd(s.lo)} to ${usd(s.hi)}`;
                  const ints = inBand.filter((run) => run.free).map((run) => run.interest);
                  const intLbl = !ints.length
                    ? ""
                    : Math.min(...ints) === Math.max(...ints)
                      ? num(ints[0])
                      : `${num(Math.min(...ints))}–${num(Math.max(...ints))}`;
                  return (
                    <tr
                      key={`${s.lo}-${s.hi}`}
                      onClick={() => firstIn && setPriceClamped(firstIn.price)}
                      className={`border-b border-rule tabular-nums ${
                        firstIn ? "cursor-pointer hover:bg-ink-raised/60" : ""
                      } ${active ? "bg-ink-raised font-semibold text-cream" : "text-cream-dim"}`}
                    >
                      <td className="py-1.5 pr-3 text-left">
                        {rangeLbl}
                        {isTodayBand && (
                          <span className="ml-1.5 text-[11px] font-normal text-cream-dimmer">
                            today
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        {s.free
                          ? monthShort(s.free, model.horizon)
                          : `not by ${model.horizon.slice(0, 4)}`}
                      </td>
                      <td className="py-1.5 pl-2 text-right">{intLbl}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h2 className="font-display text-xl font-bold text-cream">When each debt clears</h2>
          <p className="text-xs text-cream-dim">
            {stopBelow === todayRun
              ? "At today's price, in the pay order"
              : `At ${usd(stopBelow.price)}${r.exact ? "" : " (stop below)"} vs today's price`}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-cream text-xs text-cream-dimmer">
                  <th className="py-2 pr-3 text-left font-medium">Debt</th>
                  <th className="px-2 py-2 text-right font-medium">Paid off</th>
                  <th className="py-2 pl-2 text-right font-medium">Today</th>
                </tr>
              </thead>
              <tbody>
                {debtNames.map((name) => {
                  const xM = stopBelow.cleared[name];
                  const yM = todayRun.cleared[name];
                  const delta = xM && yM ? stockMonthsApart(xM, yM) : 0;
                  const cls =
                    !xM && yM
                      ? "font-semibold text-[var(--money-warn)]"
                      : xM && !yM
                        ? "font-semibold text-[var(--money-cash)]"
                        : delta > 0
                          ? "font-semibold text-[var(--money-cash)]"
                          : delta < 0
                            ? "font-semibold text-[var(--money-warn)]"
                            : "text-cream";
                  return (
                    <tr key={name} className="border-b border-rule tabular-nums">
                      <td className="py-1.5 pr-3 text-cream-dim">{name}</td>
                      <td className={`px-2 py-1.5 text-right ${cls}`}>
                        {xM
                          ? monthShort(xM, model.horizon)
                          : `not by ${model.horizon.slice(0, 4)}`}
                      </td>
                      <td className="py-1.5 pl-2 text-right text-cream-dimmer">
                        {yM
                          ? monthShort(yM, model.horizon)
                          : `not by ${model.horizon.slice(0, 4)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h2 className="mt-7 font-display text-xl font-bold text-cream">
            What the vests send to debt
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-cream text-xs text-cream-dimmer">
                  <th className="py-2 pr-3 text-left font-medium">Month</th>
                  <th className="px-2 py-2 text-right font-medium">At {usd(stopBelow.price)}</th>
                  <th className="py-2 pl-2 text-right font-medium">At today&apos;s price</th>
                </tr>
              </thead>
              <tbody>
                {vestMonths
                  .filter((mk) => mk <= vestEnd)
                  .map((mk) => {
                    const xv = stopBelow.to_debt.find((v) => v[0] === mk)?.[1] ?? 0;
                    const yv = todayRun.to_debt.find((v) => v[0] === mk)?.[1] ?? 0;
                    return (
                      <tr key={mk} className="border-b border-rule tabular-nums">
                        <td className="py-1.5 pr-3 text-cream-dim">
                          {monthShort(mk, model.horizon)}
                        </td>
                        <td className="px-2 py-1.5 text-right text-cream">
                          {xv ? num(xv) : "—"}
                        </td>
                        <td className="py-1.5 pl-2 text-right text-cream-dimmer">
                          {yv ? num(yv) : "—"}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </SectionBand>
    </>
  );
}
