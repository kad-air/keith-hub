import { Suspense } from "react";
import StatusView from "@/components/money/StatusView";

export const dynamic = "force-dynamic";

export default function MoneyStatusPage() {
  return (
    <Suspense fallback={<p className="text-sm text-cream-dim">Loading status…</p>}>
      <StatusView />
    </Suspense>
  );
}
