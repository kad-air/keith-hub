"use client";

import Link from "next/link";
import SectionTabKeys from "@/components/SectionTabKeys";
import { useMoney } from "./MoneyProvider";
import {
  clockTime,
  dayShort,
  effectiveSynced,
  isAccountStale,
  syncAgeDays,
} from "@/lib/money/view.ts";

export interface MoneyTab {
  key: string;
  label: string;
  href: string;
}

export const ALL_MONEY_TABS: MoneyTab[] = [
  { key: "overview", label: "Overview", href: "/money" },
  { key: "calendar", label: "Calendar", href: "/money/calendar" },
  { key: "days", label: "Day by day", href: "/money/days" },
  { key: "plan", label: "Plan", href: "/money/plan" },
  { key: "cushion", label: "Cushion", href: "/money/cushion" },
  { key: "stock", label: "NTRA price", href: "/money/stock" },
  { key: "ahead", label: "Ahead", href: "/money/ahead" },
  { key: "how", label: "How it works", href: "/money/how" },
];

export default function MoneyNav({ active }: { active: string }) {
  const { model, series, liveOverlay, liveLoading, monarchStatus, nowMs, refreshLive } =
    useMoney();

  const tabs = ALL_MONEY_TABS.filter((t) => {
    if (t.key === "cushion" && model && !model.cushion) return false;
    if (t.key === "stock" && model && !model.stock) return false;
    return true;
  });

  const staleDays = model?.rules?.stale_days ?? 3;
  const genHours =
    model && nowMs != null ? (nowMs - Date.parse(model.generated)) / 3.6e6 : null;
  const refreshOld = genHours != null && genHours > 26;

  const laggingOthers =
    model && nowMs != null
      ? [
          ...(model.checking
            ? [
                {
                  name: model.checking.name,
                  synced: effectiveSynced(
                    model.checking.synced,
                    model.checking.id_hash,
                    liveOverlay,
                  ),
                },
              ]
            : []),
          ...model.debts
            .filter((d) => !/apple/i.test(d.name))
            .map((d) => ({
              name: d.name,
              synced: effectiveSynced(d.synced, d.id_hash, liveOverlay),
            })),
        ].filter((a) => isAccountStale(a.synced, staleDays, nowMs))
      : [];

  const pending = model?.pending ?? [];
  const waiting = pending.filter((p) => !p.flag);
  const flagged = pending.filter((p) => p.flag);
  const openFails = model?.check?.fail ?? 0;

  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-2xl text-cream">Money</h1>
          {model && series && (
            <p className="font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer">
              as of {series.asOfText}
            </p>
          )}
        </div>
        {monarchStatus.connected && model && (
          <div className="flex items-center gap-2 font-mono text-[0.65rem] text-cream-dimmer">
            {liveOverlay?.readAt && !liveOverlay.error && (
              <span className="text-[var(--money-cash)]">
                live {clockTime(new Date(liveOverlay.readAt))}
              </span>
            )}
            <button
              type="button"
              onClick={() => void refreshLive()}
              disabled={liveLoading}
              className="border border-rule px-2 py-0.5 text-[0.65rem] uppercase tracking-kicker text-cream-dim transition-colors hover:border-cat-money/60 hover:text-cream disabled:opacity-50"
            >
              {liveLoading ? "Refreshing…" : "Refresh live"}
            </button>
          </div>
        )}
      </div>

      <SectionTabKeys hrefs={tabs.map((t) => t.href)} />
      <nav
        aria-label="Money pages"
        className="mt-3 flex gap-1.5 overflow-x-auto pb-1 sm:gap-2"
      >
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            aria-current={t.key === active ? "page" : undefined}
            className={`whitespace-nowrap border px-2.5 py-1.5 font-mono text-[0.66rem] uppercase tracking-normal transition-colors sm:px-3 sm:text-[0.7rem] sm:tracking-kicker ${
              t.key === active
                ? "border-cat-money/80 bg-cat-money/10 text-cat-money"
                : "border-rule/60 text-cream-dim hover:border-cat-money/40 hover:text-cream"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {model && (refreshOld || laggingOthers.length > 0 || pending.length > 0 || openFails > 0) && (
        <div className="mt-3 space-y-1 border-l-2 border-[var(--money-warn)] pl-3 text-xs leading-relaxed text-cream-dim">
          {refreshOld && (
            <p>
              The Mac&apos;s morning refresh hasn&apos;t updated this forecast in{" "}
              {Math.floor(genHours!)} hours. Run <code className="font-mono">make daily-check</code>{" "}
              on the Mac to see why.
            </p>
          )}
          {laggingOthers.length > 0 && (
            <p>
              Not synced by Monarch in {staleDays}+ days:{" "}
              {laggingOthers
                .map((a) => `${a.name} (${Math.floor(syncAgeDays(a.synced, nowMs!) ?? 0)} days)`)
                .join(", ")}
              .
            </p>
          )}
          {waiting.length > 0 && (
            <p>
              Counted as arriving, though Monarch hasn&apos;t shown{" "}
              {waiting.length > 1 ? "them" : "it"} yet:{" "}
              {waiting
                .map((p) => (p.kind === "pay" ? "paycheck " : "house payment ") + dayShort(p.due))
                .join(", ")}
              .
            </p>
          )}
          {flagged.map((p) => (
            <p key={`${p.kind}-${p.due}`} className="font-medium text-[var(--money-warn)]">
              The {p.kind === "pay" ? "paycheck " : "house payment "}
              {dayShort(p.due)} isn&apos;t in Monarch&apos;s data after {p.late} days; the forecast
              still counts it.
            </p>
          ))}
          {openFails > 0 && active !== "how" && (
            <p>
              Data check has {openFails} open issue{openFails === 1 ? "" : "s"}.{" "}
              <Link href="/money/how" className="underline hover:text-cream">
                See details
              </Link>
              .
            </p>
          )}
        </div>
      )}
    </header>
  );
}
