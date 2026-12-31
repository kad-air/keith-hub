// GET / PATCH /api/money/alerts — configure and inspect Smart Money Web Push alerts.
// Protected by middleware.ts hub auth (do NOT exempt from middleware).

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSubscription } from "@/lib/push";
import {
  detectMoneyConditions,
  getMoneyAlertConfig,
  getMoneyAlertLog,
  saveMoneyAlertConfig,
} from "@/lib/money/alerts.ts";
import { readMoneyModel } from "@/lib/money/store.ts";
import type { MoneyAlertConfig, MoneyAlertsPayload } from "@/lib/money/types.ts";

export const dynamic = "force-dynamic";

function buildPayload(): MoneyAlertsPayload {
  const db = getDb();
  const now = new Date();
  const config = getMoneyAlertConfig(db);
  const stored = readMoneyModel(db);
  return {
    config,
    subscribed: getSubscription() !== null,
    active: detectMoneyConditions(stored, config, now),
    log: getMoneyAlertLog(db),
    now: now.toISOString(),
  };
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(buildPayload());
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  let patch: Partial<MoneyAlertConfig>;
  try {
    const raw = (await req.json()) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
    }
    patch = raw as Partial<MoneyAlertConfig>;
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  saveMoneyAlertConfig(getDb(), patch);
  return NextResponse.json(buildPayload());
}
