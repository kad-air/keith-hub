/**
 * Pure merge of live Monarch GetAccounts + GetConnectionHealth responses onto the morning
 * MoneyReadModel using SHA-256 `id_hash`. Zero DB or fs imports; never emits raw Monarch ids
 * or raw account names.
 */
import crypto from "node:crypto";
import type { LiveMonarchOverlay, MoneyReadModel } from "./types.ts";

export interface RawMonarchAccount {
  id?: string;
  balance?: number;
}

export interface RawMonarchConnection {
  accounts?: Array<{
    account_id?: string;
    last_synced_at?: string;
  }>;
}

export function hashAccountId(accountId: string): string {
  return crypto.createHash("sha256").update(accountId, "utf8").digest("hex");
}

/**
 * Safari/strict ISO parsers reject space-separated timestamps and >3 fractional digits
 * ("2026-12-30 16:26:49.486145+00:00"). Normalize to standard ISO UTC string.
 */
export function normalizeMonarchTimestamp(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const cleaned = raw.trim().replace(" ", "T").replace(/\.\d+/, "").replace(/Z$/, "+00:00");
  const d = new Date(cleaned);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function buildLiveOverlay(
  model: MoneyReadModel,
  input: {
    cardsAccounts?: RawMonarchAccount[];
    loansAccounts?: RawMonarchAccount[];
    connections?: RawMonarchConnection[];
    readAt?: string;
  },
): LiveMonarchOverlay {
  const debtByHashSpec = new Map<string, { later: number }>();
  for (const d of model.debts) {
    if (d.id_hash) debtByHashSpec.set(d.id_hash, { later: d.later || 0 });
  }
  const checkingHash = model.checking?.id_hash ?? null;

  const debtByHash: Record<string, number> = {};
  let checkingBalance: number | null = null;

  for (const list of [input.cardsAccounts ?? [], input.loansAccounts ?? []]) {
    for (const acct of list) {
      if (typeof acct.id !== "string" || !acct.id || typeof acct.balance !== "number") continue;
      const h = hashAccountId(acct.id);
      if (debtByHashSpec.has(h)) {
        // Monarch's card balance still holds 0% device installments paid by everyday spending (`later`).
        const later = debtByHashSpec.get(h)!.later;
        const owed = acct.balance < 0 ? -acct.balance : 0;
        debtByHash[h] = Math.round(Math.max(0, owed - later) * 100) / 100;
      }
      if (checkingHash && h === checkingHash) {
        checkingBalance = acct.balance;
      }
    }
  }

  const syncedByHash: Record<string, string> = {};
  const morningSyncByHash = new Map<string, string | null>();
  if (checkingHash) morningSyncByHash.set(checkingHash, model.checking?.synced ?? null);
  for (const d of model.debts) {
    if (d.id_hash) morningSyncByHash.set(d.id_hash, d.synced ?? null);
  }
  for (const conn of input.connections ?? []) {
    for (const acct of conn.accounts ?? []) {
      if (typeof acct.account_id !== "string" || !acct.account_id) continue;
      const h = hashAccountId(acct.account_id);
      if (!morningSyncByHash.has(h)) continue;
      const norm = normalizeMonarchTimestamp(acct.last_synced_at);
      if (!norm) continue;
      const existing = syncedByHash[h] ?? morningSyncByHash.get(h) ?? null;
      if (!existing || Date.parse(norm) > Date.parse(existing)) {
        syncedByHash[h] = norm;
      }
    }
  }

  const overlay: LiveMonarchOverlay = {
    connected: true,
    readAt: input.readAt ?? new Date().toISOString(),
    checkingBalance,
    debtByHash,
    syncedByHash,
    missingDebts: model.debts.filter((d) => d.id_hash && !(d.id_hash in debtByHash)).length,
  };
  overlay.debtTotal = Object.keys(debtByHash).length > 0 ? computeLiveDebtTotal(model, overlay) : null;
  return overlay;
}

/** Matches dashboard.html's `liveDebt` formula: live balance when present, morning balance otherwise. */
export function computeLiveDebtTotal(
  model: MoneyReadModel,
  overlay: LiveMonarchOverlay | null | undefined,
): number {
  const byHash = overlay?.debtByHash;
  if (!byHash || Object.keys(byHash).length === 0) return model.today.debt;
  const total = model.debts.reduce((sum, d) => {
    if (d.id_hash && d.id_hash in byHash) return sum + byHash[d.id_hash];
    return sum + d.balance;
  }, 0);
  return Math.round(total * 100) / 100;
}
