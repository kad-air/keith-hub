"use client";

import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import { HealthDot, MoneyEmptyState, SectionBand } from "./ui";
import {
  atEnd,
  cap1,
  dayShort,
  goalLabel,
  monthHealth,
  monthShort,
  num,
  ord,
  ym,
} from "@/lib/money/view.ts";

export default function AheadView() {
  const { model, series } = useMoney();

  if (!model || !series) {
    return (
      <>
        <MoneyNav active="ahead" />
        <MoneyEmptyState />
      </>
    );
  }

  const lastYear = model.years[model.years.length - 1];
  const kimCol = model.years.some((r) => r.kim > 0.5);

  return (
    <>
      <MoneyNav active="ahead" />

      <h2 className="font-display text-2xl font-bold text-cream sm:text-3xl">
        {lastYear
          ? `The years ahead: ${num(lastYear.cash)} in cash by the end of ${lastYear.label}`
          : "The years ahead"}
      </h2>

      <div className="mt-5">
        <h3 className="font-display text-xl font-bold text-cream">The next twelve months</h3>
        <p className="text-xs text-cream-dim">
          Vests, the bonus, raises, the trip and Christmas, and each debt as it clears
        </p>
        <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
          {model.events.map((e, i) => (
            <li
              key={i}
              className="grid grid-cols-[5.2rem_1fr_auto] items-baseline gap-3 border-t border-rule py-2 text-sm"
            >
              <span className="whitespace-nowrap font-semibold text-cream">
                {e.month_only ? monthShort(e.date.slice(0, 7), model.horizon) : dayShort(e.date)}
              </span>
              <span className="text-cream-dim">{cap1(e.what)}</span>
              <span className="whitespace-nowrap tabular-nums text-cream-dimmer">
                {e.amount == null
                  ? ""
                  : e.amount < 0
                    ? `−${num(-e.amount)}`
                    : `+${num(e.amount)}`}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <SectionBand className="mt-8">
        <h3 className="font-display text-xl font-bold text-cream">Year by year</h3>
        <p className="text-xs text-cream-dim">
          Dollars of the day. Stock is vest cash after withholding. Spending includes the house
          payment; loan payments are not in it. Fidelity and debt are where each year ends.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-cream text-xs text-cream-dimmer">
                <th className="py-2 pr-3 text-left font-medium">Year</th>
                <th className="px-2 py-2 text-right font-medium">Net pay</th>
                {kimCol && <th className="px-2 py-2 text-right font-medium">Kim&apos;s pay</th>}
                <th className="px-2 py-2 text-right font-medium">Bonus</th>
                <th className="px-2 py-2 text-right font-medium">Stock</th>
                <th className="px-2 py-2 text-right font-medium">Spending</th>
                <th className="px-2 py-2 text-right font-medium">Interest</th>
                <th className="px-2 py-2 text-right font-medium">Debt at end</th>
                <th className="py-2 pl-2 text-right font-medium">Fidelity at end</th>
              </tr>
            </thead>
            <tbody>
              {model.years.map((r) => {
                const e = atEnd(series, `${r.year}-12`);
                const isFreeYear = Boolean(model.free && r.year === ym(model.free).y);
                return (
                  <tr
                    key={r.year}
                    className={`border-b border-rule tabular-nums ${
                      isFreeYear ? "font-semibold text-cream" : "text-cream-dim"
                    }`}
                  >
                    <td className="py-2 pr-3 text-left">{r.label}</td>
                    <td className="px-2 py-2 text-right">{num(r.pay)}</td>
                    {kimCol && (
                      <td className="px-2 py-2 text-right">
                        {r.kim > 0.5 ? num(r.kim) : ""}
                      </td>
                    )}
                    <td className="px-2 py-2 text-right">{num(r.bonus)}</td>
                    <td className="px-2 py-2 text-right">{num(r.stock)}</td>
                    <td className="px-2 py-2 text-right">{num(r.spend)}</td>
                    <td className="px-2 py-2 text-right">{num(r.interest)}</td>
                    <td className="px-2 py-2 text-right">
                      {e.debt > 0.5 ? num(e.debt) : "0"}
                    </td>
                    <td className="py-2 pl-2 text-right">{num(e.cash)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <details className="mt-4 text-xs">
          <summary className="cursor-pointer py-1 text-cream-dim hover:text-cream">
            Month by month
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-cream text-cream-dimmer">
                  <th className="py-1.5 pr-3 text-left font-medium">Month</th>
                  <th className="px-2 py-1.5 text-right font-medium">Debt</th>
                  <th className="px-2 py-1.5 text-right font-medium">Fidelity at month-end</th>
                  <th className="px-2 py-1.5 text-right font-medium">Lowest day</th>
                  <th className="py-1.5 pl-2 text-right font-medium">
                    {(model.rules?.steps ?? []).length
                      ? "Above its goal"
                      : `Above ${goalLabel(model)}`}
                  </th>
                </tr>
              </thead>
              <tbody>
                {series.monthRows.map((r) => {
                  const lo = series.months.get(r.m);
                  const d = atEnd(series, r.m);
                  const h = monthHealth(model, series, r.m);
                  return (
                    <tr key={r.m} className="border-b border-rule tabular-nums text-cream-dim">
                      <td className="py-1.5 pr-3 text-left">{monthShort(r.m, model.horizon)}</td>
                      <td className="px-2 py-1.5 text-right text-cream">{num(d.debt)}</td>
                      <td className="px-2 py-1.5 text-right text-cream">{num(d.cash)}</td>
                      <td className="px-2 py-1.5 text-right">
                        {lo ? (
                          <>
                            {num(lo.low)}
                            <span className="ml-1 text-[10px] text-cream-dimmer">
                              ({ord(lo.lowDay)})
                            </span>
                          </>
                        ) : (
                          ""
                        )}
                      </td>
                      <td className="py-1.5 pl-2 text-right text-cream">
                        {h ? (
                          <>
                            <HealthDot state={h.state} />
                            {h.value}
                          </>
                        ) : (
                          ""
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      </SectionBand>
    </>
  );
}
