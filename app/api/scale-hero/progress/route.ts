import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { activityTimes, getLadder, getSpeedBests, recentRuns } from "@/lib/scale-hero/store";

export const dynamic = "force-dynamic";

/** Everything the Progress tab shows. Days are bucketed on the client, in its own zone. */
export async function GET() {
  const db = getDb();
  const since = new Date(Date.now() - 400 * 86400_000).toISOString();
  return NextResponse.json({
    ladder: getLadder(db),
    speedBests: getSpeedBests(db),
    times: activityTimes(db, since),
    recent: recentRuns(db, 30),
  });
}
