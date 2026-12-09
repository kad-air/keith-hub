// Jobs — request signing between the Mac Mini collector and the hub.
// Node built-ins only (used by the collector under plain node and by the two
// machine routes, which run on the Node runtime — not by middleware).
//
// Same idea as lib/auth.ts (HMAC-SHA256 over a shared secret, the secret itself
// never sent), applied per request instead of to a cookie:
//
//   x-jobs-timestamp: <unix seconds>
//   x-jobs-signature: v1=<hex HMAC-SHA256(secret, "<ts>.<METHOD>.<path>.<sha256(body)>")>
//
// Signing the method, path and body hash means a captured request can't be
// replayed against another endpoint or with a different body, and the
// timestamp window (MAX_SKEW_SECONDS) bounds replaying it at all.
//
// 🔴 FAILS CLOSED: with JOBS_INGEST_SECRET unset every request is refused —
// the HOOPS_IMPORT_TOKEN convention, the opposite of FEED_PASSWORD's. Both
// machine routes are exempt from middleware.ts, so this check is their only
// defence.
import crypto from "node:crypto";

export const TIMESTAMP_HEADER = "x-jobs-timestamp";
export const SIGNATURE_HEADER = "x-jobs-signature";
export const MAX_SKEW_SECONDS = 300;

function sha256Hex(body: string): string {
  return crypto.createHash("sha256").update(body, "utf8").digest("hex");
}

export function signatureFor(secret: string, timestamp: string, method: string, path: string, body: string): string {
  const message = `${timestamp}.${method.toUpperCase()}.${path}.${sha256Hex(body)}`;
  return `v1=${crypto.createHmac("sha256", secret).update(message, "utf8").digest("hex")}`;
}

/** Headers for an outgoing request. `path` is the URL's pathname (no query). */
export function signRequest(secret: string, method: string, path: string, body: string, now = Date.now()): Record<string, string> {
  const timestamp = String(Math.floor(now / 1000));
  return {
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: signatureFor(secret, timestamp, method, path, body),
  };
}

export type VerifyResult = { ok: true } | { ok: false; reason: string };

export function verifyRequest(
  secret: string | undefined,
  headers: { get(name: string): string | null },
  method: string,
  path: string,
  body: string,
  now = Date.now(),
): VerifyResult {
  if (!secret) return { ok: false, reason: "JOBS_INGEST_SECRET is not set on the hub" };
  const timestamp = headers.get(TIMESTAMP_HEADER);
  const provided = headers.get(SIGNATURE_HEADER);
  if (!timestamp || !provided) return { ok: false, reason: "missing signature headers" };
  if (!/^\d{9,11}$/.test(timestamp)) return { ok: false, reason: "bad timestamp" };
  const skew = Math.abs(Math.floor(now / 1000) - Number(timestamp));
  if (skew > MAX_SKEW_SECONDS) return { ok: false, reason: "timestamp outside the allowed window" };
  const expected = signatureFor(secret, timestamp, method, path, body);
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  // Length first: timingSafeEqual throws on a mismatch.
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: "signature mismatch" };
  return { ok: true };
}
