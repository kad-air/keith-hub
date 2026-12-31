"use client";

import { useCallback, useEffect, useState } from "react";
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
  signed,
} from "@/lib/money/view.ts";
import type {
  MoneyAlertConfig,
  MoneyAlertRuleKey,
  MoneyAlertsPayload,
} from "@/lib/money/types.ts";

const RULE_LABELS: Array<{ key: MoneyAlertRuleKey; label: string; hint: string }> = [
  { key: "cashDip", label: "Fidelity dip", hint: "Projected or live low below threshold (next 14d)" },
  { key: "vestAction", label: "Vest Day 3 & 4", hint: "Cash landing & debt pay day" },
  { key: "promoExpiry", label: "0% promo expiry", hint: "90, 30, and 7 days before rate jumps" },
  { key: "appleStale", label: "Stale sync (>3d)", hint: "When Monarch stops syncing an account" },
  { key: "dataHealth", label: "Data check & refresh", hint: "Open check failures, recovery, or >28h stale push" },
];

const QUIET_HOURS = [6, 7, 8, 9, 10, 11];

function fmtHour(h: number): string {
  const hr = h % 12 || 12;
  return `${hr} ${h < 12 ? "AM" : "PM"} MT`;
}

function fmtShortIso(iso: string | null | undefined): string {
  if (!iso) return "—";
  return dayShort(iso.slice(0, 10));
}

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

  const [alerts, setAlerts] = useState<MoneyAlertsPayload | null>(null);
  const [thresholdInput, setThresholdInput] = useState("8000");
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [testingPush, setTestingPush] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/money/alerts", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as MoneyAlertsPayload;
        if (!active) return;
        setAlerts(data);
        setThresholdInput(String(data.config.cashDipThreshold));
      } catch {
        // Leave alerts section hidden/unavailable if offline.
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const patchAlerts = useCallback(async (patch: Partial<MoneyAlertConfig>) => {
    setSavingAlerts(true);
    setSavedNotice(null);
    try {
      const res = await fetch("/api/money/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        setSavedNotice("Save failed");
        return;
      }
      const data = (await res.json()) as MoneyAlertsPayload;
      setAlerts(data);
      setThresholdInput(String(data.config.cashDipThreshold));
      setSavedNotice("Saved");
      setTimeout(() => setSavedNotice((cur) => (cur === "Saved" ? null : cur)), 2000);
    } catch {
      setSavedNotice("Save failed");
    } finally {
      setSavingAlerts(false);
    }
  }, []);

  const sendTestPush = useCallback(async () => {
    setTestingPush(true);
    setTestNotice(null);
    try {
      const res = await fetch("/api/money/alerts/test", { method: "POST" });
      if (!res.ok) {
        setTestNotice("Test failed");
        return;
      }
      const data = (await res.json()) as { sent: boolean; subscribed: boolean };
      if (!data.subscribed) {
        setTestNotice("Enable notifications in the Hub menu first");
      } else if (data.sent) {
        setTestNotice("Sent");
        const refreshed = await fetch("/api/money/alerts", { cache: "no-store" });
        if (refreshed.ok) {
          setAlerts((await refreshed.json()) as MoneyAlertsPayload);
        }
      } else {
        setTestNotice("Push failed");
      }
    } catch {
      setTestNotice("Test failed");
    } finally {
      setTestingPush(false);
    }
  }, []);

  const I = model?.inputs ?? {};
  const C = model?.check;
  const rules = model?.rules;
  const acc = model?.accuracy ?? null;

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
    if (model.college) {
      const col = model.college;
      specs.push([
        "College",
        `${col.kids.length} kids (${col.kids[0]?.start_year ?? ""}–${col.end_year}) · ${num(col.annual_cost)}/yr (${Math.round(col.tuition_inflation * 100)}% infl.) · my529 ${num(col.my529_cap)}/kid/yr (${Math.round(col.return_rate * 100)}% return, ${(col.utah_credit_rate * 100).toFixed(2)}% UT credit) after debt-free`,
      ]);
    }
    specs.push(["Tax", "April true-up is a flat estimate (not tax advice)"]);
    specs.push([
      "Data",
      `Monarch as of ${series.asOfText}${pushedAt ? ` · pushed ${clockTime(new Date(pushedAt))}` : ""} · SHA-256 id_hash only`,
    ]);
  }

  const shiftText =
    acc?.free_shift_months == null
      ? "—"
      : acc.free_shift_months === 0
        ? "unchanged"
        : `${acc.free_shift_months > 0 ? "+" : ""}${acc.free_shift_months} mo (${monthShort(acc.free_first ?? "", model?.horizon ?? "2034-12")} → ${monthShort(acc.free_now ?? "", model?.horizon ?? "2034-12")})`;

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

      {/* Smart Web Push alerts */}
      <section className="mt-5 border border-rule bg-ink-raised/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Kicker>Smart alerts</Kicker>
            <p className="mt-0.5 font-mono text-[11px] text-cream-dimmer">
              {alerts
                ? alerts.subscribed
                  ? "Exception-only push · device subscribed"
                  : "No push device subscribed (enable in Hub menu)"
                : "Loading alert settings…"}
            </p>
          </div>
          {alerts && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingAlerts}
                onClick={() => void patchAlerts({ enabled: !alerts.config.enabled })}
                className={`border px-3 py-1.5 font-mono text-[11px] uppercase tracking-kicker disabled:opacity-50 ${
                  alerts.config.enabled
                    ? "border-[var(--money-cash)] text-[var(--money-cash)]"
                    : "border-rule text-cream-dim"
                }`}
              >
                {alerts.config.enabled ? "On" : "Off"}
              </button>
              <button
                type="button"
                disabled={testingPush}
                onClick={() => void sendTestPush()}
                className="border border-rule-strong px-3 py-1.5 font-mono text-[11px] uppercase tracking-kicker text-cream hover:border-cat-money/60 disabled:opacity-50"
              >
                {testingPush ? "…" : "Send test"}
              </button>
            </div>
          )}
        </div>

        {(savedNotice || testNotice) && (
          <p className="mt-2 font-mono text-[11px] text-cream-dim">
            {testNotice ?? savedNotice}
          </p>
        )}

        {alerts && (
          <>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {RULE_LABELS.map(({ key, label, hint }) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-start gap-2 border border-rule/70 bg-ink/30 px-2.5 py-2 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={alerts.config.rules[key]}
                    disabled={savingAlerts}
                    onChange={(e) =>
                      void patchAlerts({
                        rules: { ...alerts.config.rules, [key]: e.target.checked },
                      })
                    }
                    className="mt-0.5 accent-[var(--money-cash)]"
                  />
                  <span className="min-w-0">
                    <span className="block font-medium text-cream">{label}</span>
                    <span className="block text-[11px] text-cream-dimmer">{hint}</span>
                  </span>
                </label>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-end gap-4">
              <label className="text-xs text-cream-dim">
                <span className="block font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                  Cash dip threshold
                </span>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    step={500}
                    value={thresholdInput}
                    onChange={(e) => setThresholdInput(e.target.value)}
                    onBlur={() => {
                      const n = Number(thresholdInput);
                      if (Number.isFinite(n) && n !== alerts.config.cashDipThreshold) {
                        void patchAlerts({ cashDipThreshold: n });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const n = Number(thresholdInput);
                        if (Number.isFinite(n)) {
                          void patchAlerts({ cashDipThreshold: n });
                        }
                      }
                    }}
                    className="w-28 border border-rule bg-ink px-2 py-1 font-mono text-xs tabular-nums text-cream"
                  />
                  <span className="font-mono text-[11px] text-cream-dimmer">USD</span>
                </div>
              </label>

              <label className="text-xs text-cream-dim">
                <span className="block font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                  Earliest alert hour
                </span>
                <select
                  value={alerts.config.quietUntilHour}
                  disabled={savingAlerts}
                  onChange={(e) =>
                    void patchAlerts({ quietUntilHour: Number(e.target.value) })
                  }
                  className="mt-1 border border-rule bg-ink px-2 py-1 font-mono text-xs text-cream"
                >
                  {QUIET_HOURS.map((h) => (
                    <option key={h} value={h}>
                      {fmtHour(h)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {alerts.active.length > 0 && (
              <div className="mt-4 border-t border-rule pt-3">
                <p className="font-mono text-[10px] uppercase tracking-kicker text-cream-dimmer">
                  Active conditions ({alerts.active.length})
                </p>
                <ul className="mt-1.5 space-y-1 text-xs text-cream-dim">
                  {alerts.active.map((a) => (
                    <li key={a.key} className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-cream">{a.title}</span>
                      <span className="font-mono text-[10px] text-cream-dimmer">{a.short}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <details className="mt-3 text-xs">
              <summary className="cursor-pointer py-1 font-mono text-[11px] uppercase tracking-kicker text-cream-dim hover:text-cream">
                Recent alert log ({alerts.log.length})
              </summary>
              {alerts.log.length === 0 ? (
                <p className="mt-1 text-cream-dimmer">No alerts sent yet.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 border-t border-rule/60 pt-2">
                  {alerts.log.map((entry, idx) => (
                    <li key={`${entry.at}-${idx}`} className="text-xs text-cream-dim">
                      <span className="font-mono text-[10px] text-cream-dimmer">
                        {clockTime(new Date(entry.at))} · {entry.status}
                      </span>
                      <div className="text-cream">{entry.title}</div>
                      <div className="text-[11px] text-cream-dimmer">{entry.body}</div>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          </>
        )}
      </section>

      {/* Forecast vs. Actuals */}
      {acc && acc.days_tracked > 0 && (
        <SectionBand className="mt-6">
          <h3 className="font-display text-xl font-bold text-cream">Forecast vs. Actuals</h3>
          <p className="mt-1 font-mono text-[11px] text-cream-dimmer">
            {acc.days_tracked} days tracked since {fmtShortIso(acc.first_as_of)} · Debt-free date{" "}
            {shiftText}
          </p>

          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {acc.horizons.map((h) => (
              <div
                key={h.months}
                className="border border-rule bg-ink-raised/30 p-3"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-kicker text-cream-dim">
                    {h.label}
                  </span>
                  {h.count > 0 && (
                    <span className="font-mono text-[10px] text-cream-dimmer">
                      n={h.count}
                    </span>
                  )}
                </div>
                {h.count > 0 && h.latest ? (
                  <div className="mt-2 space-y-1 text-xs tabular-nums">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-cream-dimmer">Debt Δ</span>
                      <span
                        className={
                          h.latest.debt_diff <= 0
                            ? "font-semibold text-[var(--money-cash)]"
                            : "font-semibold text-[var(--money-warn)]"
                        }
                      >
                        {signed(h.latest.debt_diff)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-cream-dimmer">Cash Δ</span>
                      <span
                        className={
                          h.latest.cash_diff >= 0
                            ? "font-semibold text-[var(--money-cash)]"
                            : "font-semibold text-[var(--money-warn)]"
                        }
                      >
                        {signed(h.latest.cash_diff)}
                      </span>
                    </div>
                    <p className="pt-1 font-mono text-[10px] text-cream-dimmer">
                      {h.latest.month} · med |err| {num(h.median_debt_err ?? 0)} / {num(h.median_cash_err ?? 0)}
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 font-mono text-[11px] text-cream-dimmer">
                    Awaiting {fmtShortIso(h.unlocks)}
                  </p>
                )}
              </div>
            ))}
          </div>

          {acc.months.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[460px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-cream text-cream-dimmer">
                    <th className="py-1.5 pr-3 text-left font-medium">Month</th>
                    <th className="px-2 py-1.5 text-left font-medium">Forecast from</th>
                    <th className="px-2 py-1.5 text-right font-medium">Debt (Δ)</th>
                    <th className="px-2 py-1.5 text-right font-medium">Cash (Δ)</th>
                    <th className="py-1.5 pl-2 text-right font-medium">Net Δ</th>
                  </tr>
                </thead>
                <tbody>
                  {acc.months.map((m) => (
                    <tr key={m.month} className="border-b border-rule tabular-nums text-cream-dim">
                      <td className="py-1.5 pr-3 text-left font-medium text-cream">
                        {monthShort(m.month, model?.horizon ?? "2034-12")}
                      </td>
                      <td className="px-2 py-1.5 text-left font-mono text-[11px] text-cream-dimmer">
                        {fmtShortIso(m.forecast_as_of)} ({m.lead_days}d)
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        {num(m.actual_debt)}{" "}
                        <span
                          className={
                            m.debt_diff <= 0
                              ? "text-[var(--money-cash)]"
                              : "text-[var(--money-warn)]"
                          }
                        >
                          ({signed(m.debt_diff)})
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        {num(m.actual_cash)}{" "}
                        <span
                          className={
                            m.cash_diff >= 0
                              ? "text-[var(--money-cash)]"
                              : "text-[var(--money-warn)]"
                          }
                        >
                          ({signed(m.cash_diff)})
                        </span>
                      </td>
                      <td
                        className={`py-1.5 pl-2 text-right font-medium ${
                          m.net_diff >= 0
                            ? "text-[var(--money-cash)]"
                            : "text-[var(--money-warn)]"
                        }`}
                      >
                        {signed(m.net_diff)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionBand>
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
