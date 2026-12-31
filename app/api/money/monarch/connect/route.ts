import { NextRequest, NextResponse } from "next/server";
import { publicUrl } from "@/lib/auth";
import { startMonarchOAuth } from "@/lib/money/monarch.ts";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const redirectUri = publicUrl("/api/money/monarch/callback", req).toString();
    const authUrl = await startMonarchOAuth(redirectUri);
    return NextResponse.redirect(authUrl, { status: 302 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const dest = publicUrl("/money/how", req);
    dest.searchParams.set("monarch", "error");
    dest.searchParams.set("reason", message.slice(0, 180));
    return NextResponse.redirect(dest, { status: 302 });
  }
}
