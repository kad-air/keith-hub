"use client";

import { useState } from "react";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { MoneyEmptyState, SectionBand, useBoxSize } from "./ui";
import {
  MON,
  addMonths,
  cap1,
  dayLong,
  dayShort,
  goalLabel,
  kfmt,
  listWords,
  monthEnd,
  monthLong,
  monthShort,
  niceStep,
  num,
  signed,
  ym,
} from "@/lib/money/view.ts";
import type { MoneyPayment } from "@/lib/money/types.ts";

const SV_LOAN = "color-mix(in srgb, var(--money-debt) 38%, rgb(var(--ink)))";

function splitParts(p: MoneyPayment, goalLbl: string) {
  return [
    ...(p.refill >= 1 ? [{ name: `Fidelity back to its ${goalLbl} goal`, v: p.refill, done: false, fill: true }] : []),
    ...p.to.map(([name, v, done]) => ({ name, v, done: Boolean(done), fill: false })),
  ];
}

export default function PlanView() {
  const { model, liveOverlay } = useMoney();
  const svBox = useBoxSize();
  const [svHoverIdx, setSvHoverIdx] = useState<number | null>(null);

  if (!model) {
    return (
      <>
        <MoneyNav active="plan" />
        <MoneyEmptyState />
      </>
    );
  }

  const payments = model.payments ?? [];
  const firstPay = payments[0] ?? null;
  const goneCount = firstPay ? firstPay.to.filter((t) => t[2]).length : 0;
  const numWord = ["", "one", "two", "three", "four", "five", "six", "seven", "eight"][goneCount] ?? String(goneCount);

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
    t ? ((t.getTime() - loYear.getTime()) / Math.max(1, hiYear.getTime() - loYear.getTime())) * (anyNever ? 92 : 100) : 98;
  const yearTicks: number[] = [];
  const spanYrs = hiYear.getFullYear() - loYear.getFullYear();
  for (let y = loYear.getFullYear(); y <= hiYear.getFullYear(); y++) {
    if (spanYrs <= 4 || (y - loYear.getFullYear()) % 2 === 0) yearTicks.push(y);
  }

  // Monthly debt payments chart (service block)
  const svc = model.service ?? null;
  const svW = svBox.width;
  const svH = Math.max(240, svBox.height || 280);
  const svNarrow = svW < 520;
  const svM = { l: svNarrow ? 42 : 52, r: svNarrow ? 10 : 16, t: 26, b: 28 };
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
  const svcDrops = svc?.steps.filter((s) => s[1] <= -250).map((s) => `${num(-s[1])} less from ${monthLong(s[0], model.horizon)}`) ?? [];
  const svcInst = svc?.installments[0] ?? 0;

  // Spend comparison options
  const spend = model.spend ?? null;
  const curGoal = goalLabel(model);

  return (
    <>
      <MoneyNav active="plan" />

      <h2 className="font-display text-2xl font-bold text-cream sm:text-3xl">
        {goneCount && firstPay
          ? `${cap1(numWord)} debt${goneCount > 1 ? "s" : ""} gone with the ${monthLong(firstPay.month, model.horizon)} vests, all clear by ${model.free ? monthLong(model.free, model.horizon) : "the horizon"}`
          : "The pay order"}
      </h2>
      <p className="mt-1.5 max-w-3xl text-sm text-cream-dim">
        The order: {model.rules?.order ?? "pay order"}. When vest cash lands, what the weeks until
        the next vest don&apos;t need goes to debt, top to bottom; a promo about to end is ranked at
        the rate after it, so it is paid before it jumps. Between vests, minimums and fixed payments
        only.
      </p>

      {/* Pay-order ladder */}
      <div className="mt-5 border-t-2 border-cream">
        <div className="hidden grid-cols-[1.8rem_minmax(0,14rem)_5.8rem_minmax(0,1fr)_5.2rem] items-center gap-3 border-b border-cream py-1.5 text-xs text-cream-dimmer md:grid">
          <span />
          <span>In the order it is paid off</span>
          <span className="text-right">Today</span>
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
              ? " estimated"
              : d.source === "statement" || d.source === "keith"
                ? ""
                : " assumed";
          let rate = d.promo_end
            ? `${d.rate_now}% to ${dayShort(d.promo_end)} '${d.promo_end.slice(2, 4)}, then ${d.apr}%${src}`
            : `${d.apr}%${src}`;
          if (d.promo_end && Math.abs(d.ranked_at - d.rate_now) > 0.05) {
            rate += `; ranked at ${d.ranked_at}% for the year`;
          }
          if (d.kind === "loan" && d.payment != null) rate += `; fixed ${num(d.payment)} a month`;
          if (d.own) {
            rate +=
              d.kind === "loan"
                ? "; runs out on its own payments"
                : "; its minimums clear it";
          }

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
                      title={`${monthShort(mk, model.horizon)}: ${num(v)} from the vests`}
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
          <span className="text-cream">All in scope</span>
          <span className="text-right tabular-nums text-cream">{num(totalNow)}</span>
          <div className="hidden md:block" />
          <span className="text-right tabular-nums text-cream">
            {model.free ? monthShort(model.free, model.horizon) : "—"}
          </span>
        </div>
      </div>
      <p className="mt-2 max-w-3xl text-xs text-cream-dimmer">
        Each line is that debt&apos;s balance at each month-end on its own scale, from{" "}
        {monthShort(pathFrom, model.horizon)} to the debt-free month. Dashed lines are the March
        vests and bonus; dotted ones are other paying vests. Rates marked estimated come from
        Monarch&apos;s interest charges; statements settle them.
      </p>

      {/* Monthly debt payments */}
      {svc && svMonths.length > 0 && (
        <SectionBand className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-cream">
              {svcFloor && svcFloor[0] > svMonths[0][0]
                ? `Monthly debt payments: ${num(svMonths[0][1])} in ${monthShort(svMonths[0][0], model.horizon)}, down to ${num(svcFloor[1])} by ${monthShort(svcFloor[0], model.horizon)}`
                : `Monthly debt payments: ${num(svMonths[0][1])} in ${monthShort(svMonths[0][0], model.horizon)}`}
            </h2>
            <div className="flex flex-wrap gap-3 text-xs text-cream-dim">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-sm bg-[var(--money-debt)]" />
                Card minimums
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block h-3 w-3 rounded-sm"
                  style={{ background: SV_LOAN }}
                />
                {svcLoans.length
                  ? `Loan payments (${listWords(svcLoans.map((l) => l.name))})`
                  : "Loan payments"}
              </span>
            </div>
          </div>

          <div ref={svBox.ref} className="relative mt-3 h-[260px] w-full sm:h-[300px]">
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
                      <rect
                        x={xx}
                        y={svY(r[2])}
                        width={w}
                        height={svY(0) - svY(r[2])}
                        fill={SV_LOAN}
                      />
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
              const step = svc.steps.find((s) => s[0] === r[0]);
              const withVest = svc.with_vest?.[svHoverIdx] ?? [];
              const inst = svc.installments[svHoverIdx] ?? 0;
              const xx = svX(svHoverIdx) + svBW / 2;
              return (
                <div
                  className="pointer-events-none absolute top-1 z-10 w-[240px] max-w-[calc(100%-16px)] border border-rule-strong bg-ink-raised p-2.5 text-xs shadow-lg"
                  style={{
                    left: xx + 256 > svW ? Math.max(0, xx - 250) : xx + 12,
                  }}
                >
                  <p className="font-semibold text-cream">
                    {monthLong(r[0], model.horizon)}: {num(r[1])}
                  </p>
                  <div className="mt-1 space-y-0.5 tabular-nums">
                    {svc.by
                      .filter((d) => (d.dues[svHoverIdx] ?? 0) >= 0.5)
                      .map((d) => (
                        <div key={d.name} className="flex justify-between gap-3">
                          <span className="text-cream-dim">
                            {d.name}
                            {d.kind === "loan" ? "" : " minimum"}
                          </span>
                          <span className="text-cream">{num(d.dues[svHoverIdx])}</span>
                        </div>
                      ))}
                  </div>
                  {step && (
                    <p className="mt-1 border-t border-rule pt-1 text-cream-dimmer">
                      {step[1] < 0 ? "Down" : "Up"} {num(Math.abs(step[1]))} from{" "}
                      {monthShort(addMonths(r[0], -1), model.horizon)}
                    </p>
                  )}
                  {withVest.length > 0 && (
                    <p className="mt-1 text-cream-dimmer">
                      {dayShort(withVest[0][2])} vest clears{" "}
                      {listWords(withVest.map((x) => x[0]))}.
                    </p>
                  )}
                  {inst >= 0.5 && (
                    <p className="mt-1 text-cream-dimmer">
                      Plus {num(inst)} of device installments in everyday spending.
                    </p>
                  )}
                </div>
              );
            })()}
          </div>
          <p className="mt-2 max-w-3xl text-xs text-cream-dimmer">
            {svcDrops.length > 0 ? `Falls as debts clear: ${listWords(svcDrops)}. ` : ""}
            {svcInst >= 0.5
              ? `Not in it: ${svc.installments_on ?? "Apple Card"} device installments (${num(svcInst)}/mo now), counted in everyday spending.`
              : ""}
          </p>
        </SectionBand>
      )}

      {/* Each big payment + What moves the date */}
      <SectionBand className="mt-8 grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="font-display text-xl font-bold text-cream">Each big payment</h2>
          <p className="text-xs text-cream-dim">
            What each vest or bonus pays, once Fidelity has what the weeks to the next one need
          </p>
          <ul className="mt-3">
            {payments.map((p, idx) => {
              const parts = splitParts(p, goalLabel(model, p.month));
              const sum = parts.reduce((s, q) => s + q.v, 0);
              const when =
                p.days.length > 1
                  ? `${dayShort(p.days[0][0])} to ${dayShort(p.days[p.days.length - 1][0])}, ${p.days[0][0].slice(0, 4)}`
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
                      .map((pt) => `${pt.name} ${num(pt.v)}${pt.done ? " (paid off)" : ""}`)
                      .join(" · ")}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <h2 className="font-display text-xl font-bold text-cream">What moves the date</h2>
          <p className="text-xs text-cream-dim">When debt reaches zero if one thing changes</p>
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

      {/* Where everyday spending goes comparison table */}
      {spend && (
        <SectionBand className="mt-8">
          <h2 className="font-display text-xl font-bold text-cream">Where everyday spending goes</h2>
          <p className="mt-1 text-xs text-cream-dim">
            Your plan against alternatives. Daily Cash is {(spend.daily_cash * 100).toFixed(2)}% on
            Apple&apos;s own spending and {Math.round(spend.store_rate * 100)}% on store spending put
            on Apple or Costco.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-cream text-xs text-cream-dimmer">
                  <th className="py-2 pr-3 text-left font-medium">Where spending goes</th>
                  <th className="px-2 py-2 text-right font-medium">Interest</th>
                  <th className="px-2 py-2 text-right font-medium">Daily Cash</th>
                  <th className="px-2 py-2 text-right font-medium">Against plan</th>
                  <th className="px-2 py-2 text-right font-medium">Lowest in Jan</th>
                  <th className="py-2 pl-2 text-right font-medium">Apple at zero</th>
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
                        {jan ? num(jan[1]) : `above ${curGoal}`}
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
        </SectionBand>
      )}
    </>
  );
}
