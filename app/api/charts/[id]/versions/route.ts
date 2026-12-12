import { NextResponse } from "next/server";
import { getChart } from "@/lib/charts";
import { listChartVersions, restoreChartVersion } from "@/lib/chart-analysis";

export const dynamic = "force-dynamic";

/** Earlier texts of a chart (kept whenever the house layout rewrote it). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!getChart(params.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ versions: listChartVersions(params.id) });
}

/** `{ versionId }`: put that text back. The text it replaces is kept as a version too. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  let versionId = "";
  try {
    versionId = String((await req.json())?.versionId ?? "");
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const chart = restoreChartVersion(params.id, versionId);
  if (!chart) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ chart });
}
