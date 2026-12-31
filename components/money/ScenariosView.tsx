"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMoney } from "./MoneyProvider";
import MoneyNav from "./MoneyNav";
import StockView from "./StockView";
import CushionView from "./CushionView";
import { MoneyEmptyState } from "./ui";

export default function ScenariosView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { model } = useMoney();

  if (!model) {
    return (
      <>
        <MoneyNav active="scenarios" />
        <MoneyEmptyState />
      </>
    );
  }

  const hasNtra = Boolean(model.stock?.runs?.length);
  const hasCushion = Boolean(model.cushion?.options?.length);
  const requested = searchParams.get("view");
  const view: "ntra" | "cushion" =
    requested === "cushion" && hasCushion
      ? "cushion"
      : requested === "ntra" && hasNtra
        ? "ntra"
        : hasNtra
          ? "ntra"
          : "cushion";

  const setView = (next: "ntra" | "cushion") => {
    router.replace(`/money/scenarios?view=${next}`, { scroll: false });
  };

  return (
    <>
      <MoneyNav active="scenarios" />

      {hasNtra && hasCushion && (
        <div
          role="tablist"
          aria-label="Scenario views"
          className="mb-5 inline-flex border border-rule"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === "ntra"}
            onClick={() => setView("ntra")}
            className={`px-3.5 py-1.5 font-mono text-[0.68rem] uppercase tracking-kicker transition-colors ${
              view === "ntra"
                ? "bg-cat-money/15 text-cat-money"
                : "text-cream-dim hover:text-cream"
            }`}
          >
            NTRA price
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "cushion"}
            onClick={() => setView("cushion")}
            className={`border-l border-rule px-3.5 py-1.5 font-mono text-[0.68rem] uppercase tracking-kicker transition-colors ${
              view === "cushion"
                ? "bg-cat-money/15 text-cat-money"
                : "text-cream-dim hover:text-cream"
            }`}
          >
            Cushion runway
          </button>
        </div>
      )}

      {view === "cushion" ? <CushionView /> : <StockView />}
    </>
  );
}
