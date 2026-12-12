import { NextResponse } from "next/server";
import { getChart } from "@/lib/charts";
import { allow, clientAddress } from "@/lib/christmas/rateLimit";
import { analyzeChart, getChartAnalysis, hasChartAiKey } from "@/lib/chart-analysis";

export const dynamic = "force-dynamic";

/** The chart's AI reading, as stored. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const chart = getChart(params.id);
  if (!chart) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ analysis: getChartAnalysis(chart), available: hasChartAiKey() });
}

/**
 * Read the chart now. `{ force: true }` reads it again even when the stored
 * reading is fresh ("Read again"); without it a fresh reading comes straight
 * back and costs nothing. Anything that calls the model is rate-limited per
 * device and counted against the daily cap (lib/chart-analysis.ts).
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const chart = getChart(params.id);
  if (!chart) return NextResponse.json({ error: "Not found" }, { status: 404 });
  let force = false;
  try {
    force = (await req.json())?.force === true;
  } catch {
    /* empty body */
  }
  const current = getChartAnalysis(chart);
  if (!force && current.status === "ok" && !current.stale) return NextResponse.json({ analysis: current, chart });
  if (!hasChartAiKey())
    return NextResponse.json({ error: "Reading charts needs ANTHROPIC_API_KEY on the hub." }, { status: 503 });
  const limit = allow(`charts-ai:${clientAddress(req.headers)}`, [
    [4, 60_000],
    [30, 3_600_000],
  ]);
  if (!limit.ok)
    return NextResponse.json(
      { error: `Give it a moment; try again in ${limit.retryAfterSec} s.` },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSec) } },
    );
  const out = await analyzeChart(params.id, { force });
  if (out.skipped === "allowance") return NextResponse.json({ error: "That's the chart reader's limit for today." }, { status: 429 });
  return NextResponse.json({ analysis: out, chart: getChart(params.id), rewritten: !!out.rewritten });
}
