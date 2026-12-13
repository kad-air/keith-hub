// The date of Keith's newest blog post, for the overdue wobble (lib/overdue.ts). Read from the
// blog's own /last-post.json (kad-air/keithadair-site writes it at build time: {title, slug, date,
// daysSince, builtAt}, all null while nothing is live). Cached in memory for an hour; when the blog
// can't be reached the last answer is kept, and with no answer at all the Feed simply behaves.
const SOURCE = "https://keithadair.com/last-post.json";
const TTL_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 3000;

export type LastBlogPost = { date: string | null; title: string | null; slug: string | null };

let cached: { value: LastBlogPost; at: number } | null = null;
let inFlight: Promise<LastBlogPost | null> | null = null;

async function load(): Promise<LastBlogPost | null> {
  try {
    const res = await fetch(SOURCE, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as Record<string, unknown>;
    const date = typeof json.date === "string" && Number.isFinite(Date.parse(json.date)) ? json.date : null;
    const value: LastBlogPost = {
      date,
      title: typeof json.title === "string" ? json.title : null,
      slug: typeof json.slug === "string" ? json.slug : null,
    };
    cached = { value, at: Date.now() };
    return value;
  } catch (err) {
    console.warn("[blog last-post] couldn't read", SOURCE, String(err));
    return null;
  }
}

export async function getLastBlogPost(): Promise<LastBlogPost | null> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  inFlight ??= load().finally(() => (inFlight = null));
  return (await inFlight) ?? cached?.value ?? null;
}
