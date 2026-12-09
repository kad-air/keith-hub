// POST /api/jobs/collector/test-push — one real notification, on request.
//
// For `node scripts/jobs-collect.ts --test-push` on the Mini: proves the whole
// path (the hub's VAPID keys, the stored subscription, the push service, the
// phone) without faking a failed run. Same auth as the other machine routes
// (lib/jobs/sign.ts): HMAC-signed, exempt from middleware, FAILS CLOSED.
//
// 🔴 It makes a sound on the phone. Nothing calls it automatically.
import { NextRequest, NextResponse } from "next/server";
import { getSubscription, sendPush } from "@/lib/push";
import { JOBS_URL } from "@/lib/jobs/notify";
import { verifyRequest } from "@/lib/jobs/sign";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.text();
  const auth = verifyRequest(process.env.JOBS_INGEST_SECRET, request.headers, "POST", request.nextUrl.pathname, body);
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized", reason: auth.reason }, { status: 401 });
  const subscribed = getSubscription() !== null;
  const sent = subscribed ? await sendPush({ title: "Jobs", body: "Test: job alerts can reach this device.", url: JOBS_URL }) : false;
  // sendPush drops a subscription the push service has rejected for good.
  return NextResponse.json({ sent, subscribed, subscribedAfter: getSubscription() !== null });
}
