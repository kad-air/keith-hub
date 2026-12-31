// Money — hub-side alert check (called from lib/fetcher.ts and POST /api/money/import).
// Single in-flight promise guard mirrors lib/jobs/tick.ts.
import { getDb } from "@/lib/db";
import { getSubscription, sendPush } from "@/lib/push";
import { settleMoneyAlerts } from "./alerts.ts";
import { readMoneyModel } from "./store.ts";

let running: Promise<void> | null = null;

export function moneyTick(): Promise<void> {
  if (running) return running;
  running = (async () => {
    try {
      const db = getDb();
      const stored = readMoneyModel(db);
      const res = await settleMoneyAlerts(db, stored, sendPush, {
        hasSubscription: () => getSubscription() !== null,
      });
      if (res.due > 0 && res.reason !== "none") {
        console.log(`[money] alerts ${res.reason} (${res.due}): ${res.keys.join(", ")}`);
      }
    } catch (err) {
      console.error("[money] tick failed:", err);
    } finally {
      running = null;
    }
  })();
  return running;
}
