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

export const PRIMARY_MONEY_TABS: MoneyTab[] = [
  { key: "overview", label: "Overview", href: "/money" },
  { key: "calendar", label: "Calendar", href: "/money/calendar" },
  { key: "days", label: "Days", href: "/money/days" },
  { key: "plan", label: "Plan", href: "/money/plan" },
  { key: "scenarios", label: "Scenarios", href: "/money/scenarios" },
  { key: "college", label: "College", href: "/money/college" },
];

export default function MoneyNav({ active }: { active: string }) {
  const { model, series, liveOverlay, liveLoading, monarchStatus, nowMs, refreshLive } =
    useMoney();

  const tabs = PRIMARY_MONEY_TABS.filter((t) => {
    if (t.key === "scenarios" && model && !model.stock && !model.cushion) return false;
    if (t.key === "college" && model && !model.college && !model.inputs?.kim_loans) return false;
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

  const needsAttention = openFails > 0 || refreshOld || Boolean(liveOverlay?.needsReconnect);
  const statusDotCls = needsAttention
    ? "bg-[var(--money-warn)]"
    : monarchStatus.connected
      ? "bg-[var(--money-cash)]"
      : "bg-cream-dimmer/60";

  const hasChips =
    Boolean(model) &&
    (refreshOld ||
      laggingOthers.length > 0 ||
      waiting.length > 0 ||
      flagged.length > 0 ||
      (openFails > 0 && active !== "status"));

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
                Live {clockTime(new Date(liveOverlay.readAt))}
              </span>
            )}
            <button
              type="button"
              onClick={() => void refreshLive()}
              disabled={liveLoading}
              className="border border-rule px-2 py-0.5 text-[0.65rem] uppercase tracking-kicker text-cream-dim transition-colors hover:border-cat-money/60 hover:text-cream disabled:opacity-50"
            >
              {liveLoading ? "…" : "Refresh"}
            </button>
          </div>
        )}
      </div>

      <SectionTabKeys hrefs={[...tabs.map((t) => t.href), "/money/status"]} />
      <nav
        aria-label="Money pages"
        className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 sm:gap-2"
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
        <Link
          href="/money/status"
          aria-current={active === "status" ? "page" : undefined}
          className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-2.5 py-1.5 font-mono text-[0.66rem] uppercase tracking-normal transition-colors sm:ml-auto sm:px-3 sm:text-[0.7rem] sm:tracking-kicker ${
            active === "status"
              ? "border-cat-money/80 bg-cat-money/10 text-cat-money"
              : "border-rule/60 text-cream-dim hover:border-cat-money/40 hover:text-cream"
          }`}
        >
          <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 rounded-full ${statusDotCls}`} />
          Status{openFails > 0 ? ` · ${openFails}` : ""}
        </Link>
      </nav>

      {hasChips && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-[0.65rem]">
          {refreshOld && (
            <span className="border border-[var(--money-warn)]/50 bg-[var(--money-warn)]/10 px-2 py-0.5 text-[var(--money-warn)]">
              Refresh {Math.floor(genHours!)}h old
            </span>
          )}
          {laggingOthers.map((a) => (
            <span
              key={a.name}
              className="border border-rule bg-ink-raised/60 px-2 py-0.5 text-cream-dim"
            >
              Stale: {a.name} ({Math.floor(syncAgeDays(a.synced, nowMs!) ?? 0)}d)
            </span>
          ))}
          {waiting.map((p) => (
            <span
              key={`w-${p.kind}-${p.due}`}
              className="border border-rule bg-ink-raised/60 px-2 py-0.5 text-cream-dim"
            >
              Pending: {p.kind === "pay" ? "Paycheck" : "House"} {dayShort(p.due)}
            </span>
          ))}
          {flagged.map((p) => (
            <span
              key={`f-${p.kind}-${p.due}`}
              className="border border-[var(--money-warn)]/50 bg-[var(--money-warn)]/10 px-2 py-0.5 text-[var(--money-warn)]"
            >
              Missing {p.late}d: {p.kind === "pay" ? "Paycheck" : "House"} {dayShort(p.due)}
            </span>
          ))}
          {openFails > 0 && active !== "status" && (
            <Link
              href="/money/status"
              className="border border-[var(--money-warn)]/50 bg-[var(--money-warn)]/10 px-2 py-0.5 text-[var(--money-warn)] hover:bg-[var(--money-warn)]/20"
            >
              {openFails} check issue{openFails === 1 ? "" : "s"} →
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
