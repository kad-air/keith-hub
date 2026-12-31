import { NextResponse } from "next/server";
import { disconnectMonarch } from "@/lib/money/monarch.ts";

export const dynamic = "force-dynamic";

export async function POST(): Promise<NextResponse> {
  disconnectMonarch();
  return NextResponse.json({ disconnected: true });
}

export async function DELETE(): Promise<NextResponse> {
  disconnectMonarch();
  return NextResponse.json({ disconnected: true });
}
