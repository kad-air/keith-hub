import type { ReactNode } from "react";
import { getDb } from "@/lib/db";
import { getMonarchConnectionStatus } from "@/lib/money/monarch.ts";
import { readMoneyModel } from "@/lib/money/store.ts";
import MoneyProvider from "@/components/money/MoneyProvider";

export const dynamic = "force-dynamic";

export default function MoneyLayout({ children }: { children: ReactNode }) {
  const db = getDb();
  const stored = readMoneyModel(db);
  const monarchStatus = getMonarchConnectionStatus();

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6">
      <MoneyProvider
        initialModel={stored?.model ?? null}
        initialPushedAt={stored?.pushedAt ?? null}
        initialMonarch={monarchStatus}
      >
        {children}
      </MoneyProvider>
    </div>
  );
}
