/**
 * Shared types for the Money read model (pushed from ~/Code/money via POST /api/money/import)
 * and the server-side live Monarch / NTRA quote overlays.
 *
 * Raw Monarch account ids are NEVER stored in keith-hub: scripts/push_hub.py replaces
 * `checking.id` and `debts[].id` with SHA-256 hex digests (`id_hash`).
 */

export type MoneyHealthState = "ok" | "min" | "under" | "short";

export type MoneyMonthRow = [
  string, // 0: YYYY-MM
  number, // 1: debt
  number, // 2: cash (Fidelity)
  number, // 3: cards
  number, // 4: loans / other
  number, // 5: pay
  number, // 6: spend
  number, // 7: stock
  number, // 8: bonus
  number, // 9: low
  number, // 10: extra
  number, // 11: kept
  ...unknown[],
];

export interface MoneyChecking {
  name: string;
  id_hash?: string | null;
  monarch: number;
  read: boolean;
  balance: number;
  synced: string | null;
  out: number;
  savings: number;
}

export interface MoneyDebt {
  name: string;
  id_hash?: string | null;
  balance: number;
  later: number;
  apr: number;
  rate_now: number;
  source: string;
  kind: "card" | "loan" | string;
  payment: number | null;
  promo_end: string | null;
  cleared: string | null;
  synced: string | null;
  sync_note?: string;
  rank: number;
  ranked_at: number;
  own: boolean;
  path: number[];
  hits: Array<[string, number]>;
}

export interface MoneyScenario {
  label: string;
  free: string | null;
  after: string;
  base: boolean;
}

export interface MoneyYearRow {
  year: number;
  label: string;
  pay: number;
  bonus: number;
  stock: number;
  spend: number;
  interest: number;
  kim: number;
  debt: number;
  cash: number;
  cards: number;
}

export interface MoneyEvent {
  date: string;
  what: string;
  amount: number | null;
  month_only?: boolean;
  cash?: string;
  pay?: string;
  lands?: string;
}

export interface MoneyPayment {
  month: string;
  day: string;
  days: Array<[string, number]>;
  refill: number;
  kept: number;
  to: Array<[string, number, boolean?]>;
}

export interface MoneyPendingItem {
  kind: "pay" | "house" | string;
  due: string;
  late: number;
  flag: boolean;
}

export interface MoneyCheckSummary {
  ok: number;
  warn: number;
  fail: number;
  fails: string[];
  exit: number;
}

export interface MoneyDays {
  start: string;
  kinds: string[];
  labels: string[];
  cash: number[];
  debt: number[];
  clo: number[];
  chi: number[];
  dlo: number[];
  dhi: number[];
  ev: number[][];
  ch: number[][];
  refill: number[][];
  months: Array<Array<string | number>>;
}

export interface MoneyMonthProgress {
  label: string;
  day: number;
  days: number;
  everyday: number;
  target: number;
  nonroutine: number;
  lump: number;
  lump_label: string;
  work: number;
  reimbursed: number;
}

export interface MoneyRules {
  stale_days: number;
  floor: number;
  steps: Array<[string, number]>;
  dip: number;
  dip_window: string;
  order: string;
  rank_month: string;
  check: number;
}

export interface MoneyToday {
  debt: number;
  cards: number;
  fixed: number;
  cash: number;
}

export interface MoneyPrice {
  price: number;
  date: string;
}

export interface MoneySpendOption {
  key: string;
  label: string;
  interest: number;
  daily_cash: number;
  net: number;
  vs: number;
  free: string | null;
  apple_clear: string | null;
  under: Array<[string, number]>;
  minimums: number;
}

export interface MoneySpendBlock {
  plan: {
    from: string;
    started: boolean;
    to: string | null;
    moved: string[];
    store: number;
    own: Array<[string, number]>;
    apple_first: boolean;
    debit: number;
  };
  apple: Array<[string, number, number]>;
  own: Array<[string, Array<[string, number, number]>]>;
  options: MoneySpendOption[];
  limit: number | null;
  peaks: Array<[string, number, number]>;
  daily_cash: number;
  store_rate: number;
  card_able: { share: number; monthly: number };
}

export interface MoneyHoldBlock {
  card: string;
  to: string;
  until: string;
  why: string;
  months: Array<[string, number, number, number | null]>;
  over: number;
  to_rate: number;
  to_limit: number | null;
  to_start: number;
  to_peak: number;
  to_clear: string | null;
}

export interface MoneyServiceBlock {
  months: Array<[string, number, number, number]>; // [ym, total, loans, cards]
  steps: Array<[string, number, Array<[string, number, string]>]>;
  rule: { floor: number; pct: number };
  by: Array<{ name: string; kind: string; payment: number | null; dues: number[] }>;
  with_vest: Array<Array<[string, number, string]>>;
  installments: number[];
  installments_on: string | null;
}

export interface MoneyCushionOption {
  key: string;
  plan: boolean;
  label: string;
  from: string | null;
  goal: number;
  why: string;
  interest: number;
  vs: number;
  free: string | null;
  marches: Array<[string, number, number]>;
  lows: Array<[string, number]>;
  now: { cash: number; mins: number; bare: number; planned: number };
  runway: Array<[string, number, number, number, number]>; // [ym, cash, mins, bare, planned]
}

export interface MoneyCushionBlock {
  options: MoneyCushionOption[];
  bare: {
    monthly: number;
    measured: number;
    window: string;
    items: Array<[string, number]>;
  };
  planned: number;
  floor: number;
  to: string;
}

export interface MoneyStockRun {
  price: number;
  free: string | null;
  interest: number;
  debt: number[];
  low: number[];
  state: number[]; // 0=ok, 1=min, 2=under, 3=short
  cleared: Record<string, string | null>;
  to_debt: Array<[string, number]>;
}

export interface MoneyStockBlock {
  now: number;
  date: string;
  step: number;
  months: string[];
  flips: Array<[number, string | null, string | null]>;
  runs: MoneyStockRun[];
}

export interface MoneyInputsBlock {
  pay?: number;
  pay_from?: string;
  growth?: number;
  inflation?: number;
  bonus?: number;
  everyday?: number;
  trip?: number;
  christmas?: number;
  house?: number;
  bills?: number;
  net_fraction?: number;
  kim?: {
    net_share: number;
    steps: Array<{ from: string; role: string; gross: number; monthly: number }>;
  };
  kim_loans?: {
    now: number;
    total: number;
    rate: number;
    repay_from: string;
    payment: number;
    refunds: Array<[string, number]>;
  };
}

export interface MoneyAccuracyScore {
  month: string;
  forecast_as_of: string;
  actual_as_of: string;
  pred_debt: number;
  actual_debt: number;
  debt_diff: number;
  pred_cash: number;
  actual_cash: number;
  cash_diff: number;
  net_diff: number;
}

export interface MoneyAccuracyHorizon {
  months: number;
  label: string;
  unlocks: string;
  count: number;
  median_debt_err: number | null;
  median_cash_err: number | null;
  latest: MoneyAccuracyScore | null;
}

export interface MoneyAccuracyMonth extends MoneyAccuracyScore {
  lead_days: number;
  pred_price?: number | null;
  actual_price?: number | null;
  pred_free?: string | null;
  actual_free?: string | null;
}

export interface MoneyAccuracyBlock {
  first_as_of: string | null;
  latest_as_of: string | null;
  days_tracked: number;
  free_first: string | null;
  free_now: string | null;
  free_shift_months: number | null;
  horizons: MoneyAccuracyHorizon[];
  months: MoneyAccuracyMonth[];
}

export type MoneyAlertRuleKey =
  | "cashDip"
  | "vestAction"
  | "promoExpiry"
  | "appleStale"
  | "dataHealth";

export interface MoneyAlertConfig {
  enabled: boolean;
  quietUntilHour: number;
  cashDipThreshold: number;
  rules: Record<MoneyAlertRuleKey, boolean>;
}

export interface MoneyAlertCondition {
  key: string;
  rule: MoneyAlertRuleKey;
  title: string;
  body: string;
  short: string;
  url: string;
  fp: string;
  value?: number;
  recovery?: boolean;
}

export interface MoneyAlertLogEntry {
  at: string;
  status: "sent" | "no-subscription" | "test";
  title: string;
  body: string;
  url: string;
  keys: string[];
}

export interface MoneyAlertsPayload {
  config: MoneyAlertConfig;
  subscribed: boolean;
  active: MoneyAlertCondition[];
  log: MoneyAlertLogEntry[];
  now: string;
}

export interface MoneyCollegeKid {
  label: string;
  born: string;
  start_year: number;
  end_year: number;
  total_cost: number;
  from_529: number;
  from_cash: number;
  contributions: number;
  growth: number;
  utah_credit: number;
  peak_529: number;
  end_529: number;
}

export interface MoneyCollegeYear {
  year: number;
  kids_in_school: number;
  billed: number;
  contrib: number;
  from_529: number;
  from_cash: number;
  total_from_fidelity: number;
  utah_credit: number;
  bal_529: number;
}

export interface MoneyCollegeTier {
  label: string;
  annual_cost: number;
  base: boolean;
  total_cost: number;
  from_529: number;
  from_cash: number;
  contributions?: number;
  growth?: number;
  total_from_fidelity: number;
  peak_year_outflow: number;
  utah_credit: number;
  kids?: MoneyCollegeKid[];
  years?: MoneyCollegeYear[];
}

export interface MoneyCollegeTotals {
  total_cost: number;
  from_529: number;
  from_cash: number;
  contributions: number;
  growth: number;
  utah_credit: number;
  total_from_fidelity: number;
}

export interface MoneyCollegeBlock {
  start_from: string;
  end_year: number;
  annual_cost: number;
  tuition_inflation: number;
  return_rate: number;
  my529_cap: number;
  utah_credit_rate: number;
  horizon_cash_with: number;
  horizon_cash_without: number;
  horizon_outflow: number;
  horizon_529_balance: number;
  without_cash?: Array<[string, number]>;
  kids: MoneyCollegeKid[];
  years: MoneyCollegeYear[];
  totals: MoneyCollegeTotals;
  tiers: MoneyCollegeTier[];
}

export type MoneyVestRole = "debt" | "cushion" | "cash";

export interface MoneyVestGrant {
  id: string;
  tier: "awarded" | "projected" | string;
  grant_date: string;
  units: number;
  remaining_shares: number;
  remaining_tranches: number;
  last_vest: string;
}

export interface MoneyVestItem {
  date: string;
  cash: string;
  pay: string;
  grant: string;
  tier: "awarded" | "projected" | string;
  shares: number;
  gross: number;
  net: number;
  role: MoneyVestRole;
}

export interface MoneyVestsBlock {
  price: number;
  net_fraction: number;
  awarded_shares: number;
  projected_shares: number;
  grants: MoneyVestGrant[];
  items: MoneyVestItem[];
}

export interface MoneyReadModel {
  v: 1;
  as_of: string;
  generated: string;
  pulled?: string;
  full_pull?: string;
  horizon: string;
  path_from?: string;
  free: string | null;
  after?: string;
  unlinked?: number;
  today: MoneyToday;
  checking?: MoneyChecking;
  price?: MoneyPrice;
  rules?: MoneyRules;
  month?: MoneyMonthProgress;
  months: MoneyMonthRow[];
  days: MoneyDays;
  debts: MoneyDebt[];
  payments?: MoneyPayment[];
  pending?: MoneyPendingItem[];
  scenarios: MoneyScenario[];
  years: MoneyYearRow[];
  events: MoneyEvent[];
  spend?: MoneySpendBlock | null;
  hold?: MoneyHoldBlock | null;
  service?: MoneyServiceBlock | null;
  cushion?: MoneyCushionBlock | null;
  stock?: MoneyStockBlock | null;
  inputs?: MoneyInputsBlock;
  notes?: string[];
  check?: MoneyCheckSummary;
  history?: Array<{ as_of: string; debt: number; cash: number; free: string | null }>;
  first?: { as_of: string; months: Array<[string, number, ...unknown[]]> } | null;
  accuracy?: MoneyAccuracyBlock | null;
  college?: MoneyCollegeBlock | null;
  vests?: MoneyVestsBlock | null;
}

export interface StoredMoneyModel {
  asOf: string;
  generatedAt: string;
  contentHash: string;
  pushedAt: string;
  model: MoneyReadModel;
}

export interface LiveMonarchOverlay {
  connected: boolean;
  needsReconnect?: boolean;
  readAt?: string;
  cached?: boolean;
  error?: string;
  checkingBalance?: number | null;
  debtTotal?: number | null;
  /** Map from debt id_hash -> live balance (with 0% device installments removed). */
  debtByHash?: Record<string, number>;
  /** Map from account id_hash -> normalized ISO last_synced_at timestamp. */
  syncedByHash?: Record<string, string>;
  missingDebts?: number;
}

export interface MonarchConnectionStatus {
  connected: boolean;
  scope: string | null;
  expiresAt: string | null;
  obtainedAt: string | null;
  hasRefreshToken: boolean;
}

export interface NtraQuote {
  symbol: string;
  price: number;
  currency: string;
  /** ISO time of the quote (the last trade it reflects). */
  at: string;
  /** ISO time it was read. */
  fetched: string;
  source: "Yahoo Finance" | "Stooq";
}
