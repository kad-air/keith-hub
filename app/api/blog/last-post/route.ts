import { NextResponse } from "next/server";
import { getLastBlogPost } from "@/lib/blogLastPost";

export const dynamic = "force-dynamic";

// GET → { date, title, slug } of the newest post on keithadair.com, or { date: null } when it's
// unknown. Feeds the overdue wobble on the Feed (lib/overdue.ts).
export async function GET() {
  const post = await getLastBlogPost();
  return NextResponse.json(post ?? { date: null, title: null, slug: null });
}
