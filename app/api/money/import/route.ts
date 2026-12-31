// POST /api/money/import — the Mac Mini pushes the validated Money read model here.
// FAIL CLOSED: dedicated MONEY_IMPORT_TOKEN bearer auth, never FEED_PASSWORD.
// Exempted from middleware.ts matcher alongside api/hoops/import.

import zlib from "node:zlib";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isImportAuthorized } from "@/lib/money/auth.ts";
import { StaleMoneyReplayError, saveMoneyModel } from "@/lib/money/store.ts";
import { computeContentHash, validateMoneyModel } from "@/lib/money/validate.ts";
import type { MoneyReadModel } from "@/lib/money/types.ts";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!isImportAuthorized(req.headers.get("authorization"), process.env.MONEY_IMPORT_TOKEN)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    const raw = Buffer.from(await req.arrayBuffer());
    const encoding = (req.headers.get("content-encoding") ?? "").toLowerCase();
    const text = encoding.includes("gzip")
      ? zlib.gunzipSync(raw).toString("utf8")
      : raw.toString("utf8");
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const problems = validateMoneyModel(body);
  if (problems.length > 0) {
    return NextResponse.json({ error: `invalid money model: ${problems.join("; ")}` }, { status: 400 });
  }

  const model = body as MoneyReadModel;
  const contentHash = computeContentHash(model);

  try {
    const saved = saveMoneyModel(getDb(), { model, contentHash });
    if (saved.imported) {
      void import("@/lib/money/tick")
        .then(({ moneyTick }) => moneyTick())
        .catch((err) => console.error("[api/money/import] alerts tick failed:", err));
    }
    return NextResponse.json({
      imported: saved.imported,
      reason: saved.reason,
      asOf: model.as_of,
      generated: model.generated,
      contentHash,
      pushedAt: saved.pushedAt,
    });
  } catch (err) {
    if (err instanceof StaleMoneyReplayError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api/money/import] rejected:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
