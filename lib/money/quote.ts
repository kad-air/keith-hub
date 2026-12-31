/**
 * NTRA's latest market price, for the /money/stock page's Reset button.
 * Ported from mac-mini-mcp-server/src/services/money-quote.ts (zero deps).
 * Yahoo Finance's chart endpoint first, Stooq's CSV fallback. 60-second in-memory cache.
 */
import type { NtraQuote } from "./types.ts";

export const QUOTE_SYMBOL = "NTRA";
const TIMEOUT_MS = 6000;
const CACHE_MS = 60_000;
const UA = "Mozilla/5.0 (compatible; quote-reader/1.0)";

export type QuoteRead = { ok: true; quote: NtraQuote } | { ok: false; text: string };
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Yahoo's v8 chart answer: meta.regularMarketPrice and regularMarketTime (unix seconds). */
export function parseYahoo(body: unknown, fetched: Date): NtraQuote | string {
  const meta = (
    body as { chart?: { result?: Array<{ meta?: Record<string, unknown> }> } }
  )?.chart?.result?.[0]?.meta;
  if (!meta) return "no chart.result[0].meta";
  const price = meta.regularMarketPrice;
  const t = meta.regularMarketTime;
  if (typeof price !== "number" || !(price > 0)) return `no price (${String(price)})`;
  if (typeof t !== "number" || !(t > 0)) return "no regularMarketTime";
  if (String(meta.symbol).toUpperCase() !== QUOTE_SYMBOL) return `answered for ${String(meta.symbol)}`;
  return {
    symbol: QUOTE_SYMBOL,
    price,
    currency: String(meta.currency || "USD"),
    at: new Date(t * 1000).toISOString(),
    fetched: fetched.toISOString(),
    source: "Yahoo Finance",
  };
}

/** Minutes east of UTC that `zone` keeps at `when` ("GMT+1" -> 60). */
export function zoneOffsetMinutes(zone: string, when: Date): number {
  const name =
    new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" })
      .formatToParts(when)
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
}

/** Stooq's CSV (f=sd2t2c, with a header): Symbol,Date,Time,Close; date and time are Warsaw time. */
export function parseStooq(csv: string, fetched: Date): NtraQuote | string {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2) return "no data row";
  const [sym, date, time, close] = lines[1].split(",");
  if ((sym || "").toUpperCase() !== `${QUOTE_SYMBOL}.US`) return `answered for ${sym}`;
  const price = Number(close);
  if (!(price > 0)) return `no price (${close})`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !/^\d{2}:\d{2}:\d{2}$/.test(time || "")) {
    return `no date/time (${date} ${time})`;
  }
  const naive = new Date(`${date}T${time}Z`);
  const at = new Date(naive.getTime() - zoneOffsetMinutes("Europe/Warsaw", naive) * 60_000);
  return {
    symbol: QUOTE_SYMBOL,
    price,
    currency: "USD",
    at: at.toISOString(),
    fetched: fetched.toISOString(),
    source: "Stooq",
  };
}

let cached: { quote: NtraQuote; until: number } | null = null;

/** For tests. */
export function clearQuoteCache(): void {
  cached = null;
}

export async function readQuote(
  fetchImpl: FetchLike = fetch,
  now: () => Date = () => new Date(),
): Promise<QuoteRead> {
  if (cached && cached.until > now().getTime()) return { ok: true, quote: cached.quote };
  const problems: string[] = [];
  const sources: Array<[string, string, (r: Response, d: Date) => Promise<NtraQuote | string>]> = [
    [
      "Yahoo Finance",
      `https://query1.finance.yahoo.com/v8/finance/chart/${QUOTE_SYMBOL}?interval=1d&range=1d`,
      async (r, d) => parseYahoo(await r.json(), d),
    ],
    [
      "Stooq",
      `https://stooq.com/q/l/?s=${QUOTE_SYMBOL.toLowerCase()}.us&f=sd2t2c&h&e=csv`,
      async (r, d) => parseStooq(await r.text(), d),
    ],
  ];
  for (const [name, url, parse] of sources) {
    try {
      const r = await fetchImpl(url, {
        headers: { "User-Agent": UA, Accept: "*/*" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!r.ok) {
        problems.push(`${name}: HTTP ${r.status}`);
        continue;
      }
      const q = await parse(r, now());
      if (typeof q === "string") {
        problems.push(`${name}: ${q}`);
        continue;
      }
      cached = { quote: q, until: now().getTime() + CACHE_MS };
      return { ok: true, quote: q };
    } catch (err) {
      problems.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return {
    ok: false,
    text: `No ${QUOTE_SYMBOL} quote right now (${problems.join("; ")}). Falling back to the morning's price.`,
  };
}
