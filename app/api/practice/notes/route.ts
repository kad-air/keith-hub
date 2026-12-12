import { NextResponse } from "next/server";
import { getNoteQuiz, resetNoteQuizStats, saveNoteQuiz } from "@/lib/practice/noteQuizStore";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getNoteQuiz());
}

/** Body `{ stats?, settings? }`: stats are merged per cell, settings replaced. */
export async function PUT(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Body must be an object" }, { status: 400 });
  }
  return NextResponse.json(saveNoteQuiz(body as { stats?: unknown; settings?: unknown }));
}

/** Reset progress. */
export async function DELETE() {
  return NextResponse.json(resetNoteQuizStats());
}
