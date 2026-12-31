"use client";

import Link from "next/link";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { HealthDot, Kicker, MoneyEmptyState, SectionBand } from "./ui";
import {
  cap1,
  clockTime,
  dayShort,
  effectiveSynced,
  extraIn,
  goalLabel,
  isAccountStale,
  kfmt,
  monthHealth,
  monthShort,
  monthsUntil,
  num,
  signed,
  syncAgeDays,
} from "@/lib/money/view.ts";
import type { MoneyPayment } from "@/lib/money/types.ts";

function payParts(p: MoneyPayment, goalLbl: string) {
  return [
    ...(p.refill >= 1
      ? [{ name: `Fidelity refill (${goalLbl})`, v: p.refill, done: false, fill: true }]
      : []),
    ...p.to.map(([name, v, done]) => ({ name, v, done: Boolean(done), fill: false })),
  ];
}

export default function OverviewView() {
  const { model, series, liveOverlay, monarchStatus, nowMs, effectiveDebtTotal } = useMoney();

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
  const appleStaleDays =
    apple && nowMs != null && isAccountStale(appleSynced, staleDays, nowMs)
      ? Math.floor(syncAgeDays(appleSynced, nowMs) ?? 0)
      : null;

  const nextVest = model.events.find((e) => / vests /.test(e.what));
  const vestExtra = nextVest ? extraIn(series, (nextVest.lands || nextVest.date).slice(0, 7)) : 0;
  const liveDebt = liveOverlay?.debtTotal ?? null;

  const nextPay = model.payments?.[0] ?? null;
  const nextPayParts = nextPay ? payParts(nextPay, goalLabel(model, nextPay.month)) : [];
  const nextPaySum = nextPayParts.reduce((s, q) => s + q.v, 0);
  const mo = model.month;

  return (
    <>
      <MoneyNav active="overview" />

      {/* Live balance strip (3 tiles) */}
      <div className="grid grid-cols-2 border-y border-rule border-t-2 border-t-cream sm:grid-cols-3">
        {ck && (
          <div className="border-r border-rule py-3 pr-4">
            <Kicker>{ck.name} checking</Kicker>
            <div className="mt-1 font-display text-3xl font-bold tabular-nums text-cream sm:text-4xl">
              {num(ck.balance)}
            </div>
            <div className="mt-0.5 text-xs text-cream-dimmer">
              {Math.abs(ck.balance - ck.monarch) >= 1
                ? `Monarch ${num(ck.monarch)}`
                : liveOverlay?.checkingBalance != null &&
                    Math.abs(liveOverlay.checkingBalance - ck.monarch) >= 1 &&
                    liveOverlay.readAt
                  ? `Monarch ${num(liveOverlay.checkingBalance)} · ${clockTime(new Date(liveOverlay.readAt))}`
                  : ck.read
                    ? `Reading · ${dayShort(model.as_of)}`
                    : `As of ${dayShort(model.as_of)}`}
              {ck.out > 0.5 ? ` · ${num(ck.out)} pending` : ""}
            </div>
          </div>
        )}
        {apple && (
          <div className="py-3 pl-4 sm:border-r sm:border-rule sm:pr-4">
            <Kicker>
              {apple.name}
              {appleLive != null && (
                <span className="ml-1.5 text-[var(--money-cash)]">· live</span>
              )}
            </Kicker>
            <div className="mt-1 font-display text-3xl font-bold tabular-nums text-cream sm:text-4xl">
              {num(appleLive ?? apple.balance)}
            </div>
            <div
              className={`mt-0.5 text-xs ${
                appleStaleDays != null ? "font-medium text-[var(--money-warn)]" : "text-cream-dimmer"
              }`}
            >
              {appleStaleDays != null
                ? `Synced ${appleStaleDays}d ago${apple.sync_note ? ` · ${apple.sync_note}` : ""}`
                : appleLive != null && liveOverlay?.readAt
                  ? `Live · ${clockTime(new Date(liveOverlay.readAt))}`
                  : model.spend?.limit
                    ? `Limit ${kfmt(model.spend.limit)}`
                    : `As of ${dayShort(model.as_of)}`}
            </div>
          </div>
        )}
        {h && (
          <div className="col-span-2 border-t border-rule py-3 sm:col-span-1 sm:border-t-0 sm:pl-4">
            <Kicker>
              {h.month} low vs {curGoal}
            </Kicker>
            <div className="mt-1 font-display text-2xl font-bold text-cream sm:text-3xl">
              <HealthDot state={h.state} />
              {h.value}
            </div>
            <div className="mt-0.5 text-xs text-cream-dimmer">{h.sub}</div>
          </div>
        )}
      </div>

      {/* Snapshot KPI strip (3 tiles — near-term only, no 2034 longview) */}
      <div className="grid grid-cols-2 border-b border-rule sm:grid-cols-3">
        <div className="border-r border-rule py-3 pr-4">
          <Kicker>Debt in scope</Kicker>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-cream sm:text-3xl">
            {num(effectiveDebtTotal)}
          </div>
          <div className="mt-0.5 text-xs text-cream-dimmer">
            {liveDebt == null
              ? `${kfmt(model.today.cards)} cards · ${kfmt(model.today.fixed)} loans`
              : `Live · ${signed(liveDebt - model.today.debt)} since ${dayShort(model.as_of)}`}
          </div>
        </div>
        <div className="py-3 pl-4 sm:border-r sm:border-rule sm:pr-4">
          <Kicker>Debt-free</Kicker>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-cream sm:text-3xl">
            {model.free ? monthShort(model.free, model.horizon) : "—"}
          </div>
          <div className="mt-0.5 text-xs text-cream-dimmer">
            {model.free
              ? `${monthsUntil(series.asOf, model.free)} mo · ${model.after || "stays clear"}`
              : "Beyond horizon"}
          </div>
        </div>
        <div className="col-span-2 border-t border-rule py-3 sm:col-span-1 sm:border-t-0 sm:pl-4">
          <Kicker>Next vest</Kicker>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-cream sm:text-3xl">
            {nextVest ? dayShort(nextVest.date) : "—"}
          </div>
          <div className="mt-0.5 text-xs text-cream-dimmer">
            {nextVest && nextVest.amount != null
              ? `~${num(nextVest.amount)} net` +
                (vestExtra > 0.5 ? ` · ${num(vestExtra)} to debt` : " · kept in Fidelity")
              : "—"}
          </div>
        </div>
      </div>

      {/* Compact 1-line live status */}
      <div className="mt-2 font-mono text-[11px] text-cream-dimmer">
        {!monarchStatus.connected ? (
          <span>
            Morning snapshot ·{" "}
            <Link href="/money/status" className="underline hover:text-cream">
              Connect live Monarch →
            </Link>
          </span>
        ) : liveOverlay?.needsReconnect ? (
          <span className="text-[var(--money-warn)]">
            Monarch token expired ·{" "}
            <Link href="/money/status" className="underline">
              Reconnect →
            </Link>
          </span>
        ) : liveOverlay?.error ? (
          <span>Live unavailable · showing {dayShort(model.as_of)} snapshot</span>
        ) : liveOverlay?.debtTotal != null && liveOverlay.readAt ? (
          <span>
            Live Monarch · {clockTime(new Date(liveOverlay.readAt))}
            {liveOverlay.missingDebts ? ` · ${liveOverlay.missingDebts} on snapshot` : ""}
          </span>
        ) : null}
      </div>

      {/* Next vest split */}
      {nextPay && (
        <SectionBand className="mt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-cream">
              Next vest · {monthShort(nextPay.month, model.horizon)}
            </h2>
            <Link
              href="/money/plan"
              className="font-mono text-[11px] uppercase tracking-kicker text-cream-dim hover:text-cat-money"
            >
              Full plan →
            </Link>
          </div>
          <p className="mt-1 font-mono text-[11px] text-cream-dimmer">
            {num(nextPaySum)} total ·{" "}
            {nextPay.days.length > 1
              ? nextPay.days.map(([d, a]) => `${dayShort(d)} ${num(a)}`).join(", ")
              : nextPay.day
                ? dayShort(nextPay.day)
                : monthShort(nextPay.month, model.horizon)}
            {nextPay.kept > 0.5 ? ` · ${num(nextPay.kept)} kept for bills` : " · all to debt"}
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
                    <span className="ml-1.5 font-mono text-[10px] uppercase tracking-kicker text-[var(--money-cash)]">
                      paid off
                    </span>
                  )}
                </span>
                <span className="tabular-nums text-cream-dim">{num(part.v)}</span>
              </li>
            ))}
          </ol>
        </SectionBand>
      )}

      {/* Bottom 2-column: This month spending + Next up */}
      <SectionBand className="mt-6 grid gap-8 md:grid-cols-2">
        {mo && (
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-cream">
                {mo.label.split(" ")[0]} spending
              </h2>
              <span className="font-mono text-[11px] text-cream-dimmer">
                Day {mo.day}/{mo.days}
              </span>
            </div>
            <div className="mt-2.5 flex justify-between text-xs tabular-nums text-cream-dim">
              <span>
                <b className="text-cream">{num(mo.everyday)}</b> spent
              </span>
              <span>
                target <b className="text-cream">{num(mo.target)}</b>
              </span>
            </div>
            <div className="relative my-2 h-5 rounded bg-cream/10">
              <div
                className="absolute inset-y-0 left-0 rounded bg-[var(--money-cash)]"
                style={{ width: `${Math.min(100, (mo.everyday / Math.max(1, mo.target)) * 100)}%` }}
              />
              <div
                className="absolute -inset-y-1 w-0.5 bg-cream"
                style={{ left: `${(mo.day / Math.max(1, mo.days)) * 100}%` }}
                title={`Day ${mo.day} of ${mo.days}`}
              />
            </div>
            <ul className="mt-3 text-sm tabular-nums">
              <li className="flex justify-between gap-4 border-t border-rule py-1.5">
                <span className="text-cream-dim">Non-routine</span>
                <span className="text-cream">
                  {num(mo.nonroutine)}
                  {mo.lump ? ` / ${num(mo.lump)}` : ""}
                </span>
              </li>
              {(mo.work > 0 || mo.reimbursed > 0) && (
                <li className="flex justify-between gap-4 border-t border-rule py-1.5">
                  <span className="text-cream-dim">Work / reimbursed</span>
                  <span className="text-cream">
                    {num(mo.work)} / {num(mo.reimbursed)}
                  </span>
                </li>
              )}
              <li className="flex justify-between gap-4 border-t border-rule py-1.5">
                <span className="text-cream-dim">Month target</span>
                <span className="text-cream">{num(mo.target + mo.lump)}</span>
              </li>
            </ul>
          </div>
        )}

        <div>
          <h2 className="font-display text-xl font-bold text-cream">Next up</h2>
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
          <div className="mt-2.5 flex flex-wrap gap-4 font-mono text-[11px] uppercase tracking-kicker text-cream-dim">
            <Link href="/money/calendar" className="hover:text-cat-money">
              Calendar →
            </Link>
            <Link href="/money/plan#timeline" className="hover:text-cat-money">
              All 12 months →
            </Link>
          </div>
        </div>
      </SectionBand>
    </>
  );
}
