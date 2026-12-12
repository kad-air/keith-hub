import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { allow, clientAddress } from "@/lib/christmas/rateLimit";
import { getDb } from "@/lib/db";
import { COACH_DAILY_CAP_DEFAULT, COACH_MODEL, COACH_SYSTEM, coachPrompt, takeCoachAllowance } from "@/lib/scale-hero/coach";
import { scoreImprov } from "@/lib/scale-hero/improv";
import { validateImprovRun } from "@/lib/scale-hero/store";

export const dynamic = "force-dynamic";

const DAILY_CAP = Number(process.env.SCALE_HERO_COACH_DAILY_CAP) || COACH_DAILY_CAP_DEFAULT;

/**
 * The AI coach: an improvised run's NOTE LOG (never audio) and the
 * progression go to Claude, which answers with a few sentences of feedback.
 * The scores in the prompt are recomputed here from the log. Rate-limited per
 * device (a burst, then an hour) and capped per day for everyone.
 */
export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    return NextResponse.json({ error: "The coach needs ANTHROPIC_API_KEY on the hub." }, { status: 503 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const v = validateImprovRun(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  if (v.run.notes.length < 4) return NextResponse.json({ error: "Play a few more notes first." }, { status: 400 });

  const limit = allow(`scale-hero-coach:${clientAddress(req.headers)}`, [
    [3, 60_000],
    [20, 3_600_000],
  ]);
  if (!limit.ok)
    return NextResponse.json(
      { error: `The coach needs a breather; try again in ${limit.retryAfterSec} s.` },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSec) } },
    );
  if (!takeCoachAllowance(getDb(), DAILY_CAP))
    return NextResponse.json({ error: "That's the coach's limit for today." }, { status: 429 });

  const result = scoreImprov(v.run.spec, v.run.notes);
  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: COACH_MODEL,
      max_tokens: 2000,
      output_config: { effort: "low" },
      system: COACH_SYSTEM,
      messages: [{ role: "user", content: coachPrompt(v.run.spec, v.run.notes, result) }],
    });
    if (response.stop_reason === "refusal") return NextResponse.json({ error: "The coach declined that one." }, { status: 502 });
    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!text) return NextResponse.json({ error: "The coach had nothing to say." }, { status: 502 });
    return NextResponse.json({ text, score: result.score });
  } catch (e) {
    console.error("[api/scale-hero coach]", e);
    return NextResponse.json({ error: "Couldn't reach the coach." }, { status: 502 });
  }
}
