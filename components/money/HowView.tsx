"use client";

import { useSearchParams } from "next/navigation";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import {
  cap1,
  clockTime,
  dayShort,
  kfmt,
  monthLong,
  num,
  ym,
} from "@/lib/money/view.ts";

export default function HowView() {
  const searchParams = useSearchParams();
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

  const oauthResult = searchParams.get("monarch");
  const oauthReason = searchParams.get("reason");

  const I = model?.inputs ?? {};
  const C = model?.check;
  const rules = model?.rules;

  const rows: Array<[string, string]> = [];
  if (model && series) {
    if (I.pay_from && rules && I.growth != null && I.bonus != null) {
      rows.push([
        "Pay",
        `A paycheck of ${num(rules.check)} every other Thursday (${I.pay_from}, divided by 26), rising ${Math.round(I.growth * 100)}% each April. Bonus ${num(I.bonus)} after tax each March, growing with pay.`,
      ]);
    }
    if (I.everyday != null && I.trip != null && I.christmas != null && I.inflation != null && I.house != null) {
      rows.push([
        "Spending",
        `Everyday spending ${num(I.everyday)} a month, a summer trip of ${num(I.trip)} each July and Christmas at ${num(I.christmas)} each December. All rises smoothly at ${Math.round(I.inflation * 100)}%/yr except the house payment (${num(I.house)} every two weeks). Work trips are reimbursed.`,
      ]);
    }
    if (I.bills != null) {
      rows.push([
        "Each day",
        `${I.bills} bills found in the transactions leave on their own day; each card's share of everyday spending, bills and minimum leave on its autopay day; the rest leaves checking a little each day. No card ever gets more than Fidelity has.`,
      ]);
    }
    if (I.net_fraction != null && model.price) {
      rows.push([
        "Stock",
        `Every vest on the grant documents plus a new grant each year, sold at vest; ${Math.round(I.net_fraction * 1000) / 10}% of gross reaches checking. NTRA held at ${model.price.price.toFixed(2)} (${dayShort(model.price.date)}).`,
      ]);
    }
    if (rules) {
      rows.push([
        "Fidelity",
        `${num(rules.floor)} is the goal for Fidelity's lowest day each month${(rules.steps ?? []).map(([m, v]) => `, ${num(v)} from ${monthLong(m, model.horizon)}`).join("")}. Where pay alone can't hold it, every page shows Fidelity going under, or under zero; nothing is borrowed to hide it. Small savings accounts (${num(model.checking?.savings ?? 0)}) are left out.`,
      ]);
      rows.push([
        "Pay order",
        `${cap1(rules.order)}.${
          model.spend?.plan.apple_first
            ? ` Apple first so the card you both spend on sits at zero after the March vests.`
            : ""
        } Each March pays big, so what matters is which rates wait a year.`,
      ]);
    }
    if (model.spend) {
      const sp = model.spend;
      rows.push([
        "Where to spend",
        `${sp.plan.started ? "Since" : "From"} ${monthLong(sp.plan.from, model.horizon)}, everyday spending goes on the ${sp.plan.to} (yours and Kim's), including store spending moved off debit (${Math.round(sp.card_able.share * 100)}% of day-to-day checking spend)${sp.plan.moved.length ? ` and ${sp.plan.moved.join(", ")}` : ""}; Costco on ${sp.plan.own.map((o) => o[0]).join(" and ")}.`,
      ]);
      if (sp.limit) {
        rows.push([
          "Card limits",
          `The Apple Card's limit is ${num(sp.limit)}, with unbilled installments held against it. Other cards' limits aren't known and are assumed to fit their own monthly charges.`,
        ]);
      }
      if (model.hold && model.hold.over > 0.5) {
        rows.push([
          "Apple on its minimum",
          `Until the ${monthLong(model.hold.until, model.horizon)} vests the ${model.hold.card} gets only its minimum. Charges past its limit go on the ${model.hold.to} (${model.hold.why}).`,
        ]);
      }
      rows.push([
        "Daily Cash",
        `${(sp.daily_cash * 100).toFixed(2)}% of Apple purchases (measured in Apple Savings); store spending put on a card is taken at ${Math.round(sp.store_rate * 100)}%. Left out of the forecast itself.`,
      ]);
    }
    if (model.service) {
      rows.push([
        "Monthly payments",
        `Required debt payments are each card's minimum (${Math.round(model.service.rule.pct * 1000) / 10}% of balance plus interest, at least ${num(model.service.rule.floor)}, or its agreement formula) plus each loan's fixed payment.`,
      ]);
    }
    rows.push([
      "Card interest",
      "A card carrying a balance has no grace period, so new purchases accrue interest from posting (half a month on average). Ending a month at zero restores the grace period.",
    ]);
    if (I.kim) {
      rows.push([
        "Kim's pay",
        `Estimate from published Utah figures: ${I.kim.steps
          .map(
            (s) =>
              `from ${monthLong(s.from.slice(0, 7), model.horizon)}, ${s.role}, ${num(s.gross)}/yr (${num(s.monthly)}/mo take-home)`,
          )
          .join("; ")}, rising with inflation. Take-home is ${Math.round(I.kim.net_share * 100)}% of gross.`,
      ]);
    }
    if (I.kim_loans) {
      rows.push([
        "Kim's student loans",
        `Estimate until statement: federal loans at ${I.kim_loans.rate}% fixed, ${num(I.kim_loans.now)} so far and ${num(I.kim_loans.total)} total. In-school deferment until ${monthLong(I.kim_loans.repay_from.slice(0, 7), model.horizon)}, then ${num(I.kim_loans.payment)}/mo.`,
      ]);
    }
    rows.push([
      "Left out",
      `${I.kim ? "" : "Kim's pay after graduation, "}other income such as checks and Venmo, and interest on cash.`,
    ]);
    rows.push([
      "Rates",
      `Rates marked estimated or assumed are not from statements yet (${model.notes?.length ?? 0} of ${model.debts.length}).`,
    ]);
    rows.push([
      "Data",
      `Balances from Monarch as of ${series.asOfText}${model.full_pull ? `; card history from ${dayShort(model.full_pull)}` : ""}. Raw snapshots stay on the Mac; only derived figures and SHA-256 id_hash values are pushed here.${pushedAt ? ` Last push: ${clockTime(new Date(pushedAt))}.` : ""}`,
    ]);
    rows.push([
      "Tax",
      "Not tax advice: the April tax true-up is a flat estimate, not from brackets.",
    ]);
    void kfmt;
    void ym;
  }

  return (
    <>
      <MoneyNav active="how" />

      <h2 className="font-display text-2xl font-bold text-cream sm:text-3xl">
        How this forecast is built
      </h2>
      <p className="mt-1.5 max-w-2xl text-sm text-cream-dim">
        Every figure comes from a Monarch snapshot on the Mac, the grant documents and the
        assumptions below. Nothing here is written back anywhere.
      </p>

      {/* Live Monarch OAuth status card */}
      <section className="mt-5 border border-rule border-t-2 border-t-cat-money bg-ink-raised/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-cream">Live Monarch connection</h3>
            <p className="mt-0.5 text-xs text-cream-dim">
              {monarchStatus.connected ? (
                <>
                  Connected read-only (<code className="font-mono">{monarchStatus.scope ?? "mcp:read"}</code>)
                  {liveOverlay?.readAt && !liveOverlay.error
                    ? ` · last read ${clockTime(new Date(liveOverlay.readAt))}`
                    : ""}
                  . Only <code className="font-mono">GetAccounts</code> and{" "}
                  <code className="font-mono">GetConnectionHealth</code> are allowed.
                </>
              ) : (
                "Not connected yet. Connect read-only to overlay live card/loan balances and sync timestamps onto the morning forecast."
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {monarchStatus.connected ? (
              <>
                <button
                  type="button"
                  disabled={liveLoading}
                  onClick={() => void refreshLive()}
                  className="border border-rule-strong px-3 py-1.5 text-xs text-cream hover:border-cat-money/60 disabled:opacity-50"
                >
                  {liveLoading ? "Refreshing…" : "Refresh now"}
                </button>
                <button
                  type="button"
                  onClick={() => void disconnectMonarch()}
                  className="border border-rule px-3 py-1.5 text-xs text-[var(--money-debt)] hover:border-[var(--money-debt)]"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <p className="border border-rule bg-ink/40 px-3 py-1.5 font-mono text-[11px] text-cream-dim">
                Run <code className="text-cream">make monarch-hub-auth</code> in{" "}
                <code className="text-cream">~/Code/money</code> on your Mac to connect read-only
                (Monarch only allows localhost OAuth callbacks).
              </p>
            )}
          </div>
        </div>
        {monarchStatus.connected && liveOverlay?.needsReconnect && (
          <p className="mt-2 text-xs text-cream-dim">
            To reconnect, run <code className="font-mono text-cream">make monarch-hub-auth</code>{" "}
            in <code className="font-mono text-cream">~/Code/money</code> on your Mac.
          </p>
        )}
        {oauthResult === "connected" && (
          <p className="mt-2 text-xs font-medium text-[var(--money-cash)]">
            Monarch connected read-only.
          </p>
        )}
        {oauthResult === "error" && (
          <p className="mt-2 text-xs font-medium text-[var(--money-debt)]">
            Monarch connection failed{oauthReason ? `: ${oauthReason}` : "."}
          </p>
        )}
        {liveOverlay?.error && (
          <p className="mt-2 text-xs text-[var(--money-warn)]">{liveOverlay.error}</p>
        )}
      </section>

      {/* Data check summary */}
      {C && (
        <section className="mt-5 border-t-2 border-cream pt-3">
          {C.fail > 0 ? (
            <>
              <p className="text-sm font-semibold text-cream">
                The data check: {C.ok} pass, {C.warn} notes on estimated rates, {C.fail} open.
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-cream-dim">
                {C.fails.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm font-semibold text-cream">
              The data check passes{" "}
              <span className="font-normal text-cream-dim">
                ({C.ok} checks; {C.warn} notes on estimated rates).
              </span>
            </p>
          )}
        </section>
      )}

      {/* Assumptions dl */}
      {rows.length > 0 && (
        <dl className="mt-5 grid gap-x-8 sm:grid-cols-[10rem_minmax(0,1fr)]">
          {rows.map(([k, text]) => (
            <div
              key={k}
              className="contents"
            >
              <dt className="border-t border-rule pt-3 font-semibold text-cream sm:py-3">
                {k}
              </dt>
              <dd className="pb-3 pt-0.5 text-sm text-cream-dim sm:border-t sm:border-rule sm:py-3">
                {text}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
