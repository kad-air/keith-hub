// POST /api/money/monarch/token — receives a read-only Monarch OAuth token minted via
// loopback on the Mac Mini (`make monarch-hub-auth`), since Monarch only allows localhost
// redirect URIs for self-registered MCP clients.
// FAIL CLOSED: dedicated MONEY_IMPORT_TOKEN bearer auth, never FEED_PASSWORD.

import { NextRequest, NextResponse } from "next/server";
import { isImportAuthorized } from "@/lib/money/auth.ts";
import { importMonarchToken } from "@/lib/money/monarch.ts";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!isImportAuthorized(req.headers.get("authorization"), process.env.MONEY_IMPORT_TOKEN)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const status = importMonarchToken(body);
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
