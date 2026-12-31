"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { DaySummary, MoneyEmptyState, useBoxSize } from "./ui";
import {
  DAY_MS,
  INCOME_KINDS,
  MON,
  addMonths,
  dayLong,
  dayNum,
  goalAt,
  goalWords,
  idxAt,
  isoDay,
  kfmt,
  monthEnd,
  monthLong,
  monthShort,
  monthSpan,
  niceStep,
  num,
  parseDay,
  shortEventLabel,
} from "@/lib/money/view.ts";

const RKEY = "money.range.days";
const RGAP = 6;

export default function DaysView() {
  const searchParams = useSearchParams();
  const { model, series, liveOverlay } = useMoney();
  const box = useBoxSize();
  const [rangeState, setRangeState] = useState<[number, number] | null>(null);
  const [hoverPos, setHoverPos] = useState<number | null>(null);
  const pointerTypeRef = useRef("mouse");

  const maxIdx = Math.max(0, (series?.points.length ?? 1) - 1);

  useEffect(() => {
    if (!model || !series) return;
    const qMonth = searchParams.get("month");
    const qFrom = searchParams.get("from");
    const qTo = searchParams.get("to");
    if (qMonth && /^\d{4}-\d{2}$/.test(qMonth)) {
      const [a, b] = monthSpan(series, qMonth);
      setRangeState([a, Math.max(b, Math.min(maxIdx, a + RGAP))]);
      return;
    }
    if (qFrom && qTo && /^\d{4}-\d{2}-\d{2}$/.test(qFrom) && /^\d{4}-\d{2}-\d{2}$/.test(qTo)) {
      const a = idxAt(series, qFrom);
      const b = Math.max(a + RGAP, idxAt(series, qTo));
      setRangeState([a, Math.min(maxIdx, b)]);
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(RKEY) || "null") as {
        from?: string | null;
        to?: string | null;
      } | null;
      if (saved && (saved.from || saved.to)) {
        const a = saved.from ? idxAt(series, saved.from) : 0;
        const b = saved.to ? idxAt(series, saved.to) : maxIdx;
        if (b - a >= RGAP) {
          setRangeState([a, b]);
          return;
        }
      }
    } catch {
      // ignore storage failure
    }
    setRangeState([0, maxIdx]);
  }, [model, series, searchParams, maxIdx]);

  const setRange = (a: number, b: number) => {
    if (!series) return;
    const i0 = Math.max(0, Math.min(maxIdx - RGAP, a));
    const i1 = Math.max(i0 + RGAP, Math.min(maxIdx, b));
    setRangeState([i0, i1]);
    setHoverPos(null);
    try {
      localStorage.setItem(
        RKEY,
        JSON.stringify({ from: i0 ? series.points[i0].k : null, to: series.points[i1].k }),
      );
    } catch {
      // ignore
    }
  };

  const presets = useMemo(() => {
    if (!model || !series) return [];
    const plus = (k: number) =>
      idxAt(
        series,
        isoDay(
          new Date(
            series.asOf.getFullYear(),
            series.asOf.getMonth() + k,
            series.asOf.getDate(),
          ),
        ),
      );
    const out: Array<[string, number, number]> = [
      ["1 month", 0, plus(1)],
      ["3 months", 0, plus(3)],
      ["1 year", 0, plus(12)],
    ];
    if (model.free) {
      out.push(["Until debt-free", 0, idxAt(series, isoDay(monthEnd(addMonths(model.free, 3))))]);
    }
    out.push([`All to ${model.horizon.slice(0, 4)}`, 0, maxIdx]);
    return out;
  }, [model, series, maxIdx]);

  if (!model || !series) {
    return (
      <>
        <MoneyNav active="days" />
        <MoneyEmptyState />
      </>
    );
  }

  const [i0, i1] = rangeState ?? [0, maxIdx];
  const V = series.points.slice(i0, i1 + 1);
  const shown = V.length;
  const fromToday = i0 === 0;
  const liveDebt = liveOverlay?.debtTotal ?? null;

  const isMonthWindow = (() => {
    const a = series.points[i0].t;
    const b = series.points[i1].t;
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      (i0 === 0 || a.getDate() === 1) &&
      b.getDate() === monthEnd(isoDay(b).slice(0, 7)).getDate()
    );
  })();
  const activeMonth = isMonthWindow ? series.points[i1].k.slice(0, 7) : "";

  const stepWindow = (dir: 1 | -1) => {
    const w = i1 - i0;
    if (isMonthWindow) {
      const [a, b] = monthSpan(series, addMonths(series.points[i1].k.slice(0, 7), dir));
      setRange(a, b);
      return;
    }
    const a = Math.max(0, Math.min(maxIdx - w, i0 + dir * (w + 1)));
    setRange(a, a + w);
  };

  // SVG chart
  const W = box.width;
  const H = Math.max(380, box.height || 460);
  const narrow = W < 520;
  const level: "years" | "months" | "weeks" | "days" =
    shown > 420 ? "years" : shown > 75 ? "months" : shown > 22 ? "weeks" : "days";
  const fine = level === "weeks" || level === "days";
  const m = { l: narrow ? 42 : 54, r: narrow ? 12 : 20, t: 26, b: level === "days" ? 42 : 26 };
  const gap = 40;
  const room = H - m.t - m.b - gap;
  const dh = room * (fine ? 0.32 : 0.5);
  const pw = Math.max(10, W - m.l - m.r);
  const T0 = V[0].t.getTime();
  const T1 = V[shown - 1].t.getTime() + DAY_MS;
  const x = (ms: number) => m.l + ((ms - T0) / Math.max(1, T1 - T0)) * pw;
  const dw = pw / Math.max(1, shown);
  const xl = (d: (typeof V)[number]) => x(d.t.getTime());
  const xc = (d: (typeof V)[number]) => xl(d) + dw / 2;

  const groups: Array<{ a: number; b: number; ds: typeof V; c?: number }> = [];
  if (shown <= pw) {
    for (const d of V) groups.push({ a: xl(d), b: xl(d) + dw, ds: [d] });
  } else {
    for (const d of V) {
      const col = Math.floor(xl(d) - m.l);
      const last = groups[groups.length - 1];
      if (last && last.c === col) last.ds.push(d);
      else groups.push({ c: col, a: m.l + col + 0.5, b: m.l + col + 0.5, ds: [d] });
    }
  }

  const goals: Array<{ g: number; a: number; b: number }> = [];
  for (const d of V) {
    const g = goalAt(model, d.k.slice(0, 7));
    const last = goals[goals.length - 1];
    if (last && last.g === g) last.b = xl(d) + dw;
    else goals.push({ g, a: xl(d), b: xl(d) + dw });
  }
  const goalEnd = goals[goals.length - 1]?.g ?? model.rules?.floor ?? 10_000;

  const makePanel = (k: "debt" | "cash", top: number, h: number, name: string, color: string) => {
    const tight = k === "debt" && fine;
    let lo = 0;
    let hi = Math.max(
      ...V.map((d) => d[k]),
      k === "debt" && liveDebt != null && fromToday ? liveDebt : 0,
      k === "cash" ? Math.max(...goals.map((s) => s.g)) : 0,
    );
    if (tight) {
      lo = Math.min(...V.map((d) => d.debt));
      const pad = Math.max(250, (hi - lo) * 0.15);
      hi += pad;
      lo = Math.max(0, lo - pad);
    }
    if (k === "cash") lo = Math.min(0, ...V.map((d) => d.cash));
    if (hi - lo < 1) hi = lo + 1000;
    const st = niceStep(hi - lo, h < 140 ? 2 : narrow ? 3 : 4);
    const base = Math.floor(lo / st) * st;
    const max = Math.ceil(hi / st) * st;
    const y = (v: number) => top + h - ((v - base) / (max - base)) * h;
    const ticks: number[] = [];
    for (let v = base; v <= max + 1; v += st) ticks.push(v);
    const pts: string[] = [];
    for (const g of groups) {
      const vs = g.ds.map((d) => d[k]);
      if (g.ds.length === 1) {
        pts.push(`${g.a},${y(vs[0])}`, `${g.b},${y(vs[0])}`);
      } else {
        const loI = vs.indexOf(Math.min(...vs));
        const hiI = vs.indexOf(Math.max(...vs));
        const order = [0, ...(loI < hiI ? [loI, hiI] : [hiI, loI]), vs.length - 1];
        for (const idx of order) pts.push(`${g.a},${y(vs[idx])}`);
      }
    }
    return { k, top, h, name, color, tight, base, ticks, y, line: pts.join(" ") };
  };

  const pd = makePanel("debt", m.t, dh, "Debt in scope", "var(--money-debt)");
  const pc = makePanel("cash", m.t + dh + gap, room - dh, "Fidelity checking", "var(--money-cash)");

  // Collision-avoiding event labels
  const placedBoxes: Array<[number, number, number, number]> = [
    [m.l, m.l + 190, pd.top - 24, pd.top - 2],
    [m.l, m.l + 190, pc.top - 24, pc.top - 2],
    [W - m.r - 70, W - m.r, pc.y(goalEnd) + 2, pc.y(goalEnd) + 20],
  ];
  const eventLabels: Array<{ x: number; y: number; text: string; isIn: boolean }> = [];
  const tryPlace = (
    side: "above" | "below",
    xx: number,
    yy: number,
    text: string,
    isIn: boolean,
    panel: typeof pd,
  ) => {
    const w = text.length * 6.8 + 10;
    const a = Math.max(m.l, Math.min(W - m.r - w, xx - w / 2));
    for (const s of [side, side === "above" ? "below" : "above"] as const) {
      for (let r = 0; r < (level === "days" ? 4 : 3); r++) {
        const ty = s === "above" ? yy - 9 - r * 16 : yy + 18 + r * 16;
        const b: [number, number, number, number] = [a, a + w, ty - 13, ty + 4];
        if (b[2] < panel.top || b[3] > panel.top + panel.h + 2) continue;
        if (placedBoxes.every(([x0, x1, y0, y1]) => b[1] < x0 || b[0] > x1 || b[3] < y0 || b[2] > y1)) {
          placedBoxes.push(b);
          eventLabels.push({ x: a + w / 2, y: ty, text, isIn });
          return;
        }
      }
    }
  };

  const eventDots: Array<{ key: string; cx: number; cy: number; r: number; fill: string; stroke: string }> = [];
  if (W > 0) {
    const every = level === "days" && dw >= 44;
    const fmtA = (a: number) => (every ? num(Math.abs(a)) : kfmt(Math.abs(a)));
    for (const d of V) {
      if (d.today) continue;
      const evs = series.events.get(d.i) ?? [];
      if (!evs.length) continue;
      const lump = evs.filter((e) => e.kind === "stock" || e.kind === "bonus");
      const extra = evs.filter((e) => e.kind === "extra").reduce((s, e) => s - e.amount, 0);
      if (level === "years") {
        if (lump.length) {
          eventDots.push({ key: `${d.k}-y`, cx: xc(d), cy: pc.y(d.cash), r: 2.5, fill: "var(--money-cash)", stroke: "rgb(var(--ink))" });
        }
        continue;
      }
      if (extra > 0.5) {
        eventDots.push({ key: `${d.k}-ex`, cx: xc(d), cy: pd.y(d.debt), r: 3.5, fill: "var(--money-debt)", stroke: "rgb(var(--ink))" });
        tryPlace("below", xc(d), pd.y(d.debt), `−${kfmt(extra)} to debt`, false, pd);
      }
      if (level === "months") {
        if (lump.length) {
          eventDots.push({ key: `${d.k}-l`, cx: xc(d), cy: pc.y(d.cash), r: 3.5, fill: "var(--money-cash)", stroke: "rgb(var(--ink))" });
          const lbl = `${lump.some((e) => e.kind === "bonus") ? "Bonus" : "Vest"} +${kfmt(lump.reduce((s, e) => s + e.amount, 0))}`;
          tryPlace("above", xc(d), pc.y(d.cash), lbl, true, pc);
        }
        continue;
      }
      const ins = evs.filter((e) => INCOME_KINDS.has(e.kind) && e.amount > 0);
      const outs = evs.filter((e) => !INCOME_KINDS.has(e.kind) || e.amount < 0);
      const r = Math.min(6, 2.5 + Math.sqrt(evs.reduce((s, e) => s + Math.abs(e.amount), 0)) / 30);
      eventDots.push({
        key: `${d.k}-d`,
        cx: xl(d) + 1,
        cy: pc.y(d.cash),
        r,
        fill: ins.length ? "var(--money-cash)" : "rgb(var(--ink))",
        stroke: ins.length ? "rgb(var(--ink))" : "rgb(var(--cream-dimmer))",
      });
      const floor = every ? 1 : dw < 16 ? 1000 : 400;
      const most = every ? 2 : 1;
      const big = (list: typeof evs) =>
        list.filter((e) => Math.abs(e.amount) >= floor).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
      const say = (list: typeof evs) =>
        list
          .slice(0, most)
          .map((e) => `${shortEventLabel(e.label)} ${e.amount < 0 ? "−" : "+"}${fmtA(e.amount)}`)
          .join(", ") + (list.length > most ? `, +${list.length - most} more` : "");
      if (big(ins).length) tryPlace("above", xl(d) + 1, pc.y(d.cash), say(big(ins)), true, pc);
      if (big(outs).length) tryPlace("below", xl(d) + 1, pc.y(d.cash), say(big(outs)), false, pc);
    }
  }

  const hoverDay = hoverPos != null ? V[Math.max(0, Math.min(V.length - 1, hoverPos))] : null;
  const pickDay = (clientX: number, rect: DOMRect) =>
    Math.max(0, Math.min(V.length - 1, Math.floor(((clientX - rect.left - m.l) / pw) * V.length)));

  return (
    <>
      <MoneyNav active="days" />

      <h2 className="font-display text-2xl font-bold text-cream">Debt and Fidelity, day by day</h2>
      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs text-cream-dim">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-[var(--money-debt)]" />
          Debt in scope
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-[var(--money-cash)]" />
          Fidelity checking
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 border-t border-dashed border-cream-dimmer" />
          {(model.rules?.steps ?? []).some(([mk]) => mk > model.as_of.slice(0, 7))
            ? `The goal (${goalWords(model)}), under it shaded`
            : `The ${goalWords(model)} goal, under it shaded`}
        </span>
      </div>

      {/* Controls */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {presets.map(([label, a, b]) => (
            <button
              key={label}
              type="button"
              aria-pressed={a === i0 && b === i1}
              onClick={() => setRange(a, b)}
              className={`border px-2.5 py-1 text-xs ${
                a === i0 && b === i1
                  ? "border-cream bg-cream text-ink"
                  : "border-rule text-cream-dim hover:border-cat-money/60 hover:text-cream"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={i0 === 0}
            onClick={() => stepWindow(-1)}
            className="border border-rule px-2.5 py-1 text-xs text-cream disabled:opacity-40"
          >
            ‹ Earlier
          </button>
          <select
            aria-label="Go to a month"
            value={activeMonth}
            onChange={(e) => {
              if (!e.target.value) return;
              const [a, b] = monthSpan(series, e.target.value);
              setRange(a, Math.max(b, Math.min(maxIdx, a + RGAP)));
            }}
            className="border border-rule bg-ink px-2 py-1 text-xs text-cream"
          >
            {!activeMonth && <option value="">Go to a month…</option>}
            {model.days.months.map((r) => {
              const mk = String(r[0]);
              return (
                <option key={mk} value={mk}>
                  {monthLong(mk, model.horizon)}
                </option>
              );
            })}
          </select>
          <button
            type="button"
            disabled={i1 === maxIdx}
            onClick={() => stepWindow(1)}
            className="border border-rule px-2.5 py-1 text-xs text-cream disabled:opacity-40"
          >
            Later ›
          </button>
        </div>
      </div>

      {/* 2-panel SVG chart */}
      <div ref={box.ref} className="relative mt-3 h-[420px] w-full sm:h-[480px]">
        {W > 0 && (
          <svg
            width={W}
            height={H}
            role="img"
            aria-label="Debt and Fidelity checking, day by day"
            className="overflow-visible text-[12px]"
          >
            {/* Weekend shading */}
            {fine &&
              V.map((d) =>
                d.t.getDay() === 6 ? (
                  <rect
                    key={`wk-${d.k}`}
                    x={xl(d)}
                    y={m.t - 6}
                    width={Math.min(2 * dw, m.l + pw - xl(d))}
                    height={H - m.b - m.t + 6}
                    fill="rgb(var(--cream))"
                    opacity={0.045}
                  />
                ) : null,
              )}

            {[pd, pc].map((p) => (
              <g key={p.k}>
                {p.ticks.map((v) => (
                  <g key={v}>
                    <line
                      x1={m.l}
                      x2={W - m.r}
                      y1={p.y(v)}
                      y2={p.y(v)}
                      stroke={v === 0 ? "rgb(var(--cream-dimmer))" : "rgb(var(--rule))"}
                      strokeWidth={1}
                    />
                    <text
                      x={m.l - 8}
                      y={p.y(v) + 4}
                      textAnchor="end"
                      fill="rgb(var(--cream-dimmer))"
                    >
                      {kfmt(v)}
                    </text>
                  </g>
                ))}
                <clipPath id={`clip-days-${p.k}`}>
                  <rect x={m.l} y={p.top - 2} width={pw} height={p.h + 4} />
                </clipPath>
                <g clipPath={`url(#clip-days-${p.k})`}>
                  {!p.tight && groups.length > 0 && (
                    <polygon
                      points={`${groups[0].a},${p.y(p.base)} ${p.line} ${groups[groups.length - 1].b},${p.y(p.base)}`}
                      fill={p.color}
                      opacity={0.1}
                    />
                  )}
                  <polyline
                    points={p.line}
                    fill="none"
                    stroke={p.color}
                    strokeWidth={fine ? 2.25 : 1.75}
                    strokeLinejoin="round"
                  />
                </g>
                <text x={m.l + 4} y={p.top - 10} fill="rgb(var(--cream))" fontWeight={600}>
                  {p.name}
                  {p.tight ? " (zoomed)" : ""}
                </text>
                {p.k === "cash" &&
                  goals.map((s, idx) => (
                    <g key={idx}>
                      <rect
                        x={s.a}
                        y={p.y(s.g)}
                        width={Math.max(0, s.b - s.a)}
                        height={Math.max(0, p.top + p.h - p.y(s.g))}
                        fill="var(--money-warn)"
                        opacity={0.08}
                      />
                      <line
                        x1={s.a}
                        x2={s.b}
                        y1={p.y(s.g)}
                        y2={p.y(s.g)}
                        stroke="rgb(var(--cream-dimmer))"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                      />
                      {idx > 0 && (
                        <line
                          x1={s.a}
                          x2={s.a}
                          y1={p.y(goals[idx - 1].g)}
                          y2={p.y(s.g)}
                          stroke="rgb(var(--cream-dimmer))"
                          strokeWidth={1}
                          strokeDasharray="3 3"
                        />
                      )}
                    </g>
                  ))}
                {p.k === "cash" && (
                  <text
                    x={W - m.r - 4}
                    y={p.y(goalEnd) + 15}
                    textAnchor="end"
                    fill="rgb(var(--cream-dimmer))"
                    fontSize={11}
                  >
                    {kfmt(goalEnd)} goal
                  </text>
                )}
                {p.k === "debt" && fromToday && (
                  <>
                    <circle
                      cx={xc(series.points[0])}
                      cy={p.y(series.points[0].debt)}
                      r={5}
                      fill="var(--money-debt)"
                      stroke="rgb(var(--ink))"
                      strokeWidth={2}
                    />
                    {liveDebt != null && (
                      <circle
                        cx={xc(series.points[0]) + 8}
                        cy={p.y(liveDebt)}
                        r={5}
                        fill="none"
                        stroke="rgb(var(--cream))"
                        strokeWidth={2}
                      />
                    )}
                  </>
                )}
              </g>
            ))}

            {eventDots.map((d) => (
              <circle
                key={d.key}
                cx={d.cx}
                cy={d.cy}
                r={d.r}
                fill={d.fill}
                stroke={d.stroke}
                strokeWidth={1.5}
              />
            ))}
            {eventLabels.map((l, idx) => (
              <text
                key={idx}
                x={l.x}
                y={l.y}
                textAnchor="middle"
                fontSize={11}
                fontWeight={l.isIn ? 600 : 400}
                fill={l.isIn ? "var(--money-cash)" : "rgb(var(--cream-dim))"}
                paintOrder="stroke"
                stroke="rgb(var(--ink))"
                strokeWidth={3}
              >
                {l.text}
              </text>
            ))}

            {/* X-axis ticks */}
            {(() => {
              const tickY = H - m.b;
              if (level === "years" || level === "months") {
                const every =
                  level === "years"
                    ? shown > 2200 && narrow
                      ? 24
                      : 12
                    : shown > 300
                      ? narrow
                        ? 6
                        : 3
                      : shown > 150
                        ? narrow
                          ? 3
                          : 2
                        : narrow
                          ? 2
                          : 1;
                const nodes: JSX.Element[] = [];
                for (
                  let t = new Date(V[0].t.getFullYear(), V[0].t.getMonth() + 1, 1);
                  t.getTime() < T1;
                  t = new Date(t.getFullYear(), t.getMonth() + 1, 1)
                ) {
                  if ((t.getFullYear() * 12 + t.getMonth()) % every !== 0) continue;
                  const xx = x(t.getTime());
                  const lbl = t.getMonth() ? MON[t.getMonth()] : String(t.getFullYear());
                  nodes.push(
                    <g key={t.toISOString()}>
                      <line x1={xx} x2={xx} y1={tickY} y2={tickY + 5} stroke="rgb(var(--cream-dimmer))" />
                      <text
                        x={xx}
                        y={tickY + 18}
                        textAnchor="middle"
                        fill={t.getMonth() === 0 && every < 12 ? "rgb(var(--cream))" : "rgb(var(--cream-dimmer))"}
                        fontWeight={t.getMonth() === 0 && every < 12 ? 600 : 400}
                      >
                        {lbl}
                      </text>
                    </g>,
                  );
                }
                return nodes;
              }
              return V.map((d) => {
                const isFirst = d.t.getDate() === 1;
                if (level === "weeks") {
                  if (d.t.getDay() !== 1 && !isFirst) return null;
                  const showLbl =
                    d.t.getDay() === 1 &&
                    !(narrow && d.t.getDate() > 7 && Math.floor(dayNum(d.t) / 7) % 2 === 1);
                  return (
                    <g key={d.k}>
                      <line
                        x1={xl(d)}
                        x2={xl(d)}
                        y1={m.t - 6}
                        y2={tickY}
                        stroke={isFirst ? "rgb(var(--cream-dimmer))" : "rgb(var(--rule))"}
                        opacity={isFirst ? 0.5 : 1}
                      />
                      {showLbl && (
                        <text
                          x={xl(d)}
                          y={tickY + 18}
                          textAnchor="middle"
                          fill={d.t.getDate() <= 7 ? "rgb(var(--cream))" : "rgb(var(--cream-dimmer))"}
                        >
                          {MON[d.t.getMonth()]} {d.t.getDate()}
                        </text>
                      )}
                    </g>
                  );
                }
                return (
                  <g key={d.k}>
                    <line x1={xl(d)} x2={xl(d)} y1={tickY} y2={tickY + 5} stroke="rgb(var(--cream-dimmer))" />
                    {(!narrow || d.t.getDay() === 1 || isFirst) && (
                      <text
                        x={xc(d)}
                        y={tickY + 16}
                        textAnchor="middle"
                        fill={isFirst ? "rgb(var(--cream))" : "rgb(var(--cream-dimmer))"}
                        fontWeight={isFirst ? 600 : 400}
                      >
                        {isFirst ? `${MON[d.t.getMonth()]} 1` : d.t.getDate()}
                      </text>
                    )}
                    <text
                      x={xc(d)}
                      y={tickY + 31}
                      textAnchor="middle"
                      fontSize={10}
                      fill="rgb(var(--cream-dimmer))"
                    >
                      {"SMTWTFS"[d.t.getDay()]}
                    </text>
                  </g>
                );
              });
            })()}

            {model.free && (() => {
              const tf = monthEnd(model.free).getTime() + DAY_MS;
              if (tf <= T0 || tf > T1) return null;
              const xf = x(tf);
              const right = xf < W * 0.62;
              return (
                <g>
                  <line
                    x1={xf}
                    x2={xf}
                    y1={m.t - 4}
                    y2={H - m.b}
                    stroke="rgb(var(--cream))"
                    strokeDasharray="2 3"
                  />
                  <text
                    x={xf + (right ? 6 : -6)}
                    y={m.t + 12}
                    textAnchor={right ? "start" : "end"}
                    fill="rgb(var(--cream))"
                    fontWeight={600}
                  >
                    Debt-free, {monthShort(model.free, model.horizon)}
                  </text>
                </g>
              );
            })()}

            {hoverDay && (
              <g>
                <line
                  x1={xc(hoverDay)}
                  x2={xc(hoverDay)}
                  y1={m.t - 4}
                  y2={H - m.b}
                  stroke="rgb(var(--cream-dimmer))"
                />
                <circle
                  cx={xc(hoverDay)}
                  cy={pd.y(hoverDay.debt)}
                  r={5}
                  fill="var(--money-debt)"
                  stroke="rgb(var(--ink))"
                  strokeWidth={2}
                />
                <circle
                  cx={xc(hoverDay)}
                  cy={pc.y(hoverDay.cash)}
                  r={5}
                  fill="var(--money-cash)"
                  stroke="rgb(var(--ink))"
                  strokeWidth={2}
                />
              </g>
            )}

            <rect
              x={m.l}
              y={0}
              width={pw}
              height={H}
              fill="transparent"
              style={{ cursor: level === "days" ? "default" : "zoom-in" }}
              onPointerDown={(e) => {
                pointerTypeRef.current = e.pointerType;
              }}
              onPointerMove={(e) => {
                const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                if (rect) setHoverPos(pickDay(e.clientX, rect));
              }}
              onPointerLeave={() => setHoverPos(null)}
              onClick={(e) => {
                if (pointerTypeRef.current !== "mouse" || level === "days") return;
                const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                if (!rect) return;
                const d = V[pickDay(e.clientX, rect)];
                if (level === "weeks") {
                  const mon = new Date(
                    d.t.getFullYear(),
                    d.t.getMonth(),
                    d.t.getDate() - ((d.t.getDay() + 6) % 7),
                  );
                  const b = Math.min(maxIdx, idxAt(series, isoDay(mon)) + 6);
                  setRange(Math.max(0, b - 6), b);
                } else {
                  const [a, b] = monthSpan(series, d.k.slice(0, 7));
                  setRange(a, Math.max(b, Math.min(maxIdx, a + RGAP)));
                }
              }}
            />
          </svg>
        )}

        {hoverDay && W > 0 && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-[260px] max-w-[calc(100%-16px)] border border-rule-strong bg-ink-raised p-3 shadow-lg"
            style={{
              left:
                xc(hoverDay) + 276 > W
                  ? Math.max(0, xc(hoverDay) - 270)
                  : xc(hoverDay) + 14,
            }}
          >
            <DaySummary d={hoverDay} series={series} />
          </div>
        )}
      </div>

      {/* Dual-handle range controls */}
      <div className="mt-3 grid grid-cols-2 items-center gap-2 text-xs text-cream-dim">
        <span>From: <b className="text-cream">{i0 ? dayLong(series.points[i0].t) : "Today"}</b></span>
        <span className="text-right">To: <b className="text-cream">{dayLong(series.points[i1].t)}</b></span>
        <input
          type="range"
          min={0}
          max={maxIdx}
          step={1}
          value={i0}
          aria-label="Chart starts"
          onChange={(e) => setRange(Math.min(Number(e.target.value), i1 - RGAP), i1)}
          className="w-full accent-[var(--money-cash)]"
        />
        <input
          type="range"
          min={0}
          max={maxIdx}
          step={1}
          value={i1}
          aria-label="Chart ends"
          onChange={(e) => setRange(i0, Math.max(Number(e.target.value), i0 + RGAP))}
          className="w-full accent-[var(--money-cash)]"
        />
      </div>
      <p className="mt-2 text-xs text-cream-dimmer">
        {level === "days"
          ? "Hover or tap a day for everything on it."
          : "Click the chart to zoom in; hover or tap a day for everything on it."}
        {" "}
        Every paycheck, bill, card autopay, loan payment and vest lands on its date; where pay
        alone can&apos;t hold the goal ({goalWords(model)}), Fidelity goes under it (shaded).
        {void parseDay}
      </p>
    </>
  );
}
