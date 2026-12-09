// Jobs — the fit rules. Pure, imports only types.
//
// Two independent judgments make a role's fit:
//   1. COMP, from the posted base range and config/jobs.yml `fit:` — a proxy
//      for ~$400K total comp. Tops out at likely_min or more = Likely; at
//      possible_min or more = Possible; lower = Below target; no posted range
//      (or a range not in dollars) = Unknown.
//   2. RELEVANCE, the scoring pass's 0–100 (lib/jobs/score.ts). Under
//      `scoring.min_score` the role is "filtered": not a match whatever it pays.
//
// 🔴 Fit is COMPUTED ON READ from the stored range and score, never stored.
// Changing a threshold in config/jobs.yml re-buckets every role on the next
// page load; nothing has to be re-collected or re-scored.
import type { CompFit, Fit } from "./types.ts";

export type FitThresholds = { likely_min: number; possible_min: number };

export function compFit(payMax: number | null, currency: string | null, t: FitThresholds): CompFit {
  if (payMax == null) return "unknown";
  if (currency && currency !== "USD") return "unknown";
  if (payMax >= t.likely_min) return "likely";
  if (payMax >= t.possible_min) return "possible";
  return "below";
}

export function overallFit(
  job: { pay_max: number | null; pay_currency: string | null; score: number | null },
  t: FitThresholds,
  minScore: number,
): Fit {
  if (job.score == null) return "unscored";
  if (job.score < minScore) return "filtered";
  return compFit(job.pay_max, job.pay_currency, t);
}

export const FIT_LABEL: Record<Fit, string> = {
  likely: "Likely",
  possible: "Possible",
  unknown: "Unknown",
  below: "Below target",
  filtered: "Not a match",
  unscored: "Not scored yet",
};
