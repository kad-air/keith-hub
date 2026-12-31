// Money Smart Web Push alerts — exception-only phone notifications.
//
// Evaluates 5 rules against the latest stored Money read model:
//   1. cashDip     — Fidelity checking < threshold now or within the next 14 days
//   2. vestAction  — Vest Day 3 (cash landing) and Day 4 (pay debts)
//   3. promoExpiry — 0% / reduced-APR promo expiring within 90 / 30 / 7 days
//   4. appleStale  — Monarch account sync older than `rules.stale_days` (default 3)
//   5. dataHealth  — open check.py failures (+ recovery) or stale push (>28h)
//
// Mirrors lib/jobs/notify.ts: `push` is injected everywhere so scripts/check-money.ts
// uses a recorder and never touches a real device.
import crypto from "node:crypto";
import type Database from "better-sqlite3";
import type {
  MoneyAlertCondition,
  MoneyAlertConfig,
  MoneyAlertLogEntry,
  MoneyAlertRuleKey,
  StoredMoneyModel,
} from "./types.ts";

export type PushPayload = { title: string; body: string; url?: string };
export type PushFn = (payload: PushPayload) => Promise<boolean>;

export const MONEY_TIMEZONE = "America/Denver";
const KV_CONFIG = "money_alert_config";
const KV_STATE = "money_alert_state";
const KV_LOG = "money_alert_log";
const KV_LAST_NOSUB_FP = "money_alert_last_nosub_fp";

const MAX_LOG_ENTRIES = 20;
const DAY_MS = 86_400_000;
const CASH_DIP_COOLDOWN_MS = 7 * DAY_MS;
const CASH_DIP_HYSTERESIS = 250;
const CASH_DIP_WORSE_STEP = 500;
const STALE_COOLDOWN_MS = 3 * DAY_MS;
const CHECK_FAIL_COOLDOWN_MS = 3 * DAY_MS;
const PIPELINE_STALE_HOURS = 28;

const RULE_KEYS: MoneyAlertRuleKey[] = [
  "cashDip",
  "vestAction",
  "promoExpiry",
  "appleStale",
  "dataHealth",
];

export const DEFAULT_MONEY_ALERT_CONFIG: MoneyAlertConfig = {
  enabled: true,
  quietUntilHour: 8,
  cashDipThreshold: 8000,
  rules: {
    cashDip: true,
    vestAction: true,
    promoExpiry: true,
    appleStale: true,
    dataHealth: true,
  },
};

type AlertStateEntry = {
  fp: string;
  sentAt: string;
  value?: number;
};

type AlertStateMap = Record<string, AlertStateEntry>;

export type SettleMoneyResult = {
  due: number;
  sent: boolean;
  reason: "none" | "alerts-off" | "held-quiet" | "no-subscription" | "sent" | "push-failed";
  payload?: PushPayload;
  keys: string[];
};

function kvGet(db: Database.Database, key: string): string | null {
  const row = db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

function kvSet(db: Database.Database, key: string, value: string): void {
  db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)").run(key, value);
}

function sha16(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
}

function fmtUsd(n: number): string {
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
}

export function localDateStr(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MONEY_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function localHour(now: Date): number {
  const h = new Intl.DateTimeFormat("en-US", {
    timeZone: MONEY_TIMEZONE,
    hour: "numeric",
    hour12: false,
  }).format(now);
  return parseInt(h, 10) % 24;
}

function parseIsoDayMs(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  return Math.round((parseIsoDayMs(toIso) - parseIsoDayMs(fromIso)) / DAY_MS);
}

function shortDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function normalizeConfig(raw: Partial<MoneyAlertConfig> | null | undefined): MoneyAlertConfig {
  const rules: Record<MoneyAlertRuleKey, boolean> = { ...DEFAULT_MONEY_ALERT_CONFIG.rules };
  if (raw?.rules && typeof raw.rules === "object") {
    for (const k of RULE_KEYS) {
      if (typeof raw.rules[k] === "boolean") rules[k] = raw.rules[k];
    }
  }
  const quiet =
    typeof raw?.quietUntilHour === "number" && Number.isFinite(raw.quietUntilHour)
      ? Math.max(0, Math.min(23, Math.round(raw.quietUntilHour)))
      : DEFAULT_MONEY_ALERT_CONFIG.quietUntilHour;
  const threshold =
    typeof raw?.cashDipThreshold === "number" && Number.isFinite(raw.cashDipThreshold)
      ? Math.max(0, Math.min(100_000, Math.round(raw.cashDipThreshold)))
      : DEFAULT_MONEY_ALERT_CONFIG.cashDipThreshold;
  return {
    enabled: typeof raw?.enabled === "boolean" ? raw.enabled : DEFAULT_MONEY_ALERT_CONFIG.enabled,
    quietUntilHour: quiet,
    cashDipThreshold: threshold,
    rules,
  };
}

export function getMoneyAlertConfig(db: Database.Database): MoneyAlertConfig {
  const raw = kvGet(db, KV_CONFIG);
  if (!raw) return normalizeConfig(null);
  try {
    return normalizeConfig(JSON.parse(raw) as Partial<MoneyAlertConfig>);
  } catch {
    return normalizeConfig(null);
  }
}

export function saveMoneyAlertConfig(
  db: Database.Database,
  patch: Partial<MoneyAlertConfig>,
): MoneyAlertConfig {
  const current = getMoneyAlertConfig(db);
  const merged = normalizeConfig({
    enabled: patch.enabled ?? current.enabled,
    quietUntilHour: patch.quietUntilHour ?? current.quietUntilHour,
    cashDipThreshold: patch.cashDipThreshold ?? current.cashDipThreshold,
    rules: { ...current.rules, ...(patch.rules ?? {}) },
  });
  kvSet(db, KV_CONFIG, JSON.stringify(merged));
  return merged;
}

function getState(db: Database.Database): AlertStateMap {
  const raw = kvGet(db, KV_STATE);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as AlertStateMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveState(db: Database.Database, state: AlertStateMap): void {
  kvSet(db, KV_STATE, JSON.stringify(state));
}

export function getMoneyAlertLog(db: Database.Database): MoneyAlertLogEntry[] {
  const raw = kvGet(db, KV_LOG);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as MoneyAlertLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendMoneyAlertLog(db: Database.Database, entry: MoneyAlertLogEntry): void {
  const next = [entry, ...getMoneyAlertLog(db)].slice(0, MAX_LOG_ENTRIES);
  kvSet(db, KV_LOG, JSON.stringify(next));
}

function evaluateCashDipMin(stored: StoredMoneyModel, today: string): { minCash: number; minDate: string } | null {
  const m = stored.model;
  let minCash = Infinity;
  let minDate = today;

  if (typeof m.checking?.balance === "number" && Number.isFinite(m.checking.balance)) {
    minCash = m.checking.balance;
    minDate = today;
  }

  const cash = m.days?.cash;
  const start = m.days?.start;
  if (Array.isArray(cash) && typeof start === "string" && start.length >= 10) {
    const startOffset = daysBetweenIso(start, today);
    const fromIdx = Math.max(0, startOffset);
    const toIdx = Math.min(cash.length - 1, Math.max(0, startOffset + 14));
    for (let i = fromIdx; i <= toIdx; i++) {
      const v = cash[i];
      if (typeof v === "number" && Number.isFinite(v) && v < minCash) {
        minCash = v;
        minDate = new Date(parseIsoDayMs(start) + i * DAY_MS).toISOString().slice(0, 10);
      }
    }
  }

  if (!Number.isFinite(minCash)) return null;
  return { minCash, minDate };
}

/** Detect currently active exception conditions across all 5 rules. */
export function detectMoneyConditions(
  stored: StoredMoneyModel | null,
  config: MoneyAlertConfig,
  now = new Date(),
): MoneyAlertCondition[] {
  if (!stored) return [];
  const m = stored.model;
  const today = localDateStr(now);
  const out: MoneyAlertCondition[] = [];

  // 1. Fidelity cash dip
  if (config.rules.cashDip) {
    const dip = evaluateCashDipMin(stored, today);
    if (dip && dip.minCash < config.cashDipThreshold) {
      const when = dip.minDate === today ? "today" : shortDay(dip.minDate);
      out.push({
        key: "cash_dip",
        rule: "cashDip",
        title: `Fidelity dip projected: ${fmtUsd(dip.minCash)}`,
        body: `Projected low of ${fmtUsd(dip.minCash)} ${when}, below your ${fmtUsd(config.cashDipThreshold)} alert threshold.`,
        short: `Fidelity low ${fmtUsd(dip.minCash)} (${when})`,
        url: "/money/days",
        fp: `${Math.round(dip.minCash)}:${dip.minDate}`,
        value: dip.minCash,
      });
    }
  }

  // 2. Vest Day 3 (cash landing) & Day 4 (pay debts)
  if (config.rules.vestAction && Array.isArray(m.events)) {
    for (const ev of m.events) {
      if (ev.cash && ev.cash.slice(0, 10) === today) {
        const amt = ev.amount != null ? `~${fmtUsd(ev.amount)}` : "Vest proceeds";
        out.push({
          key: `vest_cash:${today}`,
          rule: "vestAction",
          title: "Vest cash landing today",
          body: `${amt} expected in Fidelity (${ev.what}).`,
          short: `Vest cash ${amt}`,
          url: "/money",
          fp: today,
        });
      }
      if (ev.pay && ev.pay.slice(0, 10) === today) {
        const ym = today.slice(0, 7);
        const pay = (m.payments ?? []).find((p) => p.month === ym);
        const parts: string[] = [];
        if (pay) {
          if (pay.refill >= 1) parts.push(`Refill ${fmtUsd(pay.refill)}`);
          for (const [name, v] of pay.to) {
            if (parts.length >= 3) break;
            parts.push(`${name} ${fmtUsd(v)}`);
          }
        }
        out.push({
          key: `vest_pay:${today}`,
          rule: "vestAction",
          title: "Vest pay day",
          body: parts.length > 0 ? parts.join(" · ") : `Planned vest debt payment (${ev.what}).`,
          short: parts.length > 0 ? `Pay day: ${parts[0]}` : "Vest pay day",
          url: "/money/plan",
          fp: today,
        });
      }
    }
  }

  // 3. Promo expiry (90d / 30d / 7d buckets)
  if (config.rules.promoExpiry && Array.isArray(m.debts)) {
    for (const d of m.debts) {
      if (!d.promo_end || d.balance <= 0.5 || d.rate_now >= d.apr) continue;
      const daysLeft = daysBetweenIso(today, d.promo_end);
      if (daysLeft < 0 || daysLeft > 90) continue;
      const bucket = daysLeft <= 7 ? "7d" : daysLeft <= 30 ? "30d" : "90d";
      out.push({
        key: `promo:${d.name}:${d.promo_end.slice(0, 10)}:${bucket}`,
        rule: "promoExpiry",
        title: `${d.name} promo ends in ${daysLeft}d`,
        body: `${fmtUsd(d.balance)} balance moves from ${d.rate_now}% to ${d.apr}% on ${shortDay(d.promo_end)}.`,
        short: `${d.name} promo (${daysLeft}d)`,
        url: "/money/plan",
        fp: bucket,
      });
    }
  }

  // 4. Stale Monarch sync (> rules.stale_days)
  if (config.rules.appleStale) {
    const staleDays = m.rules?.stale_days ?? 3;
    const candidates: Array<{ name: string; synced: string | null }> = [];
    if (m.checking?.synced) {
      candidates.push({ name: m.checking.name, synced: m.checking.synced });
    }
    for (const d of m.debts ?? []) {
      if (d.synced && (d.balance > 0.5 || d.sync_note)) {
        candidates.push({ name: d.name, synced: d.synced });
      }
    }
    for (const c of candidates) {
      if (!c.synced) continue;
      const syncMs = Date.parse(c.synced);
      if (!Number.isFinite(syncMs)) continue;
      const ageDays = (now.getTime() - syncMs) / DAY_MS;
      if (ageDays >= staleDays) {
        const whole = Math.floor(ageDays);
        out.push({
          key: `stale:${c.name}`,
          rule: "appleStale",
          title: `${c.name} sync is ${whole}d old`,
          body: `Monarch last synced ${c.name} ${whole} days ago. Open Monarch on your phone to refresh.`,
          short: `${c.name} stale (${whole}d)`,
          url: "/money/status",
          fp: `${whole >= staleDays ? "stale" : "ok"}`,
        });
      }
    }
  }

  // 5. Data check failures & stale pipeline push (>28h)
  if (config.rules.dataHealth) {
    const failCount = m.check?.fail ?? 0;
    if (failCount > 0) {
      const fails = m.check?.fails ?? [];
      const first = fails[0] ?? "Open Status for details.";
      out.push({
        key: "check_fail",
        rule: "dataHealth",
        title: `Data check: ${failCount} open issue${failCount === 1 ? "" : "s"}`,
        body: first.slice(0, 180),
        short: `${failCount} data check issue${failCount === 1 ? "" : "s"}`,
        url: "/money/status",
        fp: sha16(fails.join("\n") || String(failCount)),
      });
    }

    const pushedMs = Date.parse(stored.pushedAt);
    if (Number.isFinite(pushedMs)) {
      const ageHours = (now.getTime() - pushedMs) / 3_600_000;
      if (ageHours >= PIPELINE_STALE_HOURS) {
        const rounded = Math.round(ageHours);
        out.push({
          key: "pipeline_stale",
          rule: "dataHealth",
          title: "Money refresh is overdue",
          body: `Last hub push was ${rounded} hours ago. Check the Mac Mini morning job.`,
          short: `Refresh overdue (${rounded}h)`,
          url: "/money/status",
          fp: today,
        });
      }
    }
  }

  return out;
}

function shouldFire(
  cond: MoneyAlertCondition,
  prev: AlertStateEntry | undefined,
  nowMs: number,
): boolean {
  if (!prev) return true;
  const elapsed = nowMs - Date.parse(prev.sentAt);

  if (cond.key === "cash_dip") {
    const droppedMore =
      typeof cond.value === "number" &&
      typeof prev.value === "number" &&
      cond.value <= prev.value - CASH_DIP_WORSE_STEP;
    return droppedMore || elapsed >= CASH_DIP_COOLDOWN_MS;
  }
  if (cond.key.startsWith("vest_") || cond.key.startsWith("promo:")) {
    return false;
  }
  if (cond.key.startsWith("stale:")) {
    return elapsed >= STALE_COOLDOWN_MS;
  }
  if (cond.key === "check_fail") {
    return prev.fp !== cond.fp || elapsed >= CHECK_FAIL_COOLDOWN_MS;
  }
  if (cond.key === "pipeline_stale") {
    return prev.fp !== cond.fp;
  }
  return prev.fp !== cond.fp;
}

function composePayload(items: MoneyAlertCondition[]): PushPayload {
  if (items.length === 1) {
    const it = items[0];
    return { title: it.title, body: it.body, url: it.url };
  }
  const head = items.slice(0, 3).map((i) => i.short).join(" · ");
  const more = items.length > 3 ? ` · +${items.length - 3} more` : "";
  return {
    title: `Money: ${items.length} alerts`,
    body: head + more,
    url: "/money/status",
  };
}

export async function settleMoneyAlerts(
  db: Database.Database,
  stored: StoredMoneyModel | null,
  push: PushFn,
  opts: { now?: Date; hasSubscription?: () => boolean } = {},
): Promise<SettleMoneyResult> {
  const now = opts.now ?? new Date();
  const nowMs = now.getTime();
  const today = localDateStr(now);
  const config = getMoneyAlertConfig(db);
  const state = getState(db);
  const active = detectMoneyConditions(stored, config, now);
  const activeByKey = new Map(active.map((c) => [c.key, c]));

  const due: MoneyAlertCondition[] = [];
  for (const cond of active) {
    if (shouldFire(cond, state[cond.key], nowMs)) {
      due.push(cond);
    }
  }

  // Clear resolved keys (honoring cash_dip hysteresis and emitting check_fail recovery).
  let stateChanged = false;
  const resolvedKeys: string[] = [];
  for (const key of Object.keys(state)) {
    if (activeByKey.has(key)) continue;

    if (key === "cash_dip" && config.rules.cashDip && stored) {
      const dip = evaluateCashDipMin(stored, today);
      if (dip && dip.minCash < config.cashDipThreshold + CASH_DIP_HYSTERESIS) {
        continue; // Keep state within hysteresis band.
      }
    }

    if (key === "check_fail" && config.rules.dataHealth && stored && (stored.model.check?.fail ?? 0) === 0) {
      due.push({
        key: "check_fail_recovery",
        rule: "dataHealth",
        title: "Money: data check back to normal",
        body: "All open data check issues have cleared.",
        short: "Data check cleared",
        url: "/money/status",
        fp: "recovered",
        recovery: true,
      });
    }

    resolvedKeys.push(key);
  }

  const nextState: AlertStateMap = { ...state };
  for (const k of resolvedKeys) {
    // Only clear check_fail once recovery actually delivers (or if alerts are off).
    if (k === "check_fail" && due.some((d) => d.key === "check_fail_recovery") && config.enabled) {
      continue;
    }
    delete nextState[k];
    stateChanged = true;
  }

  if (due.length === 0) {
    if (stateChanged) saveState(db, nextState);
    return { due: 0, sent: false, reason: "none", keys: [] };
  }

  if (!config.enabled) {
    if (stateChanged) saveState(db, nextState);
    return { due: due.length, sent: false, reason: "alerts-off", keys: due.map((d) => d.key) };
  }

  if (localHour(now) < config.quietUntilHour) {
    if (stateChanged) saveState(db, nextState);
    return { due: due.length, sent: false, reason: "held-quiet", keys: due.map((d) => d.key) };
  }

  const payload = composePayload(due);
  const dueKeys = due.map((d) => d.key);

  if (opts.hasSubscription && !opts.hasSubscription()) {
    const nosubFp = `${today}:${sha16(due.map((d) => `${d.key}:${d.fp}`).sort().join("|"))}`;
    if (kvGet(db, KV_LAST_NOSUB_FP) !== nosubFp) {
      kvSet(db, KV_LAST_NOSUB_FP, nosubFp);
      appendMoneyAlertLog(db, {
        at: now.toISOString(),
        status: "no-subscription",
        title: payload.title,
        body: payload.body,
        url: payload.url ?? "/money/status",
        keys: dueKeys,
      });
    }
    if (stateChanged) saveState(db, nextState);
    return { due: due.length, sent: false, reason: "no-subscription", payload, keys: dueKeys };
  }

  const sent = await push(payload);
  if (!sent) {
    if (stateChanged) saveState(db, nextState);
    return { due: due.length, sent: false, reason: "push-failed", payload, keys: dueKeys };
  }

  for (const d of due) {
    if (d.recovery && d.key === "check_fail_recovery") {
      delete nextState["check_fail"];
    } else {
      nextState[d.key] = {
        fp: d.fp,
        sentAt: now.toISOString(),
        ...(d.value !== undefined ? { value: d.value } : {}),
      };
    }
  }
  saveState(db, nextState);
  appendMoneyAlertLog(db, {
    at: now.toISOString(),
    status: "sent",
    title: payload.title,
    body: payload.body,
    url: payload.url ?? "/money/status",
    keys: dueKeys,
  });
  return { due: due.length, sent: true, reason: "sent", payload, keys: dueKeys };
}
