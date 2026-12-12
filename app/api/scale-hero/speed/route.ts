import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { bestFor, recordSpeedSession, validateSpeedSession } from "@/lib/scale-hero/store";

export const dynamic = "force-dynamic";

/** The best clean tempo for one pattern: ?key=<patternKey>. */
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key") ?? "";
  return NextResponse.json({ best: key ? bestFor(getDb(), key) : null });
}

/** A finished speed-ladder session. Idempotent per session and pass. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const v = validateSpeedSession(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  return NextResponse.json(recordSpeedSession(getDb(), v.s));
}
