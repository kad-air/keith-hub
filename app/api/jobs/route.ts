// GET /api/jobs — everything the Jobs page shows (cookie-gated by middleware).
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getJobsConfig } from "@/lib/jobs/configFile";
import { getJobsPageData } from "@/lib/jobs/view";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json(getJobsPageData(getDb(), getJobsConfig()));
  } catch (err) {
    console.error("[api/jobs] Error:", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
