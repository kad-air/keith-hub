import webpush from "web-push";
import { getDb } from "@/lib/db";

// Configure web-push with VAPID keys
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:noreply@example.com",
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
}

export function getSubscription(): webpush.PushSubscription | null {
  try {
    const db = getDb();
    const row = db
      .prepare("SELECT value FROM kv WHERE key = 'push_subscription'")
      .get() as { value: string } | undefined;
    if (!row) return null;
    return JSON.parse(row.value) as webpush.PushSubscription;
  } catch {
    return null;
  }
}

export function saveSubscription(sub: webpush.PushSubscription): void {
  const db = getDb();
  db.prepare(
    "INSERT OR REPLACE INTO kv (key, value) VALUES ('push_subscription', ?)",
  ).run(JSON.stringify(sub));
}

export function removeSubscription(): void {
  try {
    const db = getDb();
    db.prepare("DELETE FROM kv WHERE key = 'push_subscription'").run();
  } catch {
    // already gone
  }
}

export async function sendPush(payload: {
  title: string;
  body: string;
  url?: string;
  icon?: string;
}): Promise<boolean> {
  const sub = getSubscription();
  if (!sub) return false;

  try {
    await webpush.sendNotification(sub, JSON.stringify(payload));
    return true;
  } catch (err: unknown) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    const body = String((err as { body?: unknown }).body ?? "");
    // A subscription the push service says can never work again is removed,
    // so the gear menu goes back to "Enable alerts" instead of claiming alerts
    // are on while every push is refused:
    //   410 / 404              the subscription expired
    //   VapidPkHashMismatch    it was created under a different VAPID key than
    //                          the hub holds now (Apple answers 400). Found
    //                          2026-12-08: a subscription from before a key
    //                          change had been failing silently.
    if (statusCode === 410 || statusCode === 404 || /VapidPkHashMismatch/.test(body)) {
      removeSubscription();
      console.error(`[push] Subscription removed (${statusCode}${body ? ` ${body.slice(0, 80)}` : ""}) — alerts must be enabled again on the device`);
    }
    console.error("[push] Send failed:", err);
    return false;
  }
}
