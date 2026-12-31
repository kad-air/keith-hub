import { NextRequest, NextResponse } from "next/server";
import { publicUrl } from "@/lib/auth";
import { finishMonarchOAuth } from "@/lib/money/monarch.ts";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const dest = publicUrl("/money/how", req);
  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    dest.searchParams.set("monarch", "error");
    dest.searchParams.set("reason", (req.nextUrl.searchParams.get("error_description") || oauthError).slice(0, 180));
    return NextResponse.redirect(dest, { status: 303 });
  }
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (!code || !state) {
    dest.searchParams.set("monarch", "error");
    dest.searchParams.set("reason", "Missing OAuth code or state");
    return NextResponse.redirect(dest, { status: 303 });
  }
  try {
    await finishMonarchOAuth(code, state);
    dest.searchParams.set("monarch", "connected");
    return NextResponse.redirect(dest, { status: 303 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    dest.searchParams.set("monarch", "error");
    dest.searchParams.set("reason", message.slice(0, 180));
    return NextResponse.redirect(dest, { status: 303 });
  }
}
