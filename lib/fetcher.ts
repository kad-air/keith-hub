import Parser from "rss-parser";
import type Database from "better-sqlite3";
import { getConfig, invalidateConfig, type SourceConfig } from "@/lib/config";
import { fetchBlueskySource } from "@/lib/bluesky";
import { loadDismissedKeys, pruneExpiredUnread } from "@/lib/queries";

const RSS_FETCH_TIMEOUT_MS = 10_000;

const parser = new Parser();

// Sanitize bare & characters in XML that aren't part of valid entities.
// Some feeds (e.g. AllMusic) contain unescaped ampersands that cause strict
// XML parsers to reject the entire document.
function sanitizeXml(xml: string): string {
  return xml.replace(/&(?!(?:#x[0-9a-fA-F]+|#\d+|[a-zA-Z]\w*);)/g, "&amp;");
}

// ── Source-specific title rewriters ────────────────────────────────────────
//
// Pitchfork publishes album reviews whose <title> is the album name only.
// We rewrite to "Artist - Album" so the music feed reads cleanly. The
// rewriter returns null if it can't extract — leaves the original in place.

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    // Strip quotes/apostrophes BEFORE the alnum replace, otherwise they
    // become hyphens. Pitchfork drops them entirely: "Wak'a" → "waka",
    // not "wak-a". Covers ASCII and the common Unicode curly forms.
    .replace(/['"\u2018\u2019\u201C\u201D\u201A\u201E\u2032\u2035]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function deslugify(slug: string): string {
  // "the-new-pornographers" → "The New Pornographers". Naive title-case is
  // good enough — common articles like "the", "of" etc. still get
  // capitalized but that's fine for a personal feed.
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

// Pitchfork: title is the album name, URL slug is "{artist-slug}-{album-slug}".
// We slugify the title and look for it at the end of the URL slug, then
// derive the artist from what's before. Loses some characters (& → space,
// diacritics → ascii) but the result is recognizable.
//
// Pitchfork sometimes adds suffixes to the URL slug that aren't in the
// title (e.g. title "Wak'a" → URL .../los-thuthanaka-waka-ep/). And
// sometimes the title has a suffix that the URL doesn't. We try a handful
// of plausible album-slug variants and use the first one that matches.
function rewritePitchforkAlbumTitle(rawTitle: string, url: string): string | null {
  const slugMatch = url.match(/\/reviews\/albums\/([^/]+)\/?$/);
  if (!slugMatch) return null;
  const fullSlug = slugMatch[1];
  const baseSlug = slugify(rawTitle);
  if (!baseSlug) return null;

  // Suffixes Pitchfork sometimes adds to or strips from album slugs.
  const SUFFIXES = ["ep", "lp", "album", "deluxe", "edition", "mixtape"];

  const candidates = new Set<string>();
  candidates.add(baseSlug);
  for (const suf of SUFFIXES) {
    candidates.add(`${baseSlug}-${suf}`);
    if (baseSlug.endsWith(`-${suf}`)) {
      candidates.add(baseSlug.slice(0, -suf.length - 1));
    }
  }

  // Prefer the longest candidate that matches (so we don't accidentally
  // match a short word inside a longer artist slug).
  const matches = Array.from(candidates)
    .filter((c) => c.length > 0 && fullSlug.endsWith(c))
    .sort((a, b) => b.length - a.length);

  for (const candidate of matches) {
    const artistSlug = fullSlug
      .slice(0, fullSlug.length - candidate.length)
      .replace(/-+$/, "");
    if (artistSlug) {
      return `${deslugify(artistSlug)} - ${rawTitle}`;
    }
  }

  return null;
}

interface ItemRow {
  id: string;
  source_id: string;
  external_id: string;
  title: string | null;
  body_excerpt: string | null;
  author: string | null;
  url: string;
  image_url: string | null;
  published_at: string;
  fetched_at: string;
  metadata: string | null;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, "").trim().slice(0, 300);
}

// Single-pass HTML entity decoder. Handles numeric (&#39;, &#x27;) and the
// named entities that actually show up in RSS feeds. Some sources (notably
// The Verge) XML-escape apostrophes inside <title> as &#8217; — rss-parser
// hands those through verbatim, so we decode here. Single-pass means
// `&amp;lt;` correctly stays `&lt;` instead of cascading to `<`.
function decodeEntities(text: string): string {
  if (!text) return text;
  return text.replace(
    /&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z]+));/g,
    (match, hex, dec, name) => {
      if (hex !== undefined) {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      if (dec !== undefined) {
        const code = parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      switch (name) {
        case "amp":  return "&";
        case "lt":   return "<";
        case "gt":   return ">";
        case "quot": return '"';
        case "apos": return "'";
        case "nbsp": return " ";
        default:     return match;
      }
    }
  );
}

function toIsoString(date: string | Date | undefined): string {
  if (!date) return new Date().toISOString();
  try {
    return new Date(date).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

// AllMusic's /rss/newreleases ships ONE item per week — a newsletter whose
// <description> is an HTML <ul> of editor's-pick album rows. We expand each
// <li> into its own ItemRow so the user gets one card per album. The
// per-<li> shape is reliably:
//
//   <li>
//     <a href=".../artist/...">Artist</a> - <a href=".../album/...">Album</a>
//     <br>
//     Editor's note about the album.
//   </li>
//
// A trailing meta <li> ("Here are our editors' picks for this week...") has
// no /album/ link and is skipped.
//
// external_id is namespaced as `newsletter#<albumUrl>#<weekDate>` for two
// reasons: (1) it can never collide with rows left over from the legacy
// /rss/all "Album of the Day" ingest, whose external_ids were the bare
// album URL; (2) if the same album appears in two consecutive newsletters,
// each becomes its own row so a previous dismiss doesn't suppress it.
function parseAllMusicNewsletter(
  newsletterItem: { content?: string; description?: string; pubDate?: string; isoDate?: string },
  fetchedAt: string,
): ItemRow[] {
  const html = newsletterItem.content || newsletterItem.description || "";
  if (!html) return [];

  const publishedAt = toIsoString(newsletterItem.pubDate || newsletterItem.isoDate);
  const weekDate = publishedAt.slice(0, 10);

  const rows: ItemRow[] = [];
  const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
  for (const match of Array.from(html.matchAll(liRegex))) {
    const li = match[1];
    const [heading, ...descParts] = li.split(/<br\s*\/?>/i);

    const artistMatch = heading.match(
      /<a[^>]+href="[^"]*\/artist\/[^"]+"[^>]*>([^<]+)<\/a>/i,
    );
    const albumMatch = heading.match(
      /<a[^>]+href="([^"]*\/album\/[^"]+)"[^>]*>([^<]+)<\/a>/i,
    );
    if (!artistMatch || !albumMatch) continue;

    const artist = decodeEntities(artistMatch[1].trim());
    const albumUrl = albumMatch[1];
    const album = decodeEntities(albumMatch[2].trim());
    const description = descParts.length
      ? decodeEntities(stripHtml(descParts.join(" "))).trim()
      : "";

    rows.push({
      id: crypto.randomUUID(),
      source_id: "allmusic",
      external_id: `newsletter#${albumUrl}#${weekDate}`,
      title: `${artist} - ${album}`,
      body_excerpt: description || null,
      author: null,
      url: albumUrl,
      image_url: null,
      published_at: publishedAt,
      fetched_at: fetchedAt,
      metadata: null,
    });
  }
  return rows;
}

export async function fetchRssSource(
  source: SourceConfig,
  db: Database.Database
): Promise<number> {
  if (!source.url) {
    console.error(`[fetcher] Source ${source.id} has no URL, skipping`);
    return 0;
  }

  console.log(`[fetcher] Fetching ${source.name} (${source.url})`);

  let feed;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RSS_FETCH_TIMEOUT_MS);
    let raw: string;
    try {
      const res = await fetch(source.url, {
        signal: controller.signal,
        headers: { "User-Agent": "TheFeed/0.1 (personal RSS reader)" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      raw = await res.text();
    } finally {
      clearTimeout(timer);
    }
    feed = await parser.parseString(sanitizeXml(raw));
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? `Request timed out after ${RSS_FETCH_TIMEOUT_MS}ms`
          : err.message
        : String(err);
    console.error(`[fetcher] Failed to fetch ${source.name}:`, message);
    recordSourceError(db, source.id, message);
    return 0;
  }

  const now = new Date().toISOString();
  let insertedCount = 0;

  // ON CONFLICT DO UPDATE on the content fields (mirrors the bluesky fetcher
  // pattern) so a code change to a title rewriter or extractor backfills
  // existing rows on the next poll instead of only affecting brand-new items.
  // Per-item state lives in item_state and is untouched by an items upsert.
  const insertItem = db.prepare(`
    INSERT INTO items
      (id, source_id, external_id, title, body_excerpt, author, url, image_url, published_at, fetched_at, metadata)
    VALUES
      (@id, @source_id, @external_id, @title, @body_excerpt, @author, @url, @image_url, @published_at, @fetched_at, @metadata)
    ON CONFLICT(source_id, external_id) DO UPDATE SET
      title = excluded.title,
      body_excerpt = excluded.body_excerpt,
      image_url = excluded.image_url,
      metadata = excluded.metadata
  `);

  const updateSource = db.prepare(`
    UPDATE sources SET last_fetched_at = @last_fetched_at, last_error = NULL WHERE id = @id
  `);

  // Pre-check existence so we can count NEW posts accurately. With ON
  // CONFLICT DO UPDATE, statement.changes returns 1 for both inserts and
  // updates and there's no way to tell them apart from the result alone.
  const existsStmt = db.prepare(
    "SELECT 1 FROM items WHERE source_id = ? AND external_id = ?"
  );
  const insertMany = db.transaction((rows: ItemRow[]) => {
    for (const row of rows) {
      const exists = existsStmt.get(row.source_id, row.external_id);
      insertItem.run(row);
      if (!exists) insertedCount++;
    }
  });

  const isPodcast = source.type === "podcast";
  // Feed-level artwork: rss-parser exposes itunes namespace under feed.itunes
  const feedItunes = (feed as Record<string, unknown>).itunes as Record<string, unknown> | undefined;
  const feedArtworkUrl = (feedItunes?.image as string) || null;

  const itemsToInsert: ItemRow[] = (feed.items || []).flatMap((rawItem) => {
    // rss-parser's Item type fights us once we touch fields by name — every
    // standard field becomes typed too narrowly. Cast to any for ergonomic
    // access to both standard and custom fields, defended by the explicit
    // string|null on the row shape itself.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const item = rawItem as any;

    // AllMusic ships a single weekly newsletter item; expand it into one
    // row per editor's-pick album. See parseAllMusicNewsletter for the
    // shape and the external_id namespacing rationale.
    if (source.id === "allmusic") {
      return parseAllMusicNewsletter(item, now);
    }

    const ext = item;
    const itunes = (ext.itunes as Record<string, unknown>) || {};

    const rawContent =
      item.content ||
      (ext["content:encoded"] as string) ||
      item.summary ||
      (itunes.summary as string) ||
      "";
    const bodyExcerpt = decodeEntities(stripHtml(rawContent));
    const externalId = String(item.guid || item.id || item.link || "");

    // Podcast image: item itunes.image > feed itunes.image (no enclosure fallback — that's audio)
    const imageUrl = (itunes.image as string) || feedArtworkUrl || null;

    // Audio URL
    const audioUrl =
      item.enclosure?.type?.startsWith("audio") ? item.enclosure.url : null;

    const metadata = isPodcast
      ? JSON.stringify({
          show_name: feed.title || source.name,
          duration: (itunes.duration as string) || null,
          audio_url: audioUrl,
          artwork_url: imageUrl,
          apple_id: source.apple_id || null,
        })
      : null;

    // Source-specific title rewrites for music album reviews. Pitchfork's
    // album review <title> is the album name only; we rewrite to "Artist -
    // Album" when the URL matches the album review pattern.
    const url: string = (item.link as string) || source.url || "";
    let title: string | null = (item.title as string) || null;
    if (title) title = decodeEntities(title);
    if (source.id === "pitchfork-reviews" && url.includes("/reviews/albums/") && title) {
      title = rewritePitchforkAlbumTitle(title, url) ?? title;
    }

    return [{
      id: crypto.randomUUID(),
      source_id: source.id,
      external_id: externalId,
      title,
      body_excerpt: bodyExcerpt || null,
      author: (item.creator || item.author || null) as string | null,
      url,
      image_url: imageUrl,
      published_at: toIsoString(item.pubDate || item.isoDate),
      fetched_at: now,
      metadata,
    }];
  });

  // Tombstoned keys are items the user dismissed and retention has since
  // hard-deleted. This feed still carries them (or they wouldn't be in the
  // list), and without this they'd come straight back as brand-new unread
  // rows — see the retention step of pruneExpiredUnread.
  const dismissed = loadDismissedKeys(db, source.id);
  insertMany(itemsToInsert.filter((row) => !dismissed.has(row.external_id)));

  updateSource.run({ last_fetched_at: now, id: source.id });

  console.log(
    `[fetcher] ${source.name}: inserted ${insertedCount} new items`
  );
  return insertedCount;
}

// ── Cross-source dedup ──────────────────────────────────────────────────────
//
// The same piece can arrive through two sources. Two cases we know about:
//
// 1. Verge reviews. verge-full (category reading) and verge-reviews
//    (tech_review) overlap: a review is in both, and the review copy wins
//    because tech_review carries the higher priority. The review copy can
//    also arrive LATER than the full-feed copy (the reviews feed is a tag,
//    applied when the desk gets to it), by which time the full-feed row may
//    already have been dismissed, saved or opened.
// 2. Vergecast episodes. The Verge posts every episode as an article under
//    /podcast/ in the full feed, and the same episode arrives through the
//    vergecast podcast source. The podcast row wins — it is the one that
//    opens in Apple Podcasts.
//
// 🔴 Whatever the user already did to the losing row MOVES to the winner
// before the loser is deleted. The first version deleted the full-feed row
// AND its item_state, so a review dismissed in Reading came back unread in
// Tech Review the moment it was tagged (and a saved one vanished from
// /saved). read_at/saved_at/consumed_at/notes are copied wherever the winner
// has none; the winner's own state is never downgraded. A full-feed twin
// that was dismissed so long ago that retention already tombstoned it still
// counts: the review copy is born read.
//
// 🔴 Matching is by WordPress post id, not by URL. Both Verge feeds carry
// the post id in the guid (`https://www.theverge.com/?p=990658`) and in the
// link path (`/tech/990658/slug`); the section prefix and the slug can be
// edited after publication, and the items upsert never rewrites `url`, so
// exact-URL matching (the first version) missed exactly the rows that had
// been touched.
//
// Self-healing: runs every crawl, only when both sources of a pair are in
// the config. Exported so the build gate can drive the real thing.

export function vergePostId(row: { external_id: string | null; url: string }): string | null {
  const g = row.external_id ?? "";
  const fromGuid = g.match(/[?&]p=(\d+)/) ?? g.match(/\/(\d{5,})(?:\/|$)/);
  if (fromGuid) return fromGuid[1];
  const fromUrl = row.url.match(/\/(\d{5,})\//);
  return fromUrl ? fromUrl[1] : null;
}

interface DedupRow {
  id: string;
  external_id: string | null;
  url: string;
  title: string | null;
}

const normTitle = (t: string | null): string => (t ?? "").trim().toLowerCase();

export function dedupCrossSourceDuplicates(
  db: Database.Database,
  config: { sources: Array<{ id: string; type: string }> }
): { reviews: number; podcasts: number } {
  const has = (id: string) => config.sources.some((s) => s.id === id);
  const podcastSourceIds = config.sources
    .filter((s) => s.type === "podcast")
    .map((s) => s.id);

  const rowsFor = (sourceId: string): DedupRow[] =>
    db
      .prepare(`SELECT id, external_id, url, title FROM items WHERE source_id = ?`)
      .all(sourceId) as DedupRow[];

  // Copy the loser's state onto the winner (winner's own values win), then
  // drop the loser. One statement per step, all inside one transaction.
  const carryState = db.prepare(`
    INSERT INTO item_state (item_id, read_at, saved_at, consumed_at, notes)
    SELECT ?, read_at, saved_at, consumed_at, notes FROM item_state WHERE item_id = ?
    ON CONFLICT(item_id) DO UPDATE SET
      read_at = COALESCE(item_state.read_at, excluded.read_at),
      saved_at = COALESCE(item_state.saved_at, excluded.saved_at),
      consumed_at = COALESCE(item_state.consumed_at, excluded.consumed_at),
      notes = COALESCE(item_state.notes, excluded.notes)
  `);
  const deleteState = db.prepare(`DELETE FROM item_state WHERE item_id = ?`);
  const deleteItem = db.prepare(`DELETE FROM items WHERE id = ?`);
  const bornRead = db.prepare(`
    INSERT INTO item_state (item_id, read_at) VALUES (?, ?)
    ON CONFLICT(item_id) DO UPDATE SET read_at = COALESCE(item_state.read_at, excluded.read_at)
  `);
  // The loser's key is tombstoned as 'folded' so the feed that still carries
  // it (the full feed, for ~2 days) doesn't re-insert it — and re-count it as
  // a new item — on every crawl until it ages out.
  const tombstoneFolded = db.prepare(`
    INSERT INTO dismissed_keys (source_id, external_id, dismissed_at, reason)
    VALUES (?, ?, ?, 'folded')
    ON CONFLICT(source_id, external_id) DO NOTHING
  `);
  const resolve = db.transaction(
    (pairs: Array<{ winner: string; loser: DedupRow; loserSource: string }>) => {
      const now = new Date().toISOString();
      for (const { winner, loser, loserSource } of pairs) {
        carryState.run(winner, loser.id);
        deleteState.run(loser.id);
        deleteItem.run(loser.id);
        if (loser.external_id) tombstoneFolded.run(loserSource, loser.external_id, now);
      }
    }
  );

  let reviews = 0;
  let podcasts = 0;

  if (has("verge-full") && has("verge-reviews")) {
    const reviewByPost = new Map<string, DedupRow>();
    for (const r of rowsFor("verge-reviews")) {
      const pid = vergePostId(r);
      if (pid) reviewByPost.set(pid, r);
    }
    const pairs: Array<{ winner: string; loser: DedupRow; loserSource: string }> = [];
    for (const f of rowsFor("verge-full")) {
      const pid = vergePostId(f);
      const winner = pid ? reviewByPost.get(pid) : undefined;
      if (winner) pairs.push({ winner: winner.id, loser: f, loserSource: "verge-full" });
    }
    resolve(pairs);
    reviews = pairs.length;

    // A review whose full-feed twin was dismissed long enough ago to have
    // been tombstoned: inherit the dismissal instead of surfacing it again.
    const fullTombstones = loadDismissedKeys(db, "verge-full", "dismissed");
    if (fullTombstones.size > 0) {
      const now = new Date().toISOString();
      const inherit = db.transaction((rows: DedupRow[]) => {
        for (const r of rows) {
          if (r.external_id && fullTombstones.has(r.external_id)) bornRead.run(r.id, now);
        }
      });
      inherit(rowsFor("verge-reviews"));
    }
  }

  if (has("verge-full") && podcastSourceIds.length > 0) {
    const placeholders = podcastSourceIds.map(() => "?").join(",");
    const episodeByTitle = new Map<string, DedupRow>();
    for (const r of db
      .prepare(`SELECT id, external_id, url, title FROM items WHERE source_id IN (${placeholders})`)
      .all(...podcastSourceIds) as DedupRow[]) {
      const t = normTitle(r.title);
      if (t) episodeByTitle.set(t, r);
    }
    const pairs: Array<{ winner: string; loser: DedupRow; loserSource: string }> = [];
    for (const f of rowsFor("verge-full")) {
      if (!/\/podcast\//.test(f.url)) continue;
      const winner = episodeByTitle.get(normTitle(f.title));
      if (winner) pairs.push({ winner: winner.id, loser: f, loserSource: "verge-full" });
    }
    resolve(pairs);
    podcasts = pairs.length;
  }

  if (reviews + podcasts > 0) {
    console.log(
      `[fetcher] cross-source dedup: ${reviews} full-feed review(s) folded into verge-reviews, ${podcasts} episode article(s) folded into podcasts`
    );
  }
  return { reviews, podcasts };
}

// Record a fetch failure on the source row. NULL last_error = healthy; the
// Tune sources roster reads this for the per-source health indicator.
// last_fetched_at is deliberately left alone so it keeps meaning "last
// successful fetch" — the due-check below retries failed sources every cycle.
function recordSourceError(db: Database.Database, sourceId: string, message: string): void {
  db.prepare(`UPDATE sources SET last_error = ? WHERE id = ?`).run(
    message.slice(0, 500),
    sourceId
  );
}

// Per-source poll frequency. A source with poll_interval_minutes set is only
// fetched when at least that much time has passed since its last SUCCESSFUL
// fetch (failures retry every cycle). Unset = fetched every crawl, which was
// the historical behavior — the config field existed but was never honored.
// The 30s slack keeps an interval equal to the poller's own cadence from
// skipping every other cycle to timer drift.
function isSourceDue(
  source: SourceConfig,
  lastFetchedAt: string | null | undefined,
  hasError: boolean
): boolean {
  if (!source.poll_interval_minutes || hasError || !lastFetchedAt) return true;
  const elapsed = Date.now() - Date.parse(lastFetchedAt);
  if (!Number.isFinite(elapsed)) return true;
  return elapsed >= source.poll_interval_minutes * 60_000 - 30_000;
}

// Per-crawl breakdown of new rows. `rss` covers rss + podcast sources —
// everything that actually grows the main feed. Bluesky is reported
// separately because its All-view contribution is derived from the RSS
// total, so a bsky-only crawl shouldn't read as "new items" to the user.
export interface FetchSummary {
  total: number;
  rss: number;
  bluesky: number;
}

// Shared in-flight guard. The poller, visibility-change silent refresh, and
// manual refresh all ultimately call fetchAllSources; without this, they
// stack up as parallel crawls whose responses can land out of order and
// overwrite each other in the client. Instead, every caller now awaits
// the same in-flight promise — one real crawl at a time.
let fetchAllSourcesInFlight: Promise<FetchSummary> | null = null;

export function fetchAllSources(db: Database.Database): Promise<FetchSummary> {
  if (fetchAllSourcesInFlight) return fetchAllSourcesInFlight;
  fetchAllSourcesInFlight = fetchAllSourcesImpl(db).finally(() => {
    fetchAllSourcesInFlight = null;
  });
  return fetchAllSourcesInFlight;
}

async function fetchAllSourcesImpl(db: Database.Database): Promise<FetchSummary> {
  invalidateConfig(); // Re-read the live config (DB copy or feeds.yml) every cycle
  const config = getConfig();

  // Sync sources table with config
  const upsertSource = db.prepare(`
    INSERT INTO sources (id, name, type, category)
    VALUES (@id, @name, @type, @category)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      type = excluded.type,
      category = excluded.category
  `);

  const configIds = config.sources.map((s) => s.id);
  const placeholders = configIds.map(() => "?").join(",");

  const syncSources = db.transaction(() => {
    // Upsert sources from config
    for (const source of config.sources) {
      upsertSource.run({
        id: source.id,
        name: source.name,
        type: source.type,
        category: source.category,
      });
    }
    // Remove sources (and their items) no longer in config
    db.prepare(`DELETE FROM item_state WHERE item_id IN (SELECT id FROM items WHERE source_id NOT IN (${placeholders}))`).run(...configIds);
    db.prepare(`DELETE FROM items WHERE source_id NOT IN (${placeholders})`).run(...configIds);
    db.prepare(`DELETE FROM sources WHERE id NOT IN (${placeholders})`).run(...configIds);
    db.prepare(`DELETE FROM dismissed_keys WHERE source_id NOT IN (${placeholders})`).run(...configIds);
  });

  syncSources();

  let rssFetched = 0;
  let blueskyFetched = 0;

  // Paused sources are skipped entirely (items kept — they're still in
  // config, so the removed-source prune above leaves them alone). Sources
  // with a poll_interval_minutes longer than the crawl cadence are skipped
  // until due.
  const sourceRows = new Map(
    (
      db.prepare(`SELECT id, last_fetched_at, last_error FROM sources`).all() as Array<{
        id: string;
        last_fetched_at: string | null;
        last_error: string | null;
      }>
    ).map((r) => [r.id, r])
  );
  const shouldFetch = (s: SourceConfig): boolean => {
    if (s.paused) return false;
    const row = sourceRows.get(s.id);
    return isSourceDue(s, row?.last_fetched_at, Boolean(row?.last_error));
  };

  const rssSources = config.sources.filter(
    (s) => (s.type === "rss" || s.type === "podcast") && shouldFetch(s)
  );
  for (const source of rssSources) {
    const count = await fetchRssSource(source, db);
    rssFetched += count;
  }

  dedupCrossSourceDuplicates(db, config);

  const blueskySources = config.sources.filter(
    (s) => s.type === "bluesky" && shouldFetch(s)
  );
  for (const source of blueskySources) {
    const count = await fetchBlueskySource(source, db);
    blueskyFetched += count;
  }

  // Enforce per-category unread caps. Runs at the END of every poll cycle
  // so newly fetched items get a chance to compete for the top slots before
  // older ones get pruned. consumed_at is never set by the prune, so /read
  // history is unaffected.
  const pruned = pruneExpiredUnread(db);
  if (pruned > 0) {
    console.log(`[fetcher] pruned ${pruned} item(s) over per-category unread cap`);
  }

  // Check tracker release dates and send push notifications (once per day).
  // Imported dynamically to avoid circular deps and keep the import lightweight.
  try {
    const { checkReleaseNotifications } = await import("@/lib/release-notify");
    await checkReleaseNotifications();
  } catch (err) {
    console.error("[fetcher] Release notification check failed:", err);
  }

  // Charts: read any chord chart that has no fresh AI reading yet (the
  // existing library after the first deploy, anything edited since). Not
  // awaited, a few charts per cycle — see lib/chart-analysis.ts.
  try {
    const { backfillChartAnalyses } = await import("@/lib/chart-analysis");
    void backfillChartAnalyses().catch((err) => console.error("[fetcher] Charts AI failed:", err));
  } catch (err) {
    console.error("[fetcher] Charts AI failed:", err);
  }

  // Jobs: score any roles still waiting, settle their notifications, and look
  // for a collector that has gone quiet (lib/jobs/tick.ts). Not awaited — a
  // first run's scoring takes minutes and must not hold a feed refresh open.
  try {
    const { jobsTick } = await import("@/lib/jobs/tick");
    void jobsTick();
  } catch (err) {
    console.error("[fetcher] Jobs tick failed:", err);
  }

  // Money: check exception-only alerts (cash dip, vest days, promo expiry,
  // stale sync, data check health) respecting quiet hours (lib/money/tick.ts).
  try {
    const { moneyTick } = await import("@/lib/money/tick");
    void moneyTick();
  } catch (err) {
    console.error("[fetcher] Money tick failed:", err);
  }

  return {
    total: rssFetched + blueskyFetched,
    rss: rssFetched,
    bluesky: blueskyFetched,
  };
}

let pollingInterval: ReturnType<typeof setInterval> | null = null;

export function startPolling(db: Database.Database): void {
  const config = getConfig();
  const intervalMs = (config.app.poll_interval_minutes || 15) * 60 * 1000;

  // Fetch immediately on start
  fetchAllSources(db).catch((err) => {
    console.error("[fetcher] Initial fetch failed:", err);
  });

  // Then poll on interval
  if (pollingInterval) {
    clearInterval(pollingInterval);
  }

  pollingInterval = setInterval(() => {
    fetchAllSources(db).catch((err) => {
      console.error("[fetcher] Poll fetch failed:", err);
    });
  }, intervalMs);

  console.log(
    `[fetcher] Polling started — interval: ${config.app.poll_interval_minutes} minutes`
  );
}
