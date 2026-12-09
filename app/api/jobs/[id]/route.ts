// POST /api/jobs/[id] — body { action }: save | unsave | dismiss | undismiss |
// applied | unapplied. Returns the role as the page shows it.
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getJobsConfig } from "@/lib/jobs/configFile";
import { JOB_ACTIONS, applyJobAction } from "@/lib/jobs/store";
import type { JobAction } from "@/lib/jobs/store";
import { toJobView } from "@/lib/jobs/view";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: { id: string } }): Promise<NextResponse> {
  try {
    const body = (await request.json().catch(() => null)) as { action?: string } | null;
    const action = body?.action as JobAction | undefined;
    if (!action || !JOB_ACTIONS.includes(action)) {
      return NextResponse.json({ error: `action must be one of: ${JOB_ACTIONS.join(", ")}` }, { status: 400 });
    }
    const id = decodeURIComponent(params.id);
    const row = applyJobAction(getDb(), id, action);
    if (!row) return NextResponse.json({ error: "No such role" }, { status: 404 });
    const config = getJobsConfig();
    const c = config.companies.find((x) => x.key === row.company_key);
    return NextResponse.json({ job: toJobView(row, config, new Date(), c ? { group: c.group, utah: c.utah } : undefined) });
  } catch (err) {
    console.error("[api/jobs/action] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
