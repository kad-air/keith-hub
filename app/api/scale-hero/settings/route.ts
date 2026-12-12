import { NextResponse } from "next/server";
import { getSettings, saveSettings } from "@/lib/scale-hero/settingsStore";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ settings: getSettings() });
}

export async function PUT(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Body must be an object" }, { status: 400 });
  }
  return NextResponse.json({ settings: saveSettings(body as Record<string, never>) });
}
