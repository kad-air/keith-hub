// GET /api/jobs/collector/report — what the hub currently holds, for the Mini.
//
// The same read model the Jobs page renders (lib/jobs/view.ts), served to the
// collector's signature so `node scripts/jobs-collect.ts --report` can print
// the scored roles and the run status from a terminal, with no browser and no
// hub password. Same auth as the other two machine routes (lib/jobs/sign.ts):
// HMAC-signed, exempt from middleware, FAILS CLOSED when the secret is unset.
// Read-only — nothing here changes a role.
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getJobsConfig } from "@/lib/jobs/configFile";
import { verifyRequest } from "@/lib/jobs/sign";
import { getJobsPageData } from "@/lib/jobs/view";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = verifyRequest(process.env.JOBS_INGEST_SECRET, request.headers, "GET", request.nextUrl.pathname, "");
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized", reason: auth.reason }, { status: 401 });
  try {
    return NextResponse.json(getJobsPageData(getDb(), getJobsConfig()));
  } catch (err) {
    console.error("[jobs] report failed:", err);
    return NextResponse.json({ error: "Report error", reason: (err as Error).message }, { status: 500 });
  }
}
