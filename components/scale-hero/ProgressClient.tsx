"use client";

// Progress: the streak, the last twelve weeks, the level map, speed bests
// with their history, and recent runs. Days are counted in this device's
// time zone.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { levelById, levelNumber } from "@/lib/scale-hero/levels";
import { streakFrom, localDay } from "@/lib/scale-hero/streak";
import type { LadderRow, RunRow, SpeedBest } from "@/lib/scale-hero/store";
import { toQuery, type PatternParams } from "@/lib/scale-hero/patternParams";
import { ScaleHeroNav } from "./ScaleHeroNav";

type Data = { ladder: LadderRow[]; speedBests: SpeedBest[]; times: string[]; recent: RunRow[] };
const CACHE = "scale-hero:progress:v1";

export function ProgressClient() {
  const [data, setData] = useState<Data | null>(null);
  const [tz, setTz] = useState("America/Denver");
  useEffect(() => {
    setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Denver");
    try {
      const raw = localStorage.getItem(CACHE);
      if (raw) setData(JSON.parse(raw));
    } catch {}
    fetch("/api/scale-hero/progress")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Data | null) => {
        if (!j) return;
        setData(j);
        try {
          localStorage.setItem(CACHE, JSON.stringify(j));
        } catch {}
      })
      .catch(() => {});
  }, []);

  const streak = useMemo(() => (data ? streakFrom(data.times, tz) : null), [data, tz]);

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <h1 className="font-display text-2xl text-cream">Progress</h1>
      {!data ? (
        <p className="mt-2 text-sm text-cream-dim">Loading…</p>
      ) : (
        <>
          <section className="mt-4 grid grid-cols-3 gap-2" aria-label="Streak">
            <Tile n={streak!.current} label={streak!.current === 1 ? "day streak" : "day streak"} note={streak!.playedToday ? "played today" : streak!.current ? "play today to keep it" : ""} />
            <Tile n={streak!.longest} label="longest" />
            <Tile n={streak!.days.length} label={streak!.days.length === 1 ? "day played" : "days played"} />
          </section>
          <Calendar days={new Set(streak!.days)} tz={tz} />

          <h2 className="mt-8 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">Levels</h2>
          <ol className="mt-2 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
            {data.ladder.map(({ level, progress, unlocked }) => (
              <li key={level.id}>
                <Link
                  href={`/practice/scale-hero/level/${level.id}`}
                  className={`block rounded border p-1.5 text-center ${unlocked ? "border-rule/60 bg-ink-raised/30" : "border-rule/30 opacity-50"}`}
                  title={`${level.title}${progress ? ` · best ${progress.bestAccuracy}%` : ""}`}
                >
                  <span className="block font-display text-lg text-cream">{levelNumber(level.id)}</span>
                  <span className="block text-[0.65rem] tracking-wider" aria-label={`${progress?.bestStars ?? 0} stars`}>
                    <span className="text-cat-practice">{"★".repeat(progress?.bestStars ?? 0)}</span>
                    <span className="text-cream-dimmer/60">{"★".repeat(3 - (progress?.bestStars ?? 0))}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>

          <h2 className="mt-8 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">Speed bests</h2>
          {data.speedBests.length === 0 ? (
            <p className="mt-2 text-sm text-cream-dim">
              None yet. The speed ladder opens from level 5, and from free play.
            </p>
          ) : (
            <ul className="mt-2 space-y-3">
              {data.speedBests.map((b) => (
                <li key={b.patternKey} className="rounded border border-rule/60 bg-ink-raised/30 p-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 text-sm text-cream-dim">{b.label}</p>
                    <p className="shrink-0 font-display text-2xl text-cream">
                      {b.bestBpm}
                      <span className="ml-1 font-mono text-xs text-cream-dim">bpm</span>
                    </p>
                  </div>
                  <BpmLine history={b.history} tz={tz} />
                  <Link
                    href={`/practice/scale-hero/speed?${toQuery({ ...(b.pattern as unknown as PatternParams), bpm: Math.max(30, b.bestBpm - 12) })}`}
                    className="mt-1 inline-block font-mono text-[0.7rem] text-cat-practice underline"
                  >
                    Climb again
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-8 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">Recent runs</h2>
          {data.recent.length === 0 ? (
            <p className="mt-2 text-sm text-cream-dim">Nothing played yet.</p>
          ) : (
            <table className="mt-2 w-full font-mono text-xs text-cream-dim">
              <tbody>
                {data.recent.map((r) => (
                  <tr key={r.id} className="border-t border-rule/30">
                    <td className="py-1 pr-2">{new Date(r.playedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</td>
                    <td className="py-1 pr-2 text-cream">{r.levelId ? `Level ${levelNumber(r.levelId) || r.levelId}${levelById(r.levelId) ? `: ${levelById(r.levelId)!.title}` : ""}` : r.kind === "improv" ? "Jam" : "Free play"}</td>
                    <td className="py-1 pr-2">{r.bpm} bpm</td>
                    <td className="py-1 pr-2 text-right">{r.accuracy}%</td>
                    <td className="py-1 text-right text-cat-practice">{"★".repeat(r.stars)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </article>
  );
}

function Tile({ n, label, note }: { n: number; label: string; note?: string }) {
  return (
    <div className="rounded border border-rule/60 bg-ink-raised/30 p-3">
      <p className="font-display text-3xl text-cream">{n}</p>
      <p className="font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dim">{label}</p>
      {note && <p className="mt-0.5 text-[0.7rem] text-cream-dimmer">{note}</p>}
    </div>
  );
}

/** The last twelve weeks, a square a day, filled when something was played. */
function Calendar({ days, tz }: { days: Set<string>; tz: string }) {
  const cells = useMemo(() => {
    const out: { day: string; played: boolean; future: boolean }[] = [];
    const now = new Date();
    const today = localDay(now, tz);
    // Start on the Monday 11 weeks before this week's Monday.
    const [y, m, d] = today.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d));
    const dow = (t.getUTCDay() + 6) % 7;
    t.setUTCDate(t.getUTCDate() - dow - 7 * 11);
    for (let i = 0; i < 84; i++) {
      const day = t.toISOString().slice(0, 10);
      out.push({ day, played: days.has(day), future: day > today });
      t.setUTCDate(t.getUTCDate() + 1);
    }
    return out;
  }, [days, tz]);
  return (
    <div className="mt-3">
      <div className="grid grid-flow-col grid-rows-7 gap-[3px]" style={{ gridAutoColumns: "minmax(0, 1fr)" }} role="img" aria-label={`Played on ${cells.filter((c) => c.played).length} of the last 84 days`}>
        {cells.map((c) => (
          <div
            key={c.day}
            title={`${c.day}${c.played ? " · played" : ""}`}
            className={`aspect-square rounded-[3px] ${c.future ? "bg-transparent" : c.played ? "bg-cat-practice" : "bg-cream-dimmer/15"}`}
          />
        ))}
      </div>
      <p className="mt-1 font-mono text-[0.6rem] text-cream-dimmer">Last 12 weeks, Monday at the top</p>
    </div>
  );
}

/** One series: the best clean tempo of each session, with a hover readout. */
function BpmLine({ history, tz }: { history: { at: string; bpm: number }[]; tz: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (history.length < 2) {
    return <p className="mt-1 font-mono text-[0.65rem] text-cream-dimmer">{history.length} session so far; the line starts at two.</p>;
  }
  const W = 400;
  const H = 80;
  const pad = 6;
  const lo = Math.min(...history.map((h) => h.bpm)) - 4;
  const hi = Math.max(...history.map((h) => h.bpm)) + 4;
  const x = (i: number) => pad + (i / (history.length - 1)) * (W - pad * 2);
  const y = (b: number) => H - pad - ((b - lo) / (hi - lo)) * (H - pad * 2);
  const pts = history.map((h, i) => `${x(i)},${y(h.bpm)}`).join(" ");
  const h = hover !== null ? history[hover] : null;
  return (
    <div className="relative mt-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label={`Best clean tempo by session: ${history.map((p) => p.bpm).join(", ")} bpm`}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const fx = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((fx - pad) / (W - pad * 2)) * (history.length - 1));
          setHover(Math.max(0, Math.min(history.length - 1, i)));
        }}
      >
        <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} className="stroke-rule" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <polyline points={pts} fill="none" className="stroke-cat-practice" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {history.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.bpm)} r={hover === i ? 5 : 4} className="fill-cat-practice stroke-ink-raised" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute -top-6 -translate-x-1/2 whitespace-nowrap rounded border border-rule/60 bg-ink px-1.5 py-0.5 font-mono text-[0.65rem] text-cream"
          style={{ left: `${(x(hover!) / W) * 100}%` }}
        >
          {h.bpm} bpm · {new Date(h.at).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: tz })}
        </div>
      )}
    </div>
  );
}
