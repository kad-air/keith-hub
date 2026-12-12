import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getLadder, recentRuns } from "@/lib/scale-hero/store";

export const dynamic = "force-dynamic";

/** The ladder with progress and what's open, plus the latest runs. */
export async function GET() {
  const db = getDb();
  return NextResponse.json({ ladder: getLadder(db), recent: recentRuns(db, 20) });
}
