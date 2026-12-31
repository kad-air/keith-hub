import { Suspense } from "react";
import HowView from "@/components/money/HowView";

export default function MoneyHowPage() {
  return (
    <Suspense fallback={<p className="py-6 text-sm text-cream-dim">Loading…</p>}>
      <HowView />
    </Suspense>
  );
}
