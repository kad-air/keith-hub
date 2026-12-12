import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordRun, validateRun } from "@/lib/scale-hero/store";

export const dynamic = "force-dynamic";

/** Save a played run (never a demo). Idempotent on the run's clientId. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const v = validateRun(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  return NextResponse.json(recordRun(getDb(), v.run));
}
