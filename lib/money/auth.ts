/**
 * Fail-closed bearer auth for POST /api/money/import.
 *
 * Mirrors app/api/hoops/import/route.ts: dedicated MONEY_IMPORT_TOKEN (never FEED_PASSWORD),
 * timing-safe comparison with length check first, and REFUSES every request when unset.
 */
import crypto from "node:crypto";

export function extractBearerToken(header: string | null): string | null {
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

export function isImportAuthorized(
  authHeader: string | null,
  expectedToken: string | undefined,
): boolean {
  if (!expectedToken || !expectedToken.trim()) return false;
  const provided = extractBearerToken(authHeader);
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedToken, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
