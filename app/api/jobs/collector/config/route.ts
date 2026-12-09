// GET /api/jobs/collector/config — the collector asks the hub what to collect.
//
// The watchlist and the title filter live in config/jobs.yml, deployed with
// the hub. Serving them from here means the Mini never parses YAML and there
// is one live copy of the config: edit the file, merge, and the next run uses
// it with no change on the Mini.
//
// Same auth as the ingest route (lib/jobs/sign.ts), same FAIL CLOSED, same
// middleware exemption.
import { NextRequest, NextResponse } from "next/server";
import { collectorConfigOf } from "@/lib/jobs/config";
import { getJobsConfig } from "@/lib/jobs/configFile";
import { verifyRequest } from "@/lib/jobs/sign";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = verifyRequest(process.env.JOBS_INGEST_SECRET, request.headers, "GET", request.nextUrl.pathname, "");
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized", reason: auth.reason }, { status: 401 });
  try {
    return NextResponse.json(collectorConfigOf(getJobsConfig()));
  } catch (err) {
    console.error("[jobs] collector config failed:", err);
    return NextResponse.json({ error: "Config error", reason: (err as Error).message }, { status: 500 });
  }
}
