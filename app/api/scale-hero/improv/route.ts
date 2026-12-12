import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordImprovRun, validateImprovRun } from "@/lib/scale-hero/store";

export const dynamic = "force-dynamic";

/** Save an improvised run: the note log, scored here from the level (or jam) spec. Idempotent on clientId. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const v = validateImprovRun(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  return NextResponse.json(recordImprovRun(getDb(), v.run));
}
