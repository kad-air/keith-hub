import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { fetchLiveMonarch } from "@/lib/money/monarch.ts";
import { readMoneyModel } from "@/lib/money/store.ts";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const fresh = req.nextUrl.searchParams.get("fresh") === "1";
  const stored = readMoneyModel(getDb());
  const overlay = await fetchLiveMonarch(stored?.model ?? null, { fresh });
  return NextResponse.json(overlay);
}
