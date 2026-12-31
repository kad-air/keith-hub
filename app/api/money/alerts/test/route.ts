// POST /api/money/alerts/test — send one test notification on request.
// Protected by middleware.ts hub auth (do NOT exempt from middleware).

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSubscription, sendPush } from "@/lib/push";
import { appendMoneyAlertLog } from "@/lib/money/alerts.ts";

export const dynamic = "force-dynamic";

export async function POST(): Promise<NextResponse> {
  const subscribed = getSubscription() !== null;
  if (!subscribed) {
    return NextResponse.json({ sent: false, subscribed: false, subscribedAfter: false });
  }

  const title = "Money";
  const body = "Smart Money alerts are connected.";
  const url = "/money/status";
  const sent = await sendPush({ title, body, url });
  if (sent) {
    appendMoneyAlertLog(getDb(), {
      at: new Date().toISOString(),
      status: "test",
      title,
      body,
      url,
      keys: ["test"],
    });
  }
  return NextResponse.json({
    sent,
    subscribed,
    subscribedAfter: getSubscription() !== null,
  });
}
