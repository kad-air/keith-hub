/**
 * Pure validator and privacy gate for pushed Money read models.
 * Zero DB or fs imports so scripts/check-money.ts runs directly on it.
 */
import crypto from "node:crypto";
import type { MoneyReadModel } from "./types.ts";

/** Matches money/dashboard.py ACCOUNT_NUMBER and scripts/push_hub.py. */
export const ACCOUNT_NUMBER = /\(\.\.\.|\*\*\*|-\d{4}\b/;
const DATE_LIKE = /^\d{4}-\d{2}(-\d{2})?([T ].*)?$/;
const LONG_DIGIT_ID = /(?<![\d.])\d{9,}(?!\d)/;
const HASH_KEYS = new Set(["id_hash", "content_hash", "hash"]);
const RAW_ID_KEYS = new Set(["id", "account_id", "transaction_id"]);
const HEX64 = /^[0-9a-f]{64}$/;
const SHORT_HEX = /^[0-9a-f]{8,64}$/;

/** Walk a parsed JSON value and flag any account-number fragment, raw id key, or 9+ digit run. */
export function leakProblems(
  value: unknown,
  where = "model",
  key: string | null = null,
  out: string[] = [],
): string[] {
  if (typeof value === "string") {
    if (key && HASH_KEYS.has(key)) {
      const ok = HEX64.test(value) || (key === "hash" && SHORT_HEX.test(value));
      if (!ok) out.push(`${where}: invalid hash value`);
    } else if (!DATE_LIKE.test(value)) {
      if (ACCOUNT_NUMBER.test(value)) out.push(`${where}: account-number-like text`);
      if (LONG_DIGIT_ID.test(value)) out.push(`${where}: 9+ digit run`);
    }
  } else if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      leakProblems(value[i], `${where}[${i}]`, key, out);
    }
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (RAW_ID_KEYS.has(k) && v !== null && v !== undefined && v !== "") {
        if (typeof v === "string" && /\d{4,}/.test(v)) {
          out.push(`${where}.${k}: raw id key with digits`);
        } else if (typeof v === "number" && Number.isFinite(v)) {
          out.push(`${where}.${k}: raw numeric id key`);
        }
      }
      leakProblems(v, `${where}.${k}`, k, out);
    }
  }
  return out;
}

/** Validate shape, privacy/leak invariants, and core arithmetic consistency. */
export function validateMoneyModel(model: unknown): string[] {
  if (!model || typeof model !== "object" || Array.isArray(model)) {
    return ["not a JSON object"];
  }
  const m = model as Record<string, unknown>;
  const problems: string[] = [];

  if (m.v !== 1) problems.push(`unknown version ${String(m.v)}`);
  for (const key of ["as_of", "generated", "horizon"]) {
    if (typeof m[key] !== "string" || !m[key]) problems.push(`missing string ${key}`);
  }
  for (const key of ["months", "debts", "scenarios", "years", "events"]) {
    if (!Array.isArray(m[key])) problems.push(`missing array ${key}`);
  }

  const days = m.days as Record<string, unknown> | undefined;
  if (!days || typeof days !== "object" || Array.isArray(days)) {
    problems.push("missing days object");
  } else {
    if (typeof days.start !== "string") problems.push("missing days.start");
    if (!Array.isArray(days.cash) || !Array.isArray(days.debt)) {
      problems.push("missing days.cash or days.debt arrays");
    }
  }

  const today = m.today as Record<string, unknown> | undefined;
  if (!today || typeof today !== "object" || Array.isArray(today)) {
    problems.push("missing today object");
  } else {
    for (const k of ["debt", "cards", "fixed", "cash"]) {
      if (typeof today[k] !== "number" || !Number.isFinite(today[k])) {
        problems.push(`today.${k} must be a finite number`);
      }
    }
    if (
      typeof today.debt === "number" &&
      typeof today.cards === "number" &&
      typeof today.fixed === "number" &&
      Math.abs(today.cards + today.fixed - today.debt) > 2
    ) {
      problems.push(
        `today.cards (${today.cards}) + today.fixed (${today.fixed}) != today.debt (${today.debt})`,
      );
    }
    if (Array.isArray(m.debts) && typeof today.debt === "number") {
      let sum = 0;
      for (let i = 0; i < m.debts.length; i++) {
        const d = m.debts[i] as Record<string, unknown>;
        if (!d || typeof d !== "object" || typeof d.balance !== "number" || !Number.isFinite(d.balance)) {
          problems.push(`debts[${i}].balance must be a finite number`);
        } else {
          sum += d.balance;
        }
      }
      if (Math.abs(sum - today.debt) > 2) {
        problems.push(`sum(debts.balance) (${sum.toFixed(2)}) != today.debt (${today.debt.toFixed(2)})`);
      }
    }
  }

  if (m.accuracy !== undefined && m.accuracy !== null) {
    const acc = m.accuracy as Record<string, unknown>;
    if (typeof acc !== "object" || Array.isArray(acc)) {
      problems.push("accuracy must be an object or null");
    } else {
      if (typeof acc.days_tracked !== "number" || !Number.isFinite(acc.days_tracked)) {
        problems.push("accuracy.days_tracked must be a finite number");
      }
      if (!Array.isArray(acc.horizons)) {
        problems.push("accuracy.horizons must be an array");
      }
      if (!Array.isArray(acc.months)) {
        problems.push("accuracy.months must be an array");
      } else {
        for (let i = 0; i < acc.months.length; i++) {
          const row = acc.months[i] as Record<string, unknown>;
          if (!row || typeof row !== "object") {
            problems.push(`accuracy.months[${i}] must be an object`);
            continue;
          }
          const reqNums = ["pred_debt", "actual_debt", "debt_diff", "pred_cash", "actual_cash", "cash_diff", "net_diff"];
          const okNums = reqNums.every((k) => typeof row[k] === "number" && Number.isFinite(row[k]));
          if (!okNums) {
            problems.push(`accuracy.months[${i}] has invalid numeric fields`);
            continue;
          }
          const pd = row.pred_debt as number;
          const ad = row.actual_debt as number;
          const dd = row.debt_diff as number;
          const pc = row.pred_cash as number;
          const ac = row.actual_cash as number;
          const cd = row.cash_diff as number;
          const nd = row.net_diff as number;
          if (Math.abs((ad - pd) - dd) > 0.05) {
            problems.push(`accuracy.months[${i}].debt_diff mismatch`);
          }
          if (Math.abs((ac - pc) - cd) > 0.05) {
            problems.push(`accuracy.months[${i}].cash_diff mismatch`);
          }
          if (Math.abs((cd - dd) - nd) > 0.05) {
            problems.push(`accuracy.months[${i}].net_diff mismatch`);
          }
        }
      }
    }
  }

  if (m.college !== undefined && m.college !== null) {
    const col = m.college as Record<string, unknown>;
    if (typeof col !== "object" || Array.isArray(col)) {
      problems.push("college must be an object or null");
    } else {
      if (!Array.isArray(col.kids)) problems.push("college.kids must be an array");
      if (!Array.isArray(col.years)) problems.push("college.years must be an array");
      const tot = col.totals as Record<string, unknown> | undefined;
      if (!tot || typeof tot !== "object" || Array.isArray(tot)) {
        problems.push("college.totals must be an object");
      } else {
        const req = ["total_cost", "from_529", "from_cash", "contributions", "growth", "utah_credit", "total_from_fidelity"];
        const okNums = req.every((k) => typeof tot[k] === "number" && Number.isFinite(tot[k]));
        if (!okNums) {
          problems.push("college.totals has invalid numeric fields");
        } else {
          if (Math.abs((tot.from_529 as number) + (tot.from_cash as number) - (tot.total_cost as number)) > 1) {
            problems.push("college.totals.from_529 + from_cash != total_cost");
          }
          if (Math.abs((tot.contributions as number) + (tot.from_cash as number) - (tot.total_from_fidelity as number)) > 1) {
            problems.push("college.totals.contributions + from_cash != total_from_fidelity");
          }
        }
      }
    }
  }

  if (m.vests !== undefined && m.vests !== null) {
    const vs = m.vests as Record<string, unknown>;
    if (typeof vs !== "object" || Array.isArray(vs)) {
      problems.push("vests must be an object or null");
    } else {
      if (!Array.isArray(vs.items)) problems.push("vests.items must be an array");
      if (!Array.isArray(vs.grants)) problems.push("vests.grants must be an array");
      if (typeof vs.awarded_shares !== "number" || !Number.isFinite(vs.awarded_shares)) {
        problems.push("vests.awarded_shares must be a finite number");
      }
      if (typeof vs.projected_shares !== "number" || !Number.isFinite(vs.projected_shares)) {
        problems.push("vests.projected_shares must be a finite number");
      }
      if (
        Array.isArray(vs.items) &&
        typeof vs.awarded_shares === "number" &&
        typeof vs.projected_shares === "number"
      ) {
        let aw = 0;
        let pr = 0;
        for (const item of vs.items as Array<Record<string, unknown>>) {
          const sh = typeof item?.shares === "number" ? item.shares : NaN;
          if (!Number.isFinite(sh)) {
            problems.push("vests.items[].shares must be a finite number");
            break;
          }
          if (item.tier === "awarded") aw += sh;
          else pr += sh;
        }
        if (aw !== vs.awarded_shares) {
          problems.push(`vests.awarded_shares (${vs.awarded_shares}) != sum(awarded items) (${aw})`);
        }
        if (pr !== vs.projected_shares) {
          problems.push(`vests.projected_shares (${vs.projected_shares}) != sum(projected items) (${pr})`);
        }
      }
    }
  }

  const leaks = leakProblems(model);
  if (leaks.length > 0) {
    problems.push(`privacy leak detected: ${leaks.slice(0, 6).join("; ")}`);
  }

  return problems;
}

/** Deterministic SHA-256 hex digest of a Money read model. */
export function computeContentHash(model: MoneyReadModel | unknown): string {
  return crypto.createHash("sha256").update(canonicalJson(model)).digest("hex");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalJson).join(",") + "]";
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return "{" + keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",") + "}";
  }
  return JSON.stringify(value);
}
