import { Suspense } from "react";
import ScenariosView from "@/components/money/ScenariosView";

export const dynamic = "force-dynamic";

export default function MoneyScenariosPage() {
  return (
    <Suspense fallback={<p className="text-sm text-cream-dim">Loading scenarios…</p>}>
      <ScenariosView />
    </Suspense>
  );
}
