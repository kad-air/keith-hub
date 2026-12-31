"use client";

import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { Kicker, SectionBand } from "./ui";
import {
  cap1,
  clockTime,
  dayShort,
  monthLong,
  monthShort,
  num,
} from "@/lib/money/view.ts";

export default function StatusView() {
  const {
    model,
    series,
    pushedAt,
    monarchStatus,
    liveOverlay,
    liveLoading,
    refreshLive,
    disconnectMonarch,
  } = useMoney();

  const I = model?.inputs ?? {};
  const C = model?.check;
  const rules = model?.rules;

  const specs: Array<[string, string]> = [];
  if (model && series) {
    if (I.pay_from && rules && I.growth != null) {
      specs.push([
        "Pay",
        `${num(rules.check)} biweekly (${I.pay_from}) · +${Math.round(I.growth * 100)}%/yr each April`,
      ]);
    }
    if (I.bonus != null) {
      specs.push(["Bonus", `${num(I.bonus)} net each March · grows with pay`]);
    }
    if (I.everyday != null && I.trip != null && I.christmas != null && I.inflation != null && I.house != null) {
      specs.push([
        "Spending",
        `${num(I.everyday)}/mo everyday + ${num(I.trip)} trip (Jul) + ${num(I.christmas)} Christmas (Dec) · +${Math.round(I.inflation * 100)}%/yr smooth; house ${num(I.house)} biweekly`,
      ]);
    }
    if (I.net_fraction != null && model.price) {
      specs.push([
        "Stock",
        `${Math.round(I.net_fraction * 1000) / 10}% net to checking · NTRA flat at $${model.price.price.toFixed(2)} (${dayShort(model.price.date)})`,
      ]);
    }
    if (rules) {
      specs.push([
        "Cushion",
        `${num(rules.floor)} min${(rules.steps ?? []).map(([m, v]) => ` → ${num(v)} from ${monthShort(m, model.horizon)}`).join("")} (excl. ${num(model.checking?.savings ?? 0)} savings)`,
      ]);
      specs.push(["Pay order", cap1(rules.order)]);
    }
    if (model.spend) {
      const sp = model.spend;
      specs.push([
        "Card plan",
        `${sp.plan.to} everyday (+${num(sp.plan.store)}/mo off debit) · ${sp.plan.own.map((o) => o[0]).join(", ") || "—"} at Costco`,
      ]);
      if (sp.limit) {
        specs.push(["Card limit", `Apple ${num(sp.limit)} (incl. installments)`]);
      }
      specs.push([
        "Daily Cash",
        `${(sp.daily_cash * 100).toFixed(2)}% Apple · ${Math.round(sp.store_rate * 100)}% store (not modelled)`,
      ]);
    }
    if (model.hold && model.hold.over > 0.5) {
      specs.push([
        "Winter hold",
        `${model.hold.card} min-only thru ${monthShort(model.hold.until, model.horizon)} · overflow → ${model.hold.to}`,
      ]);
    }
    if (model.service) {
      specs.push([
        "Minimums",
        `${Math.round(model.service.rule.pct * 1000) / 10}% + interest (min ${num(model.service.rule.floor)}) + fixed loans`,
      ]);
    }
    specs.push([
      "Card interest",
      "No grace period while carrying; restored after a $0 month-end",
    ]);
    if (I.kim) {
      specs.push([
        "Kim's pay",
        I.kim.steps
          .map((s) => `${monthShort(s.from.slice(0, 7), model.horizon)}: ${num(s.gross)}/yr (${num(s.monthly)}/mo net)`)
          .join(" · "),
      ]);
    }
    if (I.kim_loans) {
      specs.push([
        "Student loans",
        `${I.kim_loans.rate}% fixed · ${num(I.kim_loans.now)} now / ${num(I.kim_loans.total)} total · ${num(I.kim_loans.payment)}/mo from ${monthLong(I.kim_loans.repay_from.slice(0, 7), model.horizon)}`,
      ]);
    }
    specs.push(["Tax", "April true-up is a flat estimate (not tax advice)"]);
    specs.push([
      "Data",
      `Monarch as of ${series.asOfText}${pushedAt ? ` · pushed ${clockTime(new Date(pushedAt))}` : ""} · SHA-256 id_hash only`,
    ]);
  }

  return (
    <>
      <MoneyNav active="status" />

      <h2 className="font-display text-2xl font-bold text-cream sm:text-3xl">Status</h2>

      {/* Live Monarch connection */}
      <section className="mt-4 border border-rule border-t-2 border-t-cat-money bg-ink-raised/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Kicker>Live Monarch</Kicker>
            <p className="mt-1 text-sm text-cream">
              {monarchStatus.connected ? (
                <>
                  Connected (<code className="font-mono text-xs">{monarchStatus.scope ?? "mcp:read"}</code>)
                  {liveOverlay?.readAt && !liveOverlay.error
                    ? ` · read ${clockTime(new Date(liveOverlay.readAt))}`
                    : ""}
                </>
              ) : (
                "Not connected"
              )}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-cream-dimmer">
              Read-only · GetAccounts &amp; GetConnectionHealth only
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {monarchStatus.connected ? (
              <>
                <button
                  type="button"
                  disabled={liveLoading}
                  onClick={() => void refreshLive()}
                  className="border border-rule-strong px-3 py-1.5 font-mono text-[11px] uppercase tracking-kicker text-cream hover:border-cat-money/60 disabled:opacity-50"
                >
                  {liveLoading ? "…" : "Refresh now"}
                </button>
                <button
                  type="button"
                  onClick={() => void disconnectMonarch()}
                  className="border border-rule px-3 py-1.5 font-mono text-[11px] uppercase tracking-kicker text-[var(--money-debt)] hover:border-[var(--money-debt)]"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <p className="border border-rule bg-ink/40 px-3 py-1.5 font-mono text-[11px] text-cream-dim">
                Run <code className="text-cream">make monarch-hub-auth</code> in{" "}
                <code className="text-cream">~/Code/money</code>
              </p>
            )}
          </div>
        </div>
        {monarchStatus.connected && liveOverlay?.needsReconnect && (
          <p className="mt-2 font-mono text-[11px] text-[var(--money-warn)]">
            Token expired — re-run <code>make monarch-hub-auth</code> in <code>~/Code/money</code>
          </p>
        )}
        {liveOverlay?.error && (
          <p className="mt-2 text-xs text-[var(--money-warn)]">{liveOverlay.error}</p>
        )}
      </section>

      {/* Data check summary */}
      {C && (
        <section className="mt-5 border border-rule bg-ink-raised/30 p-4">
          <Kicker>Data check</Kicker>
          <p className="mt-1 text-sm font-semibold text-cream">
            {C.ok} pass · {C.warn} rate notes ·{" "}
            <span className={C.fail > 0 ? "text-[var(--money-warn)]" : "text-[var(--money-cash)]"}>
              {C.fail} open
            </span>
          </p>
          {C.fail > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-cream-dim">
              {C.fails.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Model specs */}
      {specs.length > 0 && (
        <SectionBand className="mt-6">
          <h3 className="font-display text-xl font-bold text-cream">Model specs</h3>
          <dl className="mt-3 grid gap-x-8 sm:grid-cols-[9rem_minmax(0,1fr)]">
            {specs.map(([k, text]) => (
              <div key={k} className="contents">
                <dt className="border-t border-rule pt-2.5 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer sm:py-2.5">
                  {k}
                </dt>
                <dd className="pb-2.5 pt-0.5 text-sm text-cream-dim sm:border-t sm:border-rule sm:py-2.5">
                  {text}
                </dd>
              </div>
            ))}
          </dl>
        </SectionBand>
      )}
    </>
  );
}
