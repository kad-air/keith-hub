import { NextResponse } from "next/server";
import { readQuote } from "@/lib/money/quote.ts";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const res = await readQuote();
  if (!res.ok) {
    return NextResponse.json({ error: res.text }, { status: 502 });
  }
  return NextResponse.json(res.quote);
}
