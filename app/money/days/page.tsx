import { Suspense } from "react";
import DaysView from "@/components/money/DaysView";

export default function MoneyDaysPage() {
  return (
    <Suspense fallback={<p className="py-6 text-sm text-cream-dim">Loading chart…</p>}>
      <DaysView />
    </Suspense>
  );
}
