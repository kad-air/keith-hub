"use client";

import { useState } from "react";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { MoneyEmptyState, SectionBand, useBoxSize } from "./ui";
import {
  KK,
  mo1,
  monthEnd,
  monthLong,
  monthShort,
  num,
  ym,
} from "@/lib/money/view.ts";
import type { MoneyCushionOption } from "@/lib/money/types.ts";

const CU_COLOR: Record<string, string> = {
  plan: "var(--money-cash)",
  flat: "rgb(var(--cream))",
  early: "var(--money-warn)",
};

export default function CushionView() {
  const { model } = useMoney();
  const box = useBoxSize();
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  if (!model) {
    return (
      <>
        <MoneyNav active="cushion" />
        <MoneyEmptyState />
      </>
    );
  }

  const C = model.cushion;
  if (!C || !C.options.length) {
    return (
      <>
        <MoneyNav active="cushion" />
        <p className="text-sm text-cream-dim">No cushion comparison in this forecast snapshot.</p>
      </>
    );
  }

  const P = C.options.find((o) => o.plan) ?? C.options[0];
  const others = C.options.filter((o) => o !== P);
  const flat = others.find((o) => !o.from);
  const y0 = Number(model.as_of.slice(0, 4)) + 1;
  const ys = [y0, y0 + 1, y0 + 2];
  const allSameFree = new Set(C.options.map((o) => o.free)).size === 1;
  const cuAt = (o: MoneyCushionOption, m: string) => o.runway.find((x) => x[0] === m)?.[3] ?? null;
  const cuGoal = (o: MoneyCushionOption, m: string) => (o.from && m >= o.from ? o.goal : C.floor);

  // Chart geometry
  const W = box.width;
  const H = Math.max(260, box.height || 340);
  const narrow = W < 520;
  const keys = C.options[0].runway.map((r) => r[0]);
  const margin = { l: narrow ? 34 : 44, r: narrow ? 16 : 24, t: 18, b: 28 };
  const pw = Math.max(10, W - margin.l - margin.r);
  const ph = Math.max(10, H - margin.t - margin.b);
  const T0 = monthEnd(keys[0]).getTime();
  const T1 = monthEnd(keys[keys.length - 1]).getTime();
  const x = (t: number) => margin.l + ((t - T0) / Math.max(1, T1 - T0)) * pw;
  const hi = Math.max(6.5, ...C.options.flatMap((o) => o.runway.map((r) => r[3])));
  const top = Math.ceil(hi);
  const y = (v: number) => margin.t + ph - (v / top) * ph;
  const yStep = top > 10 ? 2 : 1;
  const yTicks: number[] = [];
  for (let v = 0; v <= top; v += yStep) yTicks.push(v);

  const yrTicks: number[] = [];
  for (let yr = Number(keys[0].slice(0, 4)) + 1; new Date(yr, 0, 1).getTime() <= T1; yr++) {
    yrTicks.push(yr);
  }

  const pts = (o: MoneyCushionOption, idx: 3 | 4) =>
    o.runway.map((r) => `${x(monthEnd(r[0]).getTime())},${y(r[idx])}`).join(" ");

  const allLowsMonths = P.lows.map((l) => l[0]);
  const marchMonths = Array.from(
    new Set(C.options.flatMap((o) => o.marches.map((m) => m[0]))),
  ).sort();

  return (
    <>
      <MoneyNav active="cushion" />

      <h2 className="font-display text-2xl font-bold text-cream sm:text-3xl">
        {P.from
          ? `The cushion steps up to ${KK(P.goal)} after the March ${ym(P.from).y} vests, ${
              allSameFree
                ? `and debt-free is still ${monthLong(P.free, model.horizon)}`
                : `debt-free ${monthLong(P.free, model.horizon)}`
            }`
          : `A ${KK(C.floor)} cushion, debt-free ${monthLong(P.free, model.horizon)}`}
      </h2>
      <p className="mt-1.5 max-w-3xl text-sm text-cream-dim">
        {P.from
          ? `Your plan: Fidelity's lowest day at ${KK(C.floor)} through the March ${ym(P.from).y} vests, then ${KK(P.goal)}${flat ? `, for about ${num(-flat.vs)} more interest than ${KK(C.floor)} throughout. ` : ". "}`
          : ""}
        Insurance, not a forecast: if pay and vests stopped, how long Fidelity alone would carry
        the household.
      </p>

      <div className="mt-5 grid border-t-2 border-cream sm:grid-cols-3">
        {C.options.map((o, i) => (
          <div
            key={o.key}
            className={`py-3 ${
              i < C.options.length - 1 ? "border-b border-rule sm:border-b-0 sm:border-r sm:pr-4" : ""
            } ${i > 0 ? "sm:pl-4" : ""}`}
          >
            <div className="font-semibold text-cream">{o.label}</div>
            <div className="text-xs font-semibold text-[var(--money-cash)]">
              {o === P
                ? "Your plan"
                : `${o.vs < 0 ? "saves" : "costs"} ${num(Math.abs(o.vs))}${o.vs < 0 ? "" : " more"} in interest`}
            </div>
            <p className="mt-1 text-xs text-cream-dim">
              Debt-free {monthLong(o.free, model.horizon)}. Bare-bones runway after the March{" "}
              {ys.join(" / ")} vests:{" "}
              {ys
                .map((yr) => {
                  const v = cuAt(o, `${yr}-03`);
                  return v == null ? "—" : v.toFixed(1);
                })
                .join(" / ")}{" "}
              months.
              {o === P && o.why && (
                <span className="mt-1 block text-cream-dimmer">{o.why}.</span>
              )}
            </p>
          </div>
        ))}
      </div>

      <SectionBand className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-cream">
            Months Fidelity alone would last
          </h2>
          <div className="flex flex-wrap gap-3 text-xs text-cream-dim">
            {C.options.map((o) => (
              <span key={o.key} className="flex items-center gap-1.5">
                <span
                  className="inline-block h-0.5 w-4"
                  style={{ background: CU_COLOR[o.key] ?? "rgb(var(--cream))" }}
                />
                {o.label}
                {o === P ? " (your plan)" : ""}
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-4 border-t border-dashed border-[var(--money-cash)]" />
              Your plan, as planned
            </span>
          </div>
        </div>
        <p className="mt-1 text-xs text-cream-dim">
          Fidelity at each month-end against bare bones ({num(C.bare.monthly)} today plus minimums),
          with no paycheck and no more vests.
        </p>

        <div ref={box.ref} className="relative mt-3 h-[300px] w-full sm:h-[360px]">
          {W > 0 && (
            <svg
              width={W}
              height={H}
              role="img"
              aria-label="Months of bare-bones spending Fidelity covers at each month-end"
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
                    {v}
                  </text>
                </g>
              ))}
              {[3, 6].map((v) => (
                <g key={`rule-${v}`}>
                  <line
                    x1={margin.l}
                    x2={W - margin.r}
                    y1={y(v)}
                    y2={y(v)}
                    stroke="rgb(var(--cream-dimmer))"
                    strokeDasharray="2 3"
                  />
                  <text
                    x={margin.l + 6}
                    y={y(v) - 6}
                    fill="rgb(var(--cream))"
                    fontWeight={600}
                    fontSize={11}
                  >
                    {v} months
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
                points={pts(P, 4)}
                fill="none"
                stroke="var(--money-cash)"
                strokeWidth={1.25}
                strokeDasharray="4 3"
              />
              {[...C.options].reverse().map((o) => (
                <polyline
                  key={o.key}
                  points={pts(o, 3)}
                  fill="none"
                  stroke={CU_COLOR[o.key] ?? "rgb(var(--cream))"}
                  strokeWidth={2.25}
                  strokeLinejoin="round"
                />
              ))}
              {hoverKey && (() => {
                const xx = x(monthEnd(hoverKey).getTime());
                return (
                  <g>
                    <line
                      x1={xx}
                      x2={xx}
                      y1={margin.t}
                      y2={margin.t + ph}
                      stroke="rgb(var(--cream-dimmer))"
                    />
                    {C.options.map((o) => {
                      const v = cuAt(o, hoverKey);
                      if (v == null) return null;
                      return (
                        <circle
                          key={o.key}
                          cx={xx}
                          cy={y(v)}
                          r={4.5}
                          fill={CU_COLOR[o.key] ?? "rgb(var(--cream))"}
                          stroke="rgb(var(--ink))"
                          strokeWidth={2}
                        />
                      );
                    })}
                  </g>
                );
              })()}
              <rect
                x={margin.l}
                y={0}
                width={pw}
                height={H}
                fill="transparent"
                onPointerMove={(e) => {
                  const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!rect) return;
                  const t = T0 + ((e.clientX - rect.left - margin.l) / pw) * (T1 - T0);
                  let best = keys[0];
                  for (const k of keys) {
                    if (
                      Math.abs(monthEnd(k).getTime() - t) <
                      Math.abs(monthEnd(best).getTime() - t)
                    ) {
                      best = k;
                    }
                  }
                  setHoverKey(best);
                }}
                onPointerLeave={() => setHoverKey(null)}
              />
            </svg>
          )}
          {hoverKey && W > 0 && (() => {
            const xx = x(monthEnd(hoverKey).getTime());
            const pRow = P.runway.find((r) => r[0] === hoverKey);
            return (
              <div
                className="pointer-events-none absolute top-2 z-10 min-w-[210px] border border-rule-strong bg-ink-raised p-2.5 text-xs shadow-lg"
                style={{ left: xx + 225 > W ? Math.max(0, xx - 220) : xx + 12 }}
              >
                <p className="font-semibold text-cream">
                  {monthLong(hoverKey, model.horizon)}, month-end
                </p>
                <div className="mt-1 space-y-0.5 tabular-nums">
                  {C.options.map((o) => {
                    const row = o.runway.find((r) => r[0] === hoverKey);
                    if (!row) return null;
                    return (
                      <div key={o.key} className="flex justify-between gap-3">
                        <span className="text-cream-dim">{o.label}</span>
                        <span className="text-cream">
                          {mo1(row[3])}, {num(row[1])}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {pRow && (
                  <p className="mt-1 border-t border-rule pt-1 text-cream-dimmer">
                    As planned: {mo1(pRow[4])}; minimums {num(pRow[2])}/mo
                  </p>
                )}
              </div>
            );
          })()}
        </div>

        <p className="mt-2 text-xs text-cream-dimmer">
          Today Fidelity&apos;s {num(P.now.cash)} covers {mo1(P.now.bare)} of bare bones (
          {mo1(P.now.planned)} as planned); minimums {num(P.now.mins)} a month now.
        </p>

        <details className="mt-3 text-xs">
          <summary className="cursor-pointer py-1 text-cream-dim hover:text-cream">
            Fidelity&apos;s lowest day each month, under each goal
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-cream text-cream-dimmer">
                  <th className="py-1.5 pr-3 text-left font-medium">Month</th>
                  {C.options.map((o) => (
                    <th key={o.key} className="px-2 py-1.5 text-right font-medium">
                      {o.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {allLowsMonths.map((mk) => (
                  <tr key={mk} className="border-b border-rule tabular-nums">
                    <td className="py-1.5 pr-3 text-cream-dim">
                      {monthShort(mk, model.horizon)}
                    </td>
                    {C.options.map((o) => {
                      const l = o.lows.find((x) => x[0] === mk);
                      if (!l) return <td key={o.key} />;
                      return (
                        <td
                          key={o.key}
                          className={`px-2 py-1.5 text-right ${
                            l[1] < cuGoal(o, mk) - 0.5 ? "text-[var(--money-warn)]" : "text-cream"
                          }`}
                        >
                          {num(l[1])}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </SectionBand>

      <SectionBand className="mt-8 grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="font-display text-xl font-bold text-cream">What&apos;s in bare bones</h2>
          <p className="text-xs text-cream-dim">
            {num(C.bare.monthly)} a month, averaged over {C.bare.window}. No restaurants,
            entertainment, shopping, Venmo, trip, Christmas or non-routine.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <tbody>
                {C.bare.items.map(([k, v]) => (
                  <tr key={k} className="border-b border-rule tabular-nums">
                    <td className="py-1.5 pr-3 text-cream-dim">{k}</td>
                    <td className="py-1.5 text-right text-cream">{num(v)}</td>
                  </tr>
                ))}
                <tr className="border-t border-cream font-semibold tabular-nums">
                  <td className="py-2 pr-3 text-cream">A month</td>
                  <td className="py-2 text-right text-cream">{num(C.bare.monthly)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-cream-dimmer">
            Severance and the 401(k) are left out. Early withdrawal generally carries a 10% penalty
            plus income tax; not tax advice.
          </p>
        </div>

        <div>
          <h2 className="font-display text-xl font-bold text-cream">
            What each March sends to debt
          </h2>
          <p className="text-xs text-cream-dim">
            After Fidelity is back to its goal, under each goal
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-cream text-xs text-cream-dimmer">
                  <th className="py-2 pr-3 text-left font-medium">Vests</th>
                  {C.options.map((o) => (
                    <th key={o.key} className="px-2 py-2 text-right font-medium">
                      {o.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {marchMonths.map((mk) => {
                  const baseVal = P.marches.find((r) => r[0] === mk)?.[1] ?? 0;
                  return (
                    <tr key={mk} className="border-b border-rule tabular-nums">
                      <td className="py-2 pr-3 text-cream-dim">
                        {monthShort(mk, model.horizon)}
                      </td>
                      {C.options.map((o) => {
                        const v = o.marches.find((r) => r[0] === mk)?.[1] ?? 0;
                        return (
                          <td key={o.key} className="px-2 py-2 text-right text-cream">
                            {num(v)}
                            {o !== P && Math.abs(v - baseVal) >= 1 && (
                              <span className="block text-[11px] text-cream-dimmer">
                                {v < baseVal ? "−" : "+"}
                                {num(Math.abs(v - baseVal))}
                              </span>
                            )}
                          </td>
                        );
                      })}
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
