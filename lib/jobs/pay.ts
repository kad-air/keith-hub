// Jobs — pull a posted BASE pay range out of posting text. Pure, imports nothing.
//
// Boards with a structured range (Greenhouse pay_input_ranges, Ashby
// compensation, Lever salaryRange) never come through here; this is for the
// rest, where the range is a sentence in the description ("The salary range
// for this position is $155,000-190,000 per year").
//
// The rules, each there because a real posting needed it:
//   - a range is two money figures joined by -, –, —, "to" or "and"; the second
//     figure often has no "$" ("$155,000-190,000") or the K is only on the
//     second ("$180-220K");
//   - a figure counts only as an annual salary between 30K and 2M, or an hourly
//     rate (said to be hourly nearby) that annualises into that band — so
//     "$6.6 billion investment", "$500 stipend" and "401(k)" are never pay;
//   - when a posting lists several ranges (one per region), the one that tops
//     out highest wins: the fit rule is about where the range tops out;
//   - a lone figure counts only next to a pay word, and never next to a
//     bonus/equity word.
// check:jobs pins these against the hand-checked roles in jobs-fixture/.

/**
 * Bump when a change here would read an already-collected posting differently.
 * The collector's detail cache is keyed on it, so cached postings are re-read
 * with the new rules instead of keeping the old answer for two weeks.
 */
export const PAY_PARSER_VERSION = 2;

export type ParsedPay = {
  min: number;
  max: number;
  currency: string;
  /** The matched words, tidied, for display. */
  text: string;
};

const ANNUAL_MIN = 30_000;
const ANNUAL_MAX = 2_000_000;
const HOURS_PER_YEAR = 2080;

const CURRENCY_SIGNS: Array<[RegExp, string]> = [
  [/CA\$|C\$|CAD/i, "CAD"],
  [/A\$|AUD/i, "AUD"],
  [/£|GBP/i, "GBP"],
  [/€|EUR/i, "EUR"],
  [/CHF/i, "CHF"],
  [/US\$|USD|\$/i, "USD"],
];

// One money figure: optional currency marker, digits with thousands separators
// or a bare 2–7 digit number, optional decimals, optional K/M suffix.
const CUR = String.raw`(?:US\$|CA\$|C\$|A\$|USD|CAD|AUD|GBP|EUR|CHF|\$|£|€)`;
const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?`;
// The trailing currency code is matched BEFORE the word-boundary check: Amgen
// writes "176,985.30USD -239,450.70 USD", with no space before the first USD.
const FIGURE = String.raw`(${CUR})?\s?(${NUM})\s?([kKmM])?\s?(${CUR})?(?![\w%])`;
const SEP = String.raw`\s*(?:-|–|—|−|to|and|through|up to)\s*`;
const RANGE_RE = new RegExp(`${FIGURE}${SEP}${FIGURE}`, "g");
const SINGLE_RE = new RegExp(FIGURE, "g");

const PAY_WORD = /salary|base pay|base comp|pay range|compensation|pay scale|annual pay|wage|per year|annually|\/\s?year|a year|OTE|on.target/i;
const NOT_BASE_WORD = /bonus|sign.on|equity|stock|rsu|relocation|stipend|referral|tuition|reimburse|allowance|revenue|funding|raised|valuation|investment|budget|billion|million/i;
const HOURLY_WORD = /per hour|\/\s?h(?:ou)?r\b|hourly|an hour/i;

function currencyOf(...markers: Array<string | undefined>): string | null {
  for (const m of markers) {
    if (!m) continue;
    for (const [re, code] of CURRENCY_SIGNS) if (re.test(m)) return code;
  }
  return null;
}

function toNumber(digits: string, suffix: string | undefined): number {
  const n = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(n)) return NaN;
  if (suffix === "k" || suffix === "K") return n * 1_000;
  if (suffix === "m" || suffix === "M") return n * 1_000_000;
  return n;
}

function tidy(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/**
 * The posted base range in `text`, or null. `text` is plain text (tags
 * stripped, entities decoded — see lib/jobs/html.ts).
 */
export function parsePay(text: string | null | undefined): ParsedPay | null {
  if (!text) return null;
  const t = text.replace(/ /g, " ");
  let best: ParsedPay | null = null;

  for (const m of t.matchAll(RANGE_RE)) {
    const [whole, c1, d1, s1, c1b, c2, d2, s2, c2b] = m;
    const currency = currencyOf(c1, c1b, c2, c2b);
    const at = m.index ?? 0;
    const before = t.slice(Math.max(0, at - 140), at);
    const after = t.slice(at + whole.length, at + whole.length + 60);
    // No currency marker at all: only a range introduced by a pay word counts
    // ("Salary range: 150,000 - 180,000"), never "5-10 years" or "2024-2026".
    if (!currency && !PAY_WORD.test(before.slice(-70))) continue;

    let lo = toNumber(d1, s1);
    let hi = toNumber(d2, s2);
    // "$180-220K": the suffix belongs to both figures.
    if (!s1 && s2 && lo < 1000 && hi >= 1000) lo = toNumber(d1, s2);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) continue;

    const hourly = HOURLY_WORD.test(after) || HOURLY_WORD.test(before.slice(-40));
    if (hourly && hi < 1000) {
      lo *= HOURS_PER_YEAR;
      hi *= HOURS_PER_YEAR;
    }
    if (lo > hi) continue;
    if (lo < ANNUAL_MIN || hi > ANNUAL_MAX) continue;
    // A real range is never 10x wide; "$50,000 to $2,000,000 in funding" is.
    if (hi > lo * 4) continue;
    if (NOT_BASE_WORD.test(before.slice(-30)) && !PAY_WORD.test(before.slice(-70))) continue;

    const found: ParsedPay = { min: Math.round(lo), max: Math.round(hi), currency: currency ?? "USD", text: tidy(whole) };
    if (!best || preferable(found, best)) best = found;
  }
  if (best) return best;

  // No range anywhere: a lone figure next to a pay word ("base salary of $210,000").
  for (const m of t.matchAll(SINGLE_RE)) {
    const [whole, c1, d1, s1, c1b] = m;
    const currency = currencyOf(c1, c1b);
    if (!currency) continue;
    const at = m.index ?? 0;
    const before = t.slice(Math.max(0, at - 80), at);
    const after = t.slice(at + whole.length, at + whole.length + 40);
    if (!PAY_WORD.test(before) && !PAY_WORD.test(after)) continue;
    if (NOT_BASE_WORD.test(before.slice(-40)) || NOT_BASE_WORD.test(after.slice(0, 25))) continue;
    const n = toNumber(d1, s1);
    if (!Number.isFinite(n) || n < ANNUAL_MIN || n > ANNUAL_MAX) continue;
    const found: ParsedPay = { min: Math.round(n), max: Math.round(n), currency, text: tidy(whole) };
    if (!best || preferable(found, best)) best = found;
  }
  return best;
}

// USD beats any other currency (the fit thresholds are dollars); then the
// range that tops out highest.
function preferable(a: ParsedPay, b: ParsedPay): boolean {
  if ((a.currency === "USD") !== (b.currency === "USD")) return a.currency === "USD";
  return a.max > b.max;
}

/** "$226,223 – $306,066" for a card. */
export function formatPay(min: number | null, max: number | null, currency: string | null): string | null {
  if (min == null && max == null) return null;
  const sign = !currency || currency === "USD" ? "$" : `${currency} `;
  const f = (n: number) => `${sign}${Math.round(n).toLocaleString("en-US")}`;
  if (min != null && max != null && min !== max) return `${f(min)} – ${f(max)}`;
  return f((max ?? min) as number);
}
