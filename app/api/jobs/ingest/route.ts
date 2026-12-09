// POST /api/jobs/ingest — the Mac Mini collector delivers a run here.
//
// 🔴 FAILS CLOSED, and this check is the only one: the route is exempt from
// middleware.ts (a machine can't hold the hub cookie), so with
// JOBS_INGEST_SECRET unset every request is refused. Auth is an HMAC over the
// timestamp, method, path and body (lib/jobs/sign.ts) — same convention as
// HOOPS_IMPORT_TOKEN's fail-closed, the opposite of FEED_PASSWORD's fail-open.
//
// The request only stores the run. Scoring (minutes, for a first run) and the
// roles push happen after the response, in lib/jobs/tick.ts; the health push
// for a failed or mostly-failed run is sent here, because it needs nothing
// else.
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { sendPush } from "@/lib/push";
import { getJobsConfig } from "@/lib/jobs/configFile";
import { notifyRunHealth } from "@/lib/jobs/notify";
import { verifyRequest } from "@/lib/jobs/sign";
import { IngestRejection, ingestRun, validatePayload } from "@/lib/jobs/store";
import { jobsTick } from "@/lib/jobs/tick";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.text();
  const auth = verifyRequest(process.env.JOBS_INGEST_SECRET, request.headers, "POST", request.nextUrl.pathname, body);
  if (!auth.ok) {
    console.warn(`[jobs] ingest refused: ${auth.reason}`);
    return NextResponse.json({ error: "Unauthorized", reason: auth.reason }, { status: 401 });
  }

  let payload;
  try {
    payload = validatePayload(JSON.parse(body));
  } catch (err) {
    const reason = err instanceof IngestRejection ? err.message : "body is not valid JSON";
    console.warn(`[jobs] ingest rejected: ${reason}`);
    return NextResponse.json({ error: "Rejected", reason }, { status: 400 });
  }

  try {
    const config = getJobsConfig();
    const outcome = ingestRun(getDb(), payload, { failingFraction: config.notify.failing_fraction });
    console.log(
      `[jobs] run ${outcome.runId} ${outcome.status}: ${outcome.boardsOk} boards ok, ${outcome.boardsFailed} failed, ` +
        `${outcome.candidates} candidates, ${outcome.newCount} new (${outcome.freshCount} can notify), ${outcome.goneCount} removed` +
        (payload.run.partial ? " [partial]" : ""),
    );
    for (const b of outcome.failedBoards) console.log(`[jobs]   failed: ${b.company} — ${b.error}`);
    // A partial run is someone testing by hand; it never pushes.
    if (!payload.run.partial) await notifyRunHealth(config, outcome, payload.run.fatal, sendPush);
    void jobsTick();
    return NextResponse.json({ ok: true, ...outcome });
  } catch (err) {
    console.error("[jobs] ingest failed:", err);
    return NextResponse.json({ error: "Internal server error", reason: (err as Error).message }, { status: 500 });
  }
}
