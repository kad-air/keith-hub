// Jobs — the hub-side follow-through after a run lands: score what is waiting,
// then settle notifications, then look for a quiet collector.
//
// Called from two places: right after an ingest (not awaited by the request —
// scoring a few hundred roles takes minutes) and from every poll cycle
// (lib/fetcher.ts), which is what finishes the job if the process restarted
// mid-scoring or the scorer was down. One at a time: a second caller while a
// tick is running gets the same promise.
import { getDb } from "@/lib/db";
import { sendPush } from "@/lib/push";
import { getJobsConfig } from "./configFile.ts";
import { checkStale, settleRoleNotifications } from "./notify.ts";
import { scorePending } from "./score.ts";

let running: Promise<void> | null = null;

export function jobsTick(): Promise<void> {
  if (running) return running;
  running = (async () => {
    try {
      const db = getDb();
      const config = getJobsConfig();
      const scored = await scorePending(db, config);
      if (scored.scored || scored.failed) {
        console.log(`[jobs] scored ${scored.scored}, failed ${scored.failed}, waiting ${scored.remaining}${scored.error ? ` — ${scored.error}` : ""}`);
      }
      await settleRoleNotifications(db, config, sendPush);
      await checkStale(db, config, sendPush);
    } catch (err) {
      console.error("[jobs] tick failed:", err);
    } finally {
      running = null;
    }
  })();
  return running;
}
