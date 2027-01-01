# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**The Feed** — a personal content hub. Next.js 14 App Router + SQLite + Tailwind, installable as an iOS PWA. Hosted on Railway at `hub.keithadair.com`. Single user, password-protected via middleware.

Load-bearing design principles: **finite, not infinite** (no infinite scroll — you reach the end and stop), **triage, not consumption** (scan/save/dismiss here, consume in native apps), and **one config document** (everything about sources and the algorithm lives in a single YAML document — the **Tune** section at `/tune` is an editor over that document, and the repo's `config/feeds.yml` is its seed and backup; see "Config architecture"). See `README.md` for the user-facing description.

## Commands

```bash
npm run dev        # Start dev server (http://localhost:3000)
npm run build      # Production build (run before committing to verify types)
npm run start      # Start production server
npm run lint       # next lint — not enforced in CI, but available
npm run check:hoops              # Hoops read-model gate (runs automatically as `prebuild`)
npm run check:hoops:fixture      # Hoops cross-implementation engine fixture (same)
npm run check:hoops:multinomial  # numpy-parity gate on the box-score allocation (same)
npm run check:hoops:boxscore     # Box-score gate: integer identity + level anchors (same)
npm run check:hoops:players      # Player-rankings gate: the off/def sign convention (both ways),
                                 #   real-NBA anchors, the read-model round trip, the ranking
                                 #   itself, and the pricing scope boundary (same)
npm run check:hoops:explain      # Player-page gate: the explain ledger reconciles to the shipped rating,
                                 #   the importer binds the blob by position, list reads never hydrate it (same)
npm run check:hoops:matchup      # Matchup gate: best-of-seven arithmetic vs closed forms, head-to-head
                                 #   anchored on the real 2025-26 schedule (same)
npm run check:hoops:movers       # Team-page "what moved" gate: the biggest three are the biggest three,
                                 #   the sums and the mix identity hold, an abstained team is never
                                 #   explained, and real box scores anchor Giannis/Tatum (same)
npm run check:hoops:scores       # Real scores gate: ESPN scoreboard / box score / standings parsers over recorded
                                 #   responses (hoops-scores-fixture/), quarters and player lines add up to the final,
                                 #   notable-line thresholds, Mountain-time dates, the cache policy (same)
npm run check:hoops:teams        # Real team/player/schedule gate: roster, schedule, athlete and game-log parsers over
                                 #   recorded responses (hoops-teams-fixture/), Utah's 1-4 and Jokić's 22.0/10.5 as anchors,
                                 #   and the spoiler guard on a fake clock (last night's game, record, log line and
                                 #   injury held until 3 AM) (same)
npm run check:hoops:projections  # Rest-of-season projection gate: the season_projection contract fixture is accepted,
                                 #   27 damage patterns refused (missing/duplicate team, prob > 1, title > finals, bad
                                 #   date, wrong conference, league sums off…), the table order is by projected wins, a
                                 #   bundle without the token still imports, the importer keeps the latest projection (same)
npm run check:hoops:projection-history  # The projection's season (`projection_history`): the history file is accepted,
                                 #   12 damage patterns refused (nights out of order or doubled, one night's own arithmetic
                                 #   broken, a record that shrinks…), every pushed projection records its night, the history
                                 #   file REPLACES the season, the chart's maths (calendar x, more wins higher, band = p10..p90)
                                 #   and the card's above/below words, and the all-teams chart on /hoops/sim/projections
                                 #   (one x and y for every team, missed nights not drawn, the pointer picks the nearest
                                 #   line, end labels don't stack, a colour per franchise unique in its division) (same)
npm run check:hoops:partial-schedule  # Partial-schedule gate: a 1,200-game slate that accounts for every missing game
                                 #   (`partial_schedule`) is accepted, 20 damage patterns refused for their named reason,
                                 #   the exact-1,230 rule still holds without the token, the real importer stores the
                                 #   status and ignores the fields without the token (same)
npm run check:money              # Money read-model, privacy, live-merge, Monarch pure allowlist, and client-purity gate (same)
npm run check:money:mobile       # Money fits on a phone: all 8 /money/* pages at 375px and 430px in installed Chrome
                                 #   (needs a running server; NOT in prebuild)
npm run check:tracking-hidden    # Tracking section stays hidden (needs a running server; NOT in prebuild)
npm run check:hoops:mobile       # Hoops still fits on a phone: every hoops page at 375px and 430px in the
                                 #   installed Chrome (needs a running server; NOT in prebuild)
npm run check:books:bytes        # Books byte-identity gate: partialMd5 vs offline Python reference, ingest stores untouched bytes (same)
npm run check:books:opds         # Books OPDS device-contract gate: CrossPoint parser constraints + the To Read shelf, anchored on Stump's device-proven feed (same)
npm run check:books:kosync       # Books kosync protocol gate: md5 wire auth, opaque progress round-trip, no-rollback import (same)
npm run check:books:metadata     # Books metadata gate: an edit never touches the file/sha256/partial_md5 (same)
npm run check:books:edit         # Books file-edit gate: an OPF/cover edit changes nothing else (spine + chapters byte-identical),
                                 #   progress/history/aliases follow the new sync key, old AND new keys read+write one position,
                                 #   restore is flat (no self-alias), a DB failure puts the old file back (same)
npm run check:books:stats        # Books reading-stats gate: word count vs. Python, real DST calendar, sync survives a stats failure (same)
npm run check:books:pagetext     # Books current-page gate: Sheafs' own paragraph reference + device pointers land on their paragraph,
                                 #   text() offsets name their word, unresolvable pointers fall back to the percentage, paging shows every word once (same)
npm run check:books:ask          # Books ask gate: the model is sent the text before the position and not one word at or past it
                                 #   (every cutoff of a built book, real device pointers; the app's `until` = end of the page on screen,
                                 #   at every word and against Sheafs' own paragraph text), chunk boundaries don't move with the position,
                                 #   the route has no other path to the text and refuses without a key or any position (same)
npm run check:books:drm          # Books DRM gate: an ADEPT epub is decrypted-or-refused (never the 34-page ghost); a clean epub passes through byte-identical (same)
npm run check:books:acsm         # Books ACSM gate: the ADEPT canonicalisation + signature match an independent Python implementation byte-for-byte (same)
npm run check:books:health       # Books file-health gate: clean epub → zero findings, each damage pattern → exactly its finding,
                                 #   the language check anchored on 11 real Gutenberg books, health caching never touches the file (same)
npm run check:books:app-token    # Books app token gate: the REAL middleware with no token set refuses every bearer (and FEED_PASSWORD /
                                 #   BOOKS_API_KEY never stand in), a wrong token is 401, the right one opens /api/books/* and nothing
                                 #   else (other /api routes 401, pages → /login, encoded traversal refused), the cookie path unchanged;
                                 #   the app's endpoints through the real handlers (by-md5 found by the Python reference key, an
                                 #   edited file's OLD key still resolves, stats === the page's), every contract field + type, the ask
                                 #   NDJSON stream against a fake Anthropic on localhost, and docs/books-app-api.md vs the routes (same)
npm run check:books:discworld    # Discworld map gate: the closed canon + publication order, the library match anchored on the real epubs' OPF, manual-mark precedence, map geometry (same)
npm run check:christmas          # Christmas list gate: the REAL middleware (no cookie → passcode form / 401, the
                                 #   passcode cookie opens /christmas + /api/christmas/* and nothing else, fails closed),
                                 #   the store's seed + validation in a throwaway DB, the six can't be removed and Family
                                 #   splits six ways (worked longhand, shares add back to the total), the helper's six tools run for real
                                 #   (batch undo restores the list exactly, the strict-schema budget), the rate limiter (same)
npm run check:overdue            # Overdue wobble gate: the day 5→7 ramp, the ?overdue= preview, askew cards stay
                                 #   occasional and bounded, the letter springs stay near their max and settle in 2s,
                                 #   reduced motion stops every moving part (same)
npm run check:note-quiz          # Fretboard notes gate: the neck by hand, mic verdicts, weak spots come back (same)
npm run check:chords             # Chart chord gate: every voicing for every root × quality sounds only chord tones (and the
                                 #   ones it needs), known shapes as anchors, key/numeral/link maths, the layout guard (same)
npm run check:jobs               # Jobs gate: config/jobs.yml resolves for every collector; the collectors, over board
                                 #   responses recorded 2026-12-08, reproduce the ten HAND-CHECKED roles (range, fit, remote);
                                 #   request signing fails closed; baselines never notify; a failed board changes nothing;
                                 #   one push per run, none when nothing is new; the three health alarms (same)
npm run jobs:collect -- --dry-run --local-config   # Run the Mac Mini collector here, posting nothing (see "Jobs")
npm run check:feed               # Feed gate: a dismissed Verge review stays dismissed when the reviews feed picks it up later
                                 #   (state moves to the winning copy; matched by post id, not URL), retention never resurrects
                                 #   what a deep feed still carries (tombstones), never-seen items survive retention, dead ids
                                 #   can't wedge the dismiss outbox, and the client pins (outbox-before-refetch, keepalive) (same)
```

No test suite. `npm run build` is the type-check gate — always run it before pushing. It is
**also** the data and engine gate: `prebuild` runs every `check:hoops*` and `check:books*` script plus `check:feed`, so a stale
blob, a TypeScript engine that disagrees with Python, a multinomial that disagrees with numpy, a
box score whose player lines stop adding up, or a player-value split whose defence sign has
inverted, or a dismissed article that comes back on the next crawl, fails the build (and the Railway deploy) rather than shipping. See "Hoops" below.
**Requires Node >= 24** (`engines` + `.nvmrc`) — those gates execute TypeScript directly.

## Runtime debugging — `scripts/inspect.mjs`

**Reach for this BEFORE poking sqlite or curl by hand.** It's a read-only CLI that tells you the actual state of the running Feed: items in the DB, parsed metadata, configured sources, what the live HTML actually rendered.

```bash
node scripts/inspect.mjs help                    # full command list
node scripts/inspect.mjs counts                  # category × state breakdown + bsky rich-content rollup
node scripts/inspect.mjs items <cat> [filter]    # tabular item list (--unread default; also --read --saved --all --limit N)
node scripts/inspect.mjs item <id-prefix>        # full row + parsed metadata for one item
node scripts/inspect.mjs sources                 # configured sources, item counts, last fetch
node scripts/inspect.mjs bsky-rich [kind]        # find bsky items with images/video/external/quoted/reply/repost
node scripts/inspect.mjs html [path]             # fetch live page, count rendered structural elements
node scripts/inspect.mjs logs [n]                # last N log lines (Railway: use dashboard; local: pm2 logs)
node scripts/inspect.mjs refresh                 # POST /api/refresh and report
node scripts/inspect.mjs dedup                   # cross-source duplicates, Verge post-id dups, tombstones, resurrection signature (zero rows = healthy)
```

The `html` command is the closest thing to visual verification — it counts feed cards, author avatars, embed images, video embeds, YouTube embeds, external link cards, quoted post cards, reply contexts, repost banners, and manifest links in the SSR'd output. Use it after a rendering change to confirm the fix actually shipped without having to ask for a phone test.

Standard "the user reports a bug" workflow:
1. `inspect.mjs counts` to orient
2. `inspect.mjs items <cat>` or `bsky-rich <kind>` to find the actual item
3. `inspect.mjs item <id>` to see its data and parsed metadata
4. Make the fix → `npm run build` → push to main (Railway auto-deploys)
5. `inspect.mjs html` to verify the rendered output reflects the change (uses `FEED_BASE` env var or `--password` flag for auth)
6. **Then** ask the user to test on the phone

## Architecture

### Data flow
1. On server boot, `instrumentation.ts` starts the background polling loop (via `startPolling` from `lib/fetcher.ts`)
2. The poller calls `fetchAllSources()` (`lib/fetcher.ts`) on an interval (`app.poll_interval_minutes` in `config/feeds.yml`, default 15), which re-reads `config/feeds.yml` each cycle, syncs the `sources` table, fetches new content, runs the cross-source dedup, **auto-prunes any sources/items removed from config**, runs `pruneExpiredUnread`, and calls `checkReleaseNotifications` (which has its own once-per-local-day guard)
3. `app/page.tsx` queries SQLite directly (not via API) for the initial SSR render, then `FeedClient` uses `/api/items` for filtering/refresh. `app/layout.tsx` wraps everything in `ThemeProvider` and renders the `Masthead` globally; all navigation (sections AND the Feed/Saved/Read views) lives in the `Contents` overlay — there is no persistent sub-tab bar

### Database schema (four tables)
- `sources` — mirrors `config/feeds.yml`; rewritten every poll cycle
- `items` — fetched content, unique on `(source_id, external_id)` so re-fetches are idempotent
- `item_state` — per-item user state: `read_at`, `saved_at`, `consumed_at`, `notes`. Rows are created lazily on first interaction, so **`LEFT JOIN item_state` is the correct join** (an inner join would hide untouched items)
- `dismissed_keys` — tombstones keyed `(source_id, external_id)` with a `reason`: `dismissed` (retention hard-deleted a silently-dismissed row) or `folded` (the cross-source dedup deleted this copy in favour of the same piece under another source). Both fetchers skip any key present here, which is what stops a deep feed from re-inserting a deleted row as a brand-new unread item. Rows leave with their source.

`read_at` and `consumed_at` mean different things on purpose:
- `read_at` — "removed from the main feed". Set by dismiss, save (when toggling on), AND open.
- `consumed_at` — "the user actually clicked through and read it". Set ONLY by `/api/items/[id]/open`. The `/read` view queries on this so dismissals don't pollute the history.

### Three views, three queries
- **Main feed (`/`)** — items where `read_at IS NULL`. Marking read is how items leave.
- **Saved (`/saved`)** — items where `saved_at IS NOT NULL`, ordered by `saved_at DESC`.
- **Read history (`/read`)** — items where `consumed_at IS NOT NULL`, ordered by `consumed_at DESC`. Append-only history of things the user actually opened. Re-opening from /read bumps `consumed_at` so the item moves to the top. ReadClient passes no `onDismiss`, so FeedCard hides the dismiss button and left-swipes snap back instead of being destructive.

### Feed filtering invariants
- **Time-based falloff** (`UNREAD_TTL_HOURS` in `lib/queries.ts`). After every poll cycle, `pruneExpiredUnread` marks RSS items older than their category's TTL as read. RSS categories (music, books, film, tech_review, podcasts, reading, newsletters) have a 7-day TTL. Bluesky uses a **position-based window** (`BSKY_WINDOW`) instead of a TTL — see the All view invariant below. `consumed_at` is NEVER set by the prune, so /read history is unaffected. Pruned items are "pending": still in `items`, with `item_state.read_at` set, invisible to every view. A separate universal retention step (`READ_RETENTION_HOURS`, 7 days) then **hard-deletes** any item where `read_at` is set but `saved_at` and `consumed_at` are both null — i.e., silently dismissed items that the user never engaged with. Saved items and opened items live forever so `/saved` and `/read` are complete histories. 🔴 **Deleting the row also deletes the memory that it was dismissed, and the Verge reviews feed runs ~3 weeks deep (podcast feeds carry every episode ever)** — so before 2026-09-04 every dismissed review came back as a fresh unread row, under a new id, on the first crawl after its 7th day, and was counted in the "N new items" toast. Now every row retention deletes leaves a `dismissed_keys` tombstone that `fetchRssSource`/`fetchBlueskySource` honour. 🔴 **Retention deletes only rows whose STATE says dismissed.** The old step also dropped every item with no state row at all that was older than the window — i.e. every never-seen unread item in any category whose TTL is longer than retention (one Tune knob away), re-minted under a new id every crawl. `check:feed` pins both.
- **All view = every unread RSS item + bluesky sprinkled in.** `getMainFeedItems` fetches all unread items from each RSS category (music, books, film, tech_review, podcasts, reading, newsletters) with no cap — the TTL prune is the only bound. Bluesky is derived from the RSS total: `1 bsky per BSKY_INTERLEAVE_RATIO (4) RSS items`, with a minimum of 10. **When RSS is empty, bsky contribution is zero** — the All view goes empty. This is the "enough for now" invariant: dismiss-all settles the feed to empty instead of dumping the bsky backlog, which used to surface up to `BSKY_WINDOW` posts and felt like an infinite loop. Unread bsky is still fully accessible via the Bluesky tab (category filter, pure recency). The bsky posts for the All view are selected via surprise sampling (`selectWithSurprise` using `SURPRISE_POOL_MULTIPLIER` and `SURPRISE_RECENCY_BIAS`) for variety within the newest posts. **Bluesky backlog is position-bounded**: `pruneExpiredUnread` keeps only the newest `BSKY_WINDOW` unread bsky posts and **hard-deletes** older ones (unless the user saved or opened them — those are preserved so `/saved` and `/read` stay correct). Deletion is used instead of mark-read because bsky volume is high; mark-read would bloat the `items` table indefinitely.
- **Priority-weighted interleave.** `interleaveByPriority` uses stride scheduling with categories sorted by `ALL_VIEW_PRIORITY` descending. Priority weights: reviews (music/books/film/tech_review) = 4, podcasts = 3, newsletters = 3, reading (Verge articles + quickposts) = 2, bluesky = 1. Higher priority categories get earlier phase offsets so their items appear first/denser. `INTERLEAVE_JITTER` (0.35) perturbs positions mildly. The output is **NOT sorted by `published_at`** — the interleave pattern prevents category clumping.
- **Cross-source dedup** (`dedupCrossSourceDuplicates` in `lib/fetcher.ts`, after the RSS fetches, every cycle). Two known overlaps: `verge-full` (`reading`) and `verge-reviews` (`tech_review`) both carry a review, and the review copy wins (higher priority); and The Verge posts every Vergecast episode as an article under `/podcast/`, which the `vergecast` podcast row wins (it opens in Apple Podcasts; matched on title). 🔴 **The reviews feed is a tag applied AFTER publication, so the full-feed copy lands first** and may already be dismissed, saved or opened when the review copy arrives. Whatever the user did to the losing row MOVES to the winner (`read_at`/`saved_at`/`consumed_at`/`notes`, winner's own values kept) before the loser is deleted — the old dedup deleted the full-feed row AND its `item_state`, which is exactly how a dismissed review came back unread in Tech Review and a saved one vanished from `/saved`. 🔴 **Matching is by WordPress post id** (`vergePostId`: guid `?p=N`, the `/N/auto-draft` guid variant, or `/N/` in the link path), not by URL — the section prefix and slug get edited after publication and the items upsert never rewrites `url`, so exact-URL matching missed exactly the rows that had been touched. The loser's key is tombstoned `folded` so the full feed doesn't re-insert (and re-count) it every crawl for the two days it still carries it; a review whose full-feed twin was tombstoned `dismissed` is born read.
- **No hard feed size limit.** `MAIN_FEED_LIMIT = 500` in `app/page.tsx` is a conservative SSR ceiling; `FEED_LIMIT = 2000` in `components/FeedClient.tsx` is the client-side refetch ceiling, which also matches the server cap in `/api/items` (2000). They intentionally diverge — the SSR payload stays small because progressive chunked rendering (see below) reveals cards incrementally anyway. The actual feed size is determined by the TTL (7 days of RSS content + proportional bluesky).
- **Progressive chunked rendering** (`FeedClient.tsx`). The feed renders `INITIAL_CHUNK = 50` cards up front and adds another `CHUNK_SIZE = 50` whenever an IntersectionObserver sentinel nears the viewport (`rootMargin: 600px`). `j` keyboard nav also expands the window when it would outrun the DOM. The chunk count resets to `INITIAL_CHUNK` whenever `items` changes (category switch, refresh). Keeps initial SSR + hydration cheap without giving up finite scroll.
- **Category tab cache.** `FeedClient` keeps an in-memory `Map` of `category → {items, counts, ts}` so rapid tab switching hits cache instead of the network. Entries older than 30s are treated as stale and refetched. Any mutation (open/save/dismiss/refresh) calls `invalidateCache()` so we never show stale state after a write.
- **Silent background refresh on PWA resume.** When `document.visibilitychange` fires and more than 60s has elapsed since the last manual refresh, `FeedClient` posts to `/api/refresh`, re-fetches counts, and diffs item IDs. If new items arrived AND the user is already at the top of the feed (`window.scrollY < 100` with nothing keyboard-focused below), the new list is applied silently — no toast, no jank, because there's no scroll position to preserve. If the user has scrolled or focused deeper, the update surfaces as a "Load now" toast instead, so their read position isn't yanked. **On the All view, bluesky rows are excluded from the new-items diff** — surprise sampling rotates which bsky posts appear on every query, so they'd register as "new" even when nothing was fetched; only RSS arrivals trigger the silent apply or the toast. `fetchAllSources` itself has a shared in-flight guard (`lib/fetcher.ts`), so concurrent callers — the 15-min poller, the visibility refresh, and a manual refresh — await the same crawl rather than racing and overwriting each other's responses.
- **No refresh button.** Manual refresh is pull-to-refresh on touch and `r` on desktop; the resume-refresh covers the ambient case. Results ("N new items" / "Up to date" / "Refresh failed") ride the shared toast slot with a short auto-dismiss. **The "N new items" count only includes items going to the active view**: `/api/refresh` returns the crawl's new-row count split as `{ fetched, rss, bluesky }` (`FetchSummary` from `lib/fetcher.ts`), and the toast uses `rss` everywhere except the Bluesky tab (which uses `bluesky`) — new bsky posts don't grow the All view, so a bsky-only crawl reads "Up to date". In-flight feedback depends on the initiator: a pull shows its own indicator zone (see Touch UX), so the "Refreshing…" toast renders only for non-pull refreshes (`pullPhase !== "refreshing"`). The PWA-resume path stays silent on success.
- **Keyboard hints are hidden below the `sm` breakpoint** (`max-sm:hidden`): the Contents chord legend + "Esc ·" prefix, the end-of-feed "Keyboard" button, and the /saved empty-state "Press s" line (which swaps to a swipe instruction). Width, not `hover:none`, is the deliberate discriminator — an iPad may have a hardware keyboard attached, so it keeps the hints.
- **Category-filtered views use pure recency** (`ORDER BY published_at DESC`), not the interleave logic — see `app/api/items/route.ts`.
- **All count reflects actual All view composition.** `getCategoryCounts` returns `all = totalRss + bskyContribution`, where bsky contribution mirrors the derivation logic in `getMainFeedItems`. Per-category counts are literal unread totals (already bounded by the TTL prune). The Bluesky tab hides its count badge entirely.
- Note: `RANKED_ORDER` (the hyperbolic decay sort) is no longer used by the All view but is still exported from `lib/db.ts` in case anything else wants it. It's kept in sync with the current category list (includes `tech_review`).
- **Saving auto-marks-read** (`app/api/items/[id]/save/route.ts`): the save endpoint sets both `saved_at` and `read_at` when toggling on, so saved items leave the main feed and live in `/saved`. Each item gets a verdict — this is the triage principle. Unsaving does NOT touch `read_at` (the item stays read).
- **Opening auto-marks-read AND consumed** (`app/api/items/[id]/open/route.ts`): `handleOpen` in all three view clients calls `/open` which sets both `read_at` and `consumed_at` in one upsert. Dismiss flows still call `/read` (no consumed_at) so the history view stays clean.
- **Bulk dismiss is NOT "marked as read"** (the "That's enough for now." footer button). The current client sends the specific visible IDs to `POST /api/items/read-bulk`, which only sets `read_at`, never `consumed_at`. Bulk-dismissed items do NOT appear in `/read`. `markAllUnreadAsRead` / `POST /api/items/read-all` still exist in `lib/queries.ts` for scoped "everything" dismissals and follow the same invariant. `pruneExpiredUnread` is conceptually a bulk dismiss too — don't conflate any of them with "consumed"; a future change that bulk-sets `consumed_at` would dump thousands of items the user never opened into the history view.
- **Clear above** (`c` keyboard shortcut on the focused card; long-press on touch; third hover button on desktop). `handleClearAbove` in `FeedClient.tsx` slices every item from the top of the feed down through the targeted one, calls `POST /api/items/read-bulk` with those IDs, snapshots the items for undo, and smooth-scrolls the viewport to the top once the cards are removed. Same invariant as bulk dismiss: read_at only, never consumed_at.
- **Dismissals are durable — the outbox** (`lib/dismiss-outbox.ts`). Every dismiss, clear-above, dismiss-visible and undo is written to localStorage as a batch first, posted to `/api/items/read-bulk` with `keepalive: true`, and removed only on a 2xx; leftovers replay on mount, on `online`, and at the START of every refresh (resume, pull, `r`) — before the crawl and the refetch. 🔴 The failure this closes: on the phone the dismiss request is the last thing before the app is put away, iOS suspends a backgrounded PWA fast enough to kill an in-flight fetch, the card had already vanished optimistically, and the resume refresh (which applies silently when you're at the top — exactly where clear-above leaves you) brought the article straight back. FIFO, so a dismiss and its undo replay in order; the server ignores ids that no longer exist (`markReadBulk`) so one dead id can't wedge the queue. Open/save also send with `keepalive`. 🔴 **A client-side return to the feed refetches** (`feedMountedThisDocument` in `FeedClient.tsx`): Next's router cache can mount `/` from an RSC payload up to 30s old, from before the last dismissals, so the SSR list is not trusted on a remount.

### Key files
- `lib/db.ts` — SQLite singleton via `better-sqlite3` (synchronous). DB lives at `data/the-feed.db`. Schema also includes `kv` (push subscription, release-notify date guard) and `comic_state` (per-issue read flag). Also exports `RANKED_ORDER` (a SQL fragment for weighted hyperbolic decay sort — not used by the All view but still available; kept in sync with the current category list including `tech_review`).
- `lib/queries.ts` — All view algorithm (`getMainFeedItems`, `interleaveByPriority`, `selectWithSurprise`), TTL pruning (`pruneExpiredUnread`), category counts (`getCategoryCounts`), bulk dismiss (`markAllUnreadAsRead`, `markReadBulk` — tolerant of dead ids), tombstones (`loadDismissedKeys`), and comics read-state helpers (`getReadComicIds`, `markComicRead`, `markComicUnread`). All tunable knobs now come from the config's `algorithm:` block via `getAlgorithm()` in `lib/config.ts` (defaults in `ALGORITHM_DEFAULTS` there) — editable live from the Tune section.
- `lib/config.ts` — the config layer: DB-backed YAML document (kv key `config_yaml`, seeded from `config/feeds.yml`), validation, `algorithm:` block resolution (`getAlgorithm()`, `ALGORITHM_DEFAULTS`), and the save/restore helpers behind `/api/tune/config`. `invalidateConfig()` is called each poll cycle so changes take effect without restart. See "Config architecture (Tune)".
- `lib/fetcher.ts` — RSS/podcast fetcher. Also calls `fetchBlueskySource` for Bluesky sources. Mirrors the bluesky.ts upsert pattern: `INSERT … ON CONFLICT DO UPDATE` on `title`/`body_excerpt`/`image_url`/`metadata` so a future title-extractor or rewriter improvement backfills existing in-window rows on the next poll. New-row counting uses an explicit existence check. Calls `pruneExpiredUnread` at the end of every cycle (see Feed filtering invariants). The per-item map is a `flatMap` so a single feed item can expand into multiple rows. Hosts the **Pitchfork title rewriter** (`rewritePitchforkAlbumTitle`) for music album reviews — Pitchfork's RSS only ships the album name, so artist is parsed out of the URL slug and prepended. The rewriter is intentionally lenient about matching the album slug to the URL: it strips quotes/apostrophes (Pitchfork drops them entirely, e.g. `Wak'a` → `waka`) and tries multiple candidate slugs with common suffixes (`-ep`, `-lp`, `-album`, `-deluxe`, `-edition`, `-mixtape`) appended or stripped, picking the longest match. Only fires when `source.id` matches AND the URL matches the album review path. Adding a new source-specific rewriter is the right pattern for any future feed that's similarly mangled. Also hosts **`parseAllMusicNewsletter`**: AllMusic's `/rss/newreleases` ships ONE weekly newsletter item whose `<description>` is an HTML `<ul>` of editor's-pick album rows; the parser walks each `<li>`, extracts the artist link, album link, and editor's note, and synthesizes one ItemRow per album. external_id is namespaced as `newsletter#<albumUrl>#<weekDate>` so it can never collide with rows left over from the legacy `/rss/all` "Album of the Day" ingest (whose external_ids were the bare album URL — those re-published the same URL daily and silently aliased into the dismissed row, which is why we moved off of it). Skips any `(source_id, external_id)` present in `dismissed_keys` (see the retention invariant). After all RSS fetches, **`dedupCrossSourceDuplicates`** folds duplicate copies across sources, carrying the user's state to the winner (see "Cross-source dedup" in Feed filtering invariants). Both are exported so `check:feed` drives the real crawl.
- `lib/bluesky.ts` — AT Protocol fetcher using `@atproto/api`. Authenticates once, re-auths on session expiry. Extracts the rich `BlueskyMetadata` shape (see "Item metadata" below) from `app.bsky.embed.*` views and `feedViewPost.reply` / `feedViewPost.reason`. Also populates the post identity fields (`uri`, `cid`, `did`) and the `viewer` state (own `like_uri`, `repost_uri`, `following_uri`) so the Bluesky write endpoints can both mutate records and render accurate client state. Exposes `getBlueskyAgent` / `resetBlueskyAgent` for use by the write endpoints. **Uses `INSERT … ON CONFLICT DO UPDATE` on the content fields** (`body_excerpt`, `image_url`, `metadata`) so re-fetches of in-window posts pick up extractor improvements without losing the row's id (which would orphan `item_state`). New-post counting does an explicit existence check first because UPDATE and INSERT both report `changes=1` in SQLite.
- `lib/bsky-actions.ts` — shared helpers for the three Bluesky write endpoints (`/api/items/[id]/bsky-like|bsky-repost|bsky-follow`). `loadBlueskyItem(id)` hydrates + validates the metadata JSON, throwing a typed `BlueskyActionError` (404/400/409) when the row isn't a Bluesky post or is still missing its `uri`/`cid` from the pre-identity-backfill era. `saveBlueskyMetadata` persists the mutated metadata. `propagateFollowToSiblings` is the one extra wrinkle — on a successful follow, we sweep every other Bluesky item authored by the same DID and stamp their `viewer.following_uri` so their Follow chips hide too.
- `lib/auth.ts` — `deriveAuthToken(password)` derives a stable HMAC-SHA256 token from the env password. The middleware compares that token to the `hub-auth` cookie, so the raw password never leaves the server. Works in both Edge (middleware) and Node runtimes via Web Crypto. `publicUrl(path, request)` reconstructs the public origin from `x-forwarded-host` / `-proto` — required behind Railway's reverse proxy where `request.url` resolves to localhost.
- `lib/types.ts` — shared types including `BlueskyMetadata`, its sub-shapes (`BlueskyImage`, `BlueskyExternalCard`, `BlueskyQuotedPost`, `BlueskyReplyContext`, `BlueskyRepostContext`), and `BlueskyViewerState` for the own-record URIs. `CategoryCounts` is the source of truth for the full RSS+bluesky category set (currently `reading`, `newsletters`, `tech_review`, `books`, `music`, `film`, `podcasts`, `bluesky`). Read by `lib/bluesky.ts` + the bsky-action endpoints (writers) and `components/FeedCard.tsx` (reader).
- `lib/sections.ts` — single source of truth for the top-level sections that appear in `Masthead` + `Contents`. Derives the Tracking group from `TRACKER_CONFIGS` so adding a tracker updates every nav surface automatically — **currently an empty list, because `TRACKERS_ENABLED` is `false`** (see "Tracker data"). `getCurrentSection(pathname)` picks the active section for the masthead switcher.
- `lib/groupByDate.ts` — buckets items into Today / Yesterday / This week / Earlier (preserves input order within buckets, so the caller's sort wins).
- `lib/dismiss-outbox.ts` — the localStorage-backed dismiss queue every FeedClient dismissal rides (see "Dismissals are durable" above).
- `lib/useKeyboard.ts` — keyboard shortcut hook with single-key + chord (`g h`) support. Ignores typing in inputs, any modifier-key combo (preserving cmd/ctrl shortcuts), and stands down while `<html data-kb-modal>` is set (an overlay is open).
- `lib/shortcuts.ts` — the user-facing keyboard map: global rows, per-section rows, the section-jump rows derived from `SECTIONS`, `adjacentSection` for `[`/`]`, and the hotkey-uniqueness assertion.
- `components/GlobalKeys.tsx` — the hub-wide bindings (section chords, `[`/`]`, `?`, `/`, roving `j`/`k`/`o` over `[data-kb-item]`), mounted by `Masthead`. `components/SectionTabKeys.tsx` — number keys for a section's tab row.
- `components/Masthead.tsx` — sticky top header: `hub` wordmark on the left, centered section switcher (opens `Contents`), gear `AppMenu` on the right. Hosts the global `⌘K` / `Ctrl+K` binding, mounts `GlobalKeys` and the one `KeyboardHelp` instance, and flags `data-kb-modal` on `<html>` while either overlay is open. Replaces the old `HeaderNav` + `BottomNav` duo (and the later `SubBar` feed-tab row — Saved/Read are plain sections now).
- `components/SideNav.tsx` — desktop-only (`lg`+) fixed section rail; see "Navigation".
- `components/Contents.tsx` — fullscreen section-jump overlay invoked from `Masthead` or `⌘K`. Groups sections into Reading / Tracking / Library (from `lib/sections.ts`), supports filter-as-you-type + Enter-to-jump, body-scroll lock while open, and renders a chord legend at the bottom (`g h/s/r`, `?`, `⌘K`, `Esc`). This is how section navigation works on phone and tablet; at `lg`+ the `SideNav` rail sits alongside it. There is no bottom tab bar.
- `components/ThemeProvider.tsx` — React context wrapping the Auto/Light/Dark theme (`data-theme` attribute + `hub-theme` localStorage key). Also keeps `<meta name="theme-color">` in sync so the iOS browser chrome matches. A tiny inline script in `app/layout.tsx` applies the saved theme before first paint to avoid a flash.
- `components/FeedCard.tsx` — renders all item types in three magazine variants (article, bluesky post, podcast). Bluesky cards are rendered by the `BlueskyBody` subcomponent with helpers `ReplyContext`, `ImageGrid` (1/2/3/4+ layouts respecting aspect ratios), `ExternalCard`, `QuotedPost`, plus the action chips (like / repost / follow) wired to the `onBskyLike|Repost|Follow` props with optimistic flips and server-driven reverts. The `forwardRef` points to the **swipe wrapper div**, not the inner article — see "Touch UX" below. Podcasts tap to Apple Podcasts via `apple_id`. Long-press on touch fires `onClearAbove` after `LONG_PRESS_MS` (1s).
- `components/FeedClient.tsx` — main feed page-level state, keyboard shortcuts, refresh, dismiss/save/undo/swipe flow, pull-to-refresh, progressive chunked rendering, per-category cache, silent PWA-resume refresh + `Load now` toast, Clear Above, Bluesky write actions, and the Dismiss-visible footer button. URL's `?category=` is the source of truth for the active tab (deep-linkable, survives PWA cold-start).
- `components/SavedClient.tsx` / `components/ReadClient.tsx` — analogous clients for `/saved` and `/read`. ReadClient has no dismiss action (history is read-only) and FeedCard hides the dismiss button when `onDismiss` is omitted. SavedClient passes `disableSwipeSave` so the right-swipe doesn't secretly unsave.
- `components/TrackerClient.tsx` — tracker grid state, status-tab filtering, optimistic updates, keyboard navigation.
- `components/TrackerCard.tsx` — individual tracker item card with cover image, title/subtitle, release date, and inline edit controls (status, rating, ranking). Tapping the card navigates to the item detail page (NOT the external link — that moved to the detail page's CTA).
- `components/TrackerItemClient.tsx` — detail page for a single tracker item. Cover, title, subtitle, release date, external CTA (Apple Music / IMDb / etc.), inline status/rating/ranking controls, and any schema properties not already surfaced (genre, synopsis, runtime, etc.).
- `components/ComicsClient.tsx` — per-storyline issue checklist. Tapping an issue hands off to the Marvel Unlimited iOS app via `marvel.smart.link` (see the comics section below for why this specific URL form is load-bearing). Calls `/api/comics/[id]/read` + `/unread` to toggle local read state.
- `lib/tracker-detail.ts` — helpers for the detail page: `getExternalLinkLabel` picks a friendly CTA label based on domain; `buildExtraProps` filters the Craft schema to the properties worth rendering (skips ones already shown as primary UI, hides empty values and `false` booleans).
- `components/Toast.tsx` — undo / status toast with countdown progress bar; bottom anchor respects iOS `env(safe-area-inset-bottom)`.
- `components/KeyboardHelp.tsx` — the `?` overlay, one instance for the whole hub (mounted by `Masthead`), showing the current section's keys, the section jumps and the global keys. Rows come from **`lib/shortcuts.ts`, the source of truth for the user-facing keyboard list.**
- `components/AppMenu.tsx` — gear icon dropdown with theme toggle (Auto/Light/Dark), push-notifications toggle (`Enable alerts` / `Alerts on` / `Blocked in system settings` — always shown: Jobs pushes through it, see "Jobs"), commit + last-merge version info baked in by `next.config.mjs`, and the Log out button (posts to `/api/auth/logout`).
- `components/ServiceWorkerRegister.tsx` — registers the Serwist-generated SW on the client.

### The overdue wobble (owner, 2026-12-13)
When Keith hasn't posted on keithadair.com for a while, the Feed misbehaves: from 5 days after the
last post it starts, and from day 7 it is at its worst (linear in fractional days between). Some
cards sit askew (about 15% → 40% of them, up to 1.3°, reshuffled daily, seeded by item id + whole
days), every card rocks slightly while scrolling, and every character of the titles, excerpts and
Bluesky text hangs on its own damped spring driven by the smoothed scroll velocity, so the text
trails the scroll and bobs back when it stops. At rest everything returns exactly to place.
- `lib/overdue.ts` (**pure**) — the ramp, the `?overdue=` preview (`1`/`0.4` intensity, `6d` = as if
  six days old, `off`; a typo falls back to the real date), `askewFor`, the spring maths and every
  tunable. The blog runs the same 5→7 ramp for its own neglect effects; keep them in step.
- `lib/blogLastPost.ts` + `GET /api/blog/last-post` — the blog's `/last-post.json`, cached an hour;
  unreachable keeps the last answer, never known = the Feed behaves.
- `components/OverdueWobble.tsx` (mounted by FeedClient, renders nothing) publishes the state through
  `lib/overdueStore.ts` and runs the rAF loop — only while something still moves, only over cards an
  IntersectionObserver says are on screen. `components/LooseText.tsx` splits text into `.wob-ch`
  spans (grapheme-safe, words unbreakable) with a `sr-only` plain copy. Card tilt uses the CSS
  `rotate`/`translate` properties so it never fights the fade-in animation or the swipe transform.
- 🔴 Reduced motion: no text is split and nothing moves; askew cards stay (a static tilt).
- Intensity 0 costs nothing: no split text, no listeners.

### Touch UX — swipe gestures
On touch devices, action buttons are hidden entirely (`@media(hover:none)` override on the action row plus `pointer-events-none`). Save/dismiss are done via horizontal swipe on a card:

- The card body lives inside an `overflow-hidden` wrapper. Two action background panels sit underneath the article: save (accent-tinted, left) and dismiss (rule-tinted, right). The action panels render only when `dx` crosses the detect threshold so incidental motion doesn't flash them.
- `touchstart` records start position. `touchmove` decides horizontal vs vertical on first significant motion (>6px). If vertical wins, the gesture aborts and the page scrolls. If horizontal wins, the article translates 1:1 with the finger.
- `touch-action: pan-y` on the article so the browser still owns vertical scroll — no preventDefault gymnastics or passive-listener workarounds needed.
- Past 80px commit threshold the action background icon brightens to preview commit. On release past threshold, the article animates the rest of the way off-screen (200ms ease-out) and fires `onSave`/`onDismiss` when the animation completes. Below threshold it snaps back.
- A `wasSwipedRef` guards the `onClick` handler so a swipe gesture doesn't also count as a tap. Below the detect threshold the gesture never locks, so taps fall through normally.
- The keyboard-focus left-edge accent rule lives on the wrapper (not the article) so it doesn't slide along during a swipe.
- Tunable constants live at the top of `FeedCard.tsx`: `SWIPE_DETECT_THRESHOLD`, `SWIPE_COMMIT_THRESHOLD`, `COMMIT_ANIM_MS`.

Desktop hover behavior is unchanged: action buttons in the top-right corner appear on hover/keyboard focus.

### Touch UX — pull to refresh
First-class gesture in `FeedClient.tsx`. An indicator zone above the category nav grows with the damped finger travel (`PULL_DAMPING`), showing "↓ Pull to refresh"; at `PULL_ARM_HEIGHT` the arrow flips, the label becomes "Release to refresh", and `navigator.vibrate` ticks where supported (no-op on iOS — the visual flip carries it there). Releasing while armed holds the zone at `PULL_HOLD_HEIGHT` with a spinning ⁂ until the crawl settles, then collapses it. Implementation notes:
- Height/opacity are written **directly to the DOM** during the drag; React state only tracks the discrete phase (`idle/pull/armed/refreshing`) for the label. A setState per touchmove would re-render the whole card list at 60Hz.
- The gesture only starts at `window.scrollY === 0`, yields to horizontal card swipes before engaging, and aborts if the finger reverses.
- `overscroll-behavior-y: contain` on `<body>` (globals.css) keeps the native iOS rubber-band from doubling the motion — the zone is the only thing that moves.
- Tunables (`PULL_DAMPING`, `PULL_ARM_HEIGHT`, `PULL_MAX_HEIGHT`, `PULL_HOLD_HEIGHT`) live at the top of `FeedClient.tsx`.

### Navigation
Section navigation went through a rewrite: the old `HeaderNav` + `BottomNav` split was replaced by a single pattern that works the same on mobile and desktop.

- **Masthead** (`components/Masthead.tsx`) is the sticky top header: wordmark on the left, centered section switcher button, gear `AppMenu` on the right. The switcher shows the current section's name and opens `Contents`. Masthead also owns the `⌘K` / `Ctrl+K` global binding. It is the ONLY persistent chrome — there is no sub-tab bar below it.
- **Contents** (`components/Contents.tsx`) is the fullscreen section picker. Sections come from `lib/sections.ts`, grouped into **Reading** (Feed, Saved, Read — each a full section, so the masthead switcher correctly reads "Saved"/"Read" on those routes), **Tracking** (one entry per tracker in `TRACKER_CONFIGS` — **currently renders nothing; the group is hidden**, see "Tracker data"), **Library** (Comics), **Hoops** (Scores, Sim — two sections of their own since 2026-10-29, `g n` and `g i`). **Work** holds Jobs (`g j`). Type to filter; Enter jumps to the first match; Esc closes. Adding a tracker to `TRACKER_CONFIGS` automatically adds it to both the Masthead switcher and Contents — there's no separate nav config to update.
- **Saved / Read reachability**: via Contents (switcher tap or `⌘K`), the `g s` / `g r` keyboard chords, and each page's own `<h1>`. They're archive views — occasional visits don't earn always-visible tabs. The old `SubBar` (Today/Saved/Read row under the masthead) was removed for this reason.
- The Feed's **category row** (`FeedClient.tsx` controls row) is in-page and scrolls away with the content — deliberately not sticky; category switching happens at the top of a session, not mid-scroll. On mobile it's a single horizontally scrollable line (hidden scrollbar), not a wrapping block; at `lg`+ it wraps instead (a single line clipped NEWSLETTERS on desktop).
- **Desktop side rail** (`components/SideNav.tsx`, added 2026-11-16): at `lg` (1024px) and up a fixed 13rem (`w-52`) rail lists every section, grouped by `GROUP_ORDER` (now exported from `lib/sections.ts` and shared with Contents), with the `g ·` chord shown on hover. Below `lg` it's `hidden` and nothing changes — phone/tablet navigation is still Masthead switcher → Contents. `app/layout.tsx` wraps Masthead + main in `.hub-shell`; `app/globals.css` pads that shell by 13rem only when `body:has(#hub-sidenav)` (so `/login`, which renders no rail, isn't offset) and hides the Masthead wordmark (`.hub-masthead-mark`) since the rail carries it. 🔴 Any full-width `fixed` bar (Toast, Tune's toast, Practice Today's bottom bar, the chart viewer's controls, CurrentPage's bottom nav) needs `lg:left-52` (Toast centers with `lg:left-[calc(50%+6.5rem)]`) or it slides under the rail — change the width in all of these together.
- **Desktop width tiers** (same pass): reading columns (Feed/Saved/Read, article reader, comic/lick detail, Practice Today) stay 720px at every width — j/k order and clear-above depend on one vertical list. "Medium" pages (lists, forms, player/matchup/team-list pages, Tune, Charts, Practice home, Comics, book detail) add `lg:max-w-[960px]`. "Wide" pages (Sim projections, Sim + Scores team pages, standings, Scores day, Books library, Licks, Fretboard/CAGED) add `lg:max-w-[1180px] 2xl:max-w-[1400px]`; Masthead's inner row matches. Wide pages use the room: projections chart grows to `lg:h-[26rem]` and the two conference tables go side by side at `2xl`; Sim and Scores team pages split into two columns at `xl`; standings conferences side by side at `lg`; Scores game cards 3-up at `xl`; sim box scores side by side at `2xl`; book covers up to 7 per row. Every change is gated at `lg`+ so phone layouts are untouched.

### Visual identity
- Fonts are **self-hosted**: `public/fonts/*.woff2` (Google's own files, every subset) declared in `app/fonts.css`, latin files preloaded by `FONT_PRELOADS` in `app/layout.tsx`. **Newsreader** (display + body, variable serif), **JetBrains Mono** (kickers, badges, timestamps), and Almendra / Almendra SC (the Discworld map only), exposed as `--font-display` / `--font-mono` / `--font-fantasy` / `--font-fantasy-sc` and aliased in `tailwind.config.ts`. 🔴 Not `next/font/google`: it downloads from Google during `next build`, and a Google Fonts hiccup failed a Railway deploy (2026-12-13). `/fonts/` is exempt from the middleware so the login pages get them.
- Theme tokens live in `tailwind.config.ts` (`ink`, `cream`, `rule`, `accent`, per-category `cat.*` for podcasts/music/books/film/tech_review/reading/newsletters/bluesky/games/tv/hoops/practice). Don't hardcode hexes in components — extend the theme. The actual color values come from CSS variables in `app/globals.css`, scoped by `[data-theme="light"]` / `[data-theme="dark"]` / `@media (prefers-color-scheme)` so the Auto/Light/Dark switch in `AppMenu` really does retheme everything in one attribute flip.

### API routes
Items
- `GET  /api/items?category=&limit=&offset=` — lists unread items. The All view uses `getMainFeedItems` (see Feed filtering invariants): every unread RSS item + proportional bluesky. Categories use pure recency. `limit` is capped at 2000 server-side. Response includes `counts: CategoryCounts` for the tab labels.
- `POST /api/items/[id]/read` — marks read (upserts `item_state.read_at`). Kept for scripts; FeedClient's per-card dismiss now rides `read-bulk` through the outbox.
- `POST /api/items/[id]/open` — marks BOTH `read_at` AND `consumed_at`. Used by open flows. **Distinct from /read** so the /read history view can distinguish "I clicked this" from "I dismissed this".
- `POST /api/items/[id]/unread` — clears `read_at` (used by undo).
- `POST /api/items/[id]/save` — toggles saved. **When toggling on, also sets `read_at`** so the item leaves the main feed.
- `POST /api/items/[id]/bsky-like` — toggle the viewer's like on a Bluesky post. Creates or deletes a `like` record via AT Protocol, updates `metadata.viewer.like_uri` + `like_count`, returns the new state so the client can reconcile.
- `POST /api/items/[id]/bsky-repost` — same shape for reposts. Updates `metadata.viewer.repost_uri` + `repost_count`.
- `POST /api/items/[id]/bsky-follow` — one-way follow of the post's author. We deliberately never unfollow from here. On success, propagates `metadata.viewer.following_uri` to every other Bluesky item authored by the same DID so their Follow chips hide too.
- `POST /api/items/read-bulk` — body `{ ids: string[], unread?: boolean }`. Bulk mark-read or bulk-clear-read in a single transaction (`markReadBulk`). Backs every FeedClient dismissal and undo via the outbox, which replays a batch until it lands — so it is idempotent and **ignores ids that no longer exist** rather than failing the batch on `item_state`'s foreign key.
- `POST /api/items/read-all` — body `{ category?: string }`. Bulk dismiss every unread item in scope (omit category for "everything"). Returns the affected IDs so the client can build an undo. **Sets only `read_at`, never `consumed_at`** — see the bulk-dismiss invariant above. The current UI prefers `read-bulk` for the footer button (to only dismiss what the user actually saw); this endpoint remains for any "wipe everything" flows.
- `POST /api/refresh` — forces an immediate `fetchAllSources()` run.

Trackers — **all 404 while `TRACKERS_ENABLED` is `false`** (see "Tracker data")
- `GET  /api/trackers/[slug]` — returns `{ items: TrackerItem[] }` by fetching the Craft collection and normalizing via `lib/craft.ts`.
- `PUT  /api/trackers/[slug]/[itemId]` — body may include `status`, `rating`, or `ranking`; forwards to Craft via `updateCollectionItem`. Handles the music collection's trailing-space `now listening ` quirk via `untrimStatus`.

Comics
- `POST /api/comics/[id]/read` — mark a Marvel Unlimited issue as read (`comic_state` row).
- `POST /api/comics/[id]/unread` — delete the row.
- `GET  /api/comics/state` — every read issue as `{ read: [{ id, read_at }] }`. MU Shelf (Keith's iOS web-reader app, `~/Code/mu-shelf`) pulls this and pushes marks through the two routes above; it authenticates by POSTing the feed password to `/api/auth/login` and keeping the `hub-auth` cookie.

Hoops
- `GET /api/hoops/teams?mode=results|roster|blend` — 30 teams ranked by net rating (`off - def`), each with roster size and the |results − roster| disagreement, plus the league disagreement summary and the bundle's provenance (`PARAM_VERSION`, data-as-of, row counts). An unknown `mode` falls back to `blend`. Triggers the lazy import on first call.
- `POST /api/hoops/sim` — body `{ home, away, neutral?, mode?, nSims?, nonce?, runId? }`. Runs the possession engine and returns `{ summary, box, meta, elapsedMs }`: win probability, the home spread (market convention — a favourite is negative), total, margin/total quantiles, a margin histogram, **and the expected box score off the SAME replicates** (one simulation, not two — otherwise the histogram and the box score would describe different sets of games). `nonce` is what makes two taps different games; omit it and the same body replays the same games. ~370ms for 1,000 replicates.
- `GET /api/hoops/import` — **discovery** (same bearer token as the POST): what this receiver accepts, read off `lib/hoops/contract.ts`'s real tables — `{ wire_version, pricing_version, features: [...], required_constants, feature_constants, feature_files, stored: { generated_at, content_hash, import_source, projection: { as_of_date, generated_at } | null } | null }`. The sender probes this before adding a feature token to its own list (receiver first); the 400 body on a contract rejection carries the same object as `accepts`.
- `POST /api/hoops/boxscore` — body `{ home, away, mode, ratingMode?, neutral?, runId?, nSims? }`. `mode: "expected"` is the mean line over replicates; `mode: "sample"` is ONE specific night with integer lines. In sample mode a `runId` alone is sufficient and **wins over any teams in the body** — the id is self-describing, so honouring a mismatched pair would silently return a game the id doesn't name.

Jobs (see "Jobs")
- `POST /api/jobs/ingest` — the collector delivers a run. HMAC-signed, exempt from middleware, fails closed.
- `GET  /api/jobs/collector/config` — the watchlist + title filter for the collector. Same auth.
- `GET  /api/jobs/collector/report` — the page's read model (roles with fit + status) for the Mini. Same auth, read-only.
- `POST /api/jobs/collector/test-push` — one real test notification through `sendPush` (🔴 audible on the phone). Same auth. Returns `{ sent, subscribed, subscribedAfter }`.
- `GET  /api/jobs` — everything the page shows (roles with computed fit + status).
- `POST /api/jobs/[id]` — body `{ action }`: `save` / `unsave` / `dismiss` / `undismiss` / `applied` / `unapplied`.

Push
- `GET    /api/push/subscribe` — returns `{ subscribed: boolean }`.
- `POST   /api/push/subscribe` — saves a Web Push subscription (body is the subscription JSON).
- `DELETE /api/push/subscribe` — removes the stored subscription.
- `POST   /api/push/test` — sends a test push notification (returns `{ sent: boolean }`).

Auth
- `POST /api/auth/login` — reads `password=` form field, sets the `hub-auth` cookie to `deriveAuthToken(password)`, returns a **303** redirect to `/`. 303 (not 307) is load-bearing — iOS Safari preserves the POST method on a 307 and re-POSTs to `/`, which fails with "Safari can't open the page because the address is invalid".
- `POST /api/auth/logout` — clears the cookie, 303 redirects to `/login`.

### Keyboard shortcuts
**One hub-wide layer, live on every route** (2026-09-08 refresh). `components/GlobalKeys.tsx` is
mounted once by the `Masthead` and binds: `g <letter>` to every section (the letter is
`Section.hotkey` in `lib/sections.ts` — `h` Feed, `s` Saved, `r` Read, `b` Books, `d` Discworld,
`m` Comics, `n` Hoops, `p` Practice, `c` Charts, `j` Jobs, `t` Tune; `lib/shortcuts.ts` throws at load on a
duplicate), `[` / `]` to step through the sections in Contents order, `g g` and `⌘K` / `Ctrl+K`
for Contents, `?` for the help overlay, `/` to focus the page's search box, and roving `j` / `k` /
`o` over any list. Sections do NOT re-declare any of these — the old copies in Feed/Saved/Read
(and the hidden TrackerClient) were removed, so there is exactly one place a chord lives.

**Roving lists are a DOM contract, not a hook.** A row that carries `data-kb-item` (an `<a>` or
`<button>`, so it is natively focusable) is walked by `j` / `k` in document order among the visible
rows; Enter is the browser's own activation and `o` clicks the focused row. With nothing focused,
`j` starts at the first row at or below the top of the viewport, so a scrolled page starts where you
are looking. Tagged today: comics storylines + issues, book covers, hoops teams + players, chart
library rows, setlists + their songs, practice tiles + licks. Feed/Saved/Read keep their own
`focusedIndex` navigation over cards (their cards carry no `data-kb-item`, so the global handler
finds no rows there and stays out of the way). `data-kb-search` on an input is what `/` focuses
(Players today); with none on the page `/` opens Contents.

**Number keys switch a section's in-page tabs** via `components/SectionTabKeys.tsx` (`1`..`n` →
the hrefs it is given, mounted beside the tab row): Hoops Scores/Standings/Projections/Matchup/Teams/Players, Books
Library/Stats/Discworld, Charts Library/Setlists, Practice Today/Fretboard/CAGED/Licks; Tune binds
`1`/`2`/`3` to its panes itself (state, not routes). Comics binds `x` to toggle the focused issue.

**Press `g` and the hub shows what can follow.** `useKeyboard` announces a pending chord prefix on
`window` (`CHORD_EVENT`, with the keys that can complete it) and again when it resolves or times
out (`CHORD_TIMEOUT_MS`, 2.5s); `components/ChordHint.tsx` (mounted by the Masthead) renders the
which-key strip along the bottom from `chordOptions` in `lib/shortcuts.ts`. Nothing renders until a
prefix is pressed, so it needs no touch/width gating.

**Overlays own the keyboard while open.** Masthead sets `data-kb-modal` on `<html>` while Contents
or the help is up, and `useKeyboard` bails when it is present — Masthead and the page are siblings,
so this attribute is the cross-tree signal rather than a context threaded through every client.
The end-of-feed "Keyboard" button opens the global help through `requestKeyboardHelp()` (a window
event) for the same reason.

Section-local keys still live in their clients: Feed `j`/`k` `o`/`enter` `s` `x`/`e` `c` `r`;
Matchup `s`/`x`/`r`; chart viewer space / ↑ / ↓ / `n`; Discworld `+` / `-` / `0` / `esc`.
**`lib/shortcuts.ts` is the source of truth for the user-facing list** — `components/KeyboardHelp.tsx`
renders the current section's rows, the section jumps (derived from `SECTIONS`, so they can't
drift), and the global rows. Add a binding, add its row there. Keyboard hints stay hidden below
`sm` (see the invariant above); Contents shows each section's chord at `sm+`.

### Source types in config
- `type: rss` / `type: podcast` — both use the RSS fetcher; podcasts additionally parse `itunes:*` fields and store `apple_id`, `duration`, `artwork_url` in the `metadata` JSON column. RSS categories in use: `reading`, `newsletters`, `tech_review`, `books`, `music`, `film`, `podcasts`. `tech_review` exists specifically to give Verge reviews a review-tier priority while generic Verge articles stay in `reading`. `newsletters` holds the email newsletters moved to RSS (Substack, Ghost, Buttondown, beehiiv); paid posts on those feeds often arrive as a preview that ends at "Read more".
- `type: bluesky` with `mode: feed` + `feed_uri` — fetches a specific Bluesky algorithmic feed (e.g. "Popular With Friends").
- `mode: account` + `handle` — individual Bluesky accounts. Currently uses `posts_no_replies` filter so reply context never appears for these sources.
- `mode: timeline` — the authenticated user's home timeline.

### Config architecture (Tune)
The live config is ONE YAML document. Where it lives: the SQLite `kv` table (key `config_yaml`) once anything has been saved from the Tune UI; until then, the repo's `config/feeds.yml`. `getConfig()` in `lib/config.ts` prefers the DB copy and falls back to the repo file (and falls back again if the DB copy fails validation — a corrupt save can't brick the app). `resetConfigToRepo()` deletes the kv key ("Restore repo config" in the YAML pane). The repo file is a **seed and backup**, not a co-equal source of truth: the YAML pane shows a "differs from repo feeds.yml" line with a Copy button, and folding changes back into the repo is a manual paste + commit on the user's schedule. The config is re-read every poll cycle (`invalidateConfig()`), so changes take effect without restart; source add/remove syncs the DB automatically on the next cycle.

The `algorithm:` block in the same document holds every All-view knob (per-category `priority` — 0 removes a category from the All view entirely, `bsky_ratio`, `bsky_window`, `surprise`, `jitter`, `ttl_days` as a number or per-category map, `retention_days`). Defaults live in `ALGORITHM_DEFAULTS` in `lib/config.ts` and match the values that used to be hardcoded in `lib/queries.ts` — an absent block means unchanged behavior. `getAlgorithm()` resolves block-over-defaults; `getMainFeedItems`/`getCategoryCounts` accept an overrides param so `/api/tune/preview` can dry-run draft knobs without persisting.

Per-source config: `poll_interval_minutes` (minimum minutes between fetches — honored by the crawl since Tune shipped; unset = every crawl; failed sources retry every cycle) and `paused: true` (crawl skips the source, items are kept — unlike deleting the source, which prunes its items). Fetch failures are recorded on `sources.last_error` (cleared on success) for the Tune roster's health dot.

**The Tune section** (`/tune`, gear menu → "Tune sources & algorithm", `g t` chord): three panes in `components/TuneClient.tsx`. **Sources** — roster grouped by category with health dot / items-per-week / unread / last-fetch (from `GET /api/tune/sources`), per-source interval select, pause toggle, delete (confirm dialog warns about pruning), and a paste-first add flow (`POST /api/tune/detect` accepts a feed URL, site URL — probes `<link rel="alternate">`, `@handle` or `at://` URI for Bluesky, or an Apple Podcasts link — resolved via the iTunes lookup API, which also fills `apple_id`) that previews the 3 newest items before committing. **Algorithm** — priority steppers + sliders for the knobs, with a live preview strip (debounced `POST /api/tune/preview`, one colored tick per card in simulated All-view order, re-roll button to see the jitter/surprise variance). **YAML** — the raw document in a textarea, validated on save (`PUT /api/tune/config` with `{yaml}`; the other panes PUT `{config}` and the server serializes), plus restore-from-repo and copy-as-backup. Structured edits and YAML edits go through the same validated write path.

### Item metadata (the JSON blob)
The `metadata` column is a JSON blob. Schema varies by type:

- **Podcast**: `{ show_name, duration, audio_url, artwork_url, apple_id }`
- **Bluesky**: `BlueskyMetadata` from `lib/types.ts`. Always has `handle`, `avatar_url`, `like_count`, `reply_count`, `repost_count`. Optionally has `display_name`, `images[]` (with `thumb`/`fullsize`/`alt`/`aspect_ratio`), `video{}` (native Bluesky video from `app.bsky.embed.video#view`: HLS `playlist` URL + `thumbnail`/`alt`/`aspect_ratio` — rendered as a tap-to-play `<video>` where native HLS is supported, i.e. Safari/iOS; elsewhere the tap falls through to opening the post), `external{}` (link card with `url`/`title`/`description`/`thumb`/`domain` — external cards pointing at a YouTube video render as a tap-to-load `youtube-nocookie.com` iframe embed instead of the link card, detected client-side by `youtubeVideoId` in `FeedCard.tsx`, so no fetcher/schema change was needed), `quoted{}` (a nested post that may itself have images, a video, and an external link — its video renders as a static poster since the quoted card is a link), `reply_to{}` (parent author + truncated text), `reposted_by{}` (the reposter when the post appears via a repost). The Bluesky fetcher also writes post identity (`uri`, `cid`, `did`) and a `viewer` block (`like_uri`, `repost_uri`, `following_uri`) — the AT Protocol URIs of the viewer's own like/repost/follow records when present, used both to render "already done" state and as the target for delete calls. The fetcher extracts everything from the `app.bsky.embed.*` and `feedViewPost.reply`/`reason` fields; the Bluesky write endpoints mutate the viewer block in place when the user interacts. Older rows that aged out of the source feed before a given field was added still have the old shape — the renderer treats all rich fields as optional, and the write endpoints surface a 409 "Post identity not available yet" when `uri`/`cid`/`did` are missing (next poll repopulates them).

### Tracker data (Craft.do collections) — 🔴 HIDDEN, not deleted

🔴 **The whole Tracking section is switched off behind `TRACKERS_ENABLED` in `lib/tracker-config.ts` (currently `false`) — Stow (`~/Code/stow`) replaced it.** Everything below still describes code that is present and intact; none of it is reachable. Flip the flag to `true` and the entire section returns — there is no second switch. What the flag gates, in the four places that read it:
- `lib/sections.ts` — the Tracking sections aren't built, so the group vanishes from the Masthead switcher and Contents (Contents drops empty groups on its own) and the remaining sections renumber. Verified in the built client bundle, not just by reading: `trackers/books` appears zero times in `.next/static/chunks` with the flag off.
- `middleware.ts` — `/trackers/*` and `/api/trackers/*` are refused before the auth check (it's a routing rule, not an auth rule, so a logged-out request 404s rather than being sent to `/login` for a section that's gone). 🔴 **The page 404 is done by rewriting to an unmatched path** (`/section-not-found`), NOT by `NextResponse.rewrite(…, { status: 404 })` — a rewrite takes its status from the rewritten route, so that form renders the not-found body under HTTP **200**. Measured both ways; the check below is what caught it.
- `getTrackerConfig` (same file as the flag) returns `undefined` for every slug, so even if the middleware rule were removed the routes still refuse: `/trackers/[slug]` and `/trackers/[slug]/[itemId]` `notFound()` on an unknown slug and both `/api/trackers/*` routes 404. 🔴 That in-route path alone is **not** sufficient, which is why the middleware rule exists: those pages' `generateMetadata` is `async`, and Next 14 commits the response status before the component throws — so `notFound()` there renders the right body under a 200.
- `lib/release-notify.ts` — `checkReleaseNotifications` returns immediately, so the poll cycle stops scanning Craft daily and can't push a notification whose deep link now 404s.
- ~~`components/AppMenu.tsx`~~ — the alerts toggle used to be hidden here too, when tracker release dates were the only thing that pushed. It no longer reads the flag: Jobs pushes through the same subscription (see "Jobs"), so the toggle is always shown and is labelled "Enable alerts" / "Alerts on". The release-date sender itself stays off via `lib/release-notify.ts` above.

Deliberately NOT done, so the flag stays a clean revert: `CRAFT_API_KEY` is still read by `lib/craft.ts` and still listed as required, the Craft client and all four Tracker components remain, and nothing was renamed.

**The gate: `npm run check:tracking-hidden`** (`scripts/check-tracking-hidden.mjs`, `FEED_BASE` defaults to `http://localhost:3000`; pass `--password` or set `FEED_PASSWORD` for production). Two halves. **Static**: every module that imports `TRACKER_CONFIGS` must also read `TRACKERS_ENABLED` — the landmine pin, because the easy way to accidentally un-hide the section is a NEW consumer that iterates the configs without checking. **Live**: asks a running instance for all 15 tracker URLs and requires a real 404 from each, having first asserted `/` is 200 so a dead server can't make the 404s pass for the wrong reason. Falsified at merge by flipping the flag back to `true`, rebuilding, and confirming exit 1 with 16 failures. It is deliberately **not** in `prebuild` — half B needs a server, and a check that skips its own assertions when one isn't there is worse than no check.

Trackers are backed by Craft.do collections fetched via the Craft Connect API (`lib/craft.ts`). Each tracker is configured in `lib/tracker-config.ts` with a `collectionId`, display options, and field mappings. `normalizeItems` in `lib/craft.ts` maps raw Craft items into `TrackerItem` objects (`lib/craft-types.ts`).

**Release dates**: `normalizeItems` extracts `releaseDate` from Craft properties. Music, movies, TV, and games all have a `release_date` (date type) property. Books uses `publication_year` (number type) instead — displayed as just the year. `TrackerCard` formats dates as "Mon DD, YYYY" for full dates.

The Craft schema for each collection also includes extra fields not currently surfaced in the UI (e.g. `genre`, `synopsis`, `runtime_minutes`, `in_plex` for movies; `number_of_songs`, `genre` for music; `length_in_pages` for books; `season` for TV). These live in `item.properties` and can be accessed if needed.

### Push notifications — Jobs is the live sender; release alerts are dormant

**Jobs pushes** (new roles, collector health — `lib/jobs/notify.ts`, see "Jobs"), through the same single subscription and `sendPush`. The gear menu's toggle ("Enable alerts" / "Alerts on") is therefore always shown again; it was hidden while tracker release dates were the only sender. Release alerts themselves are still behind `TRACKERS_ENABLED` (see above) and the rest of this section describes that flow as it works with the flag on. `POST /api/push/test` sends a test to the existing subscription — 🔴 it makes a real notification sound on the phone, so don't call it casually.

🔴 **A subscription the push service rejects for good is removed** (`sendPush` in `lib/push.ts`): 410/404 (expired) and `VapidPkHashMismatch` (Apple's 400 for a subscription created under a different VAPID key than the hub holds now). Found 2026-12-08: the stored subscription predated a key change, every push had been failing silently, and the gear menu still read "Alerts on". Now the menu falls back to "Enable alerts" and the Jobs status block says no device is subscribed. The fix on the phone is always the same: gear menu → turn alerts off (if shown as on) → Enable alerts.

Web Push via VAPID, powered by the `web-push` npm package. Single-user, so the subscription is stored in the SQLite `kv` table (key `push_subscription`).

**Flow:**
1. User taps "Enable alerts" in AppMenu (gear icon). iOS prompts for notification permission (user gesture required). The browser creates a push subscription and POSTs it to `/api/push/subscribe`.
2. Every poll cycle (~15 min), `fetchAllSources` calls `checkReleaseNotifications()` from `lib/release-notify.ts`. A date guard (keyed `release_notify_last` in the `kv` table) ensures it only runs once per calendar day in `NOTIFY_TIMEZONE` (America/Denver), and the run is deferred until the local hour is at or past `NOTIFY_HOUR` (8 AM) — otherwise server-time UTC would fire at Mountain-time midnight.
3. The checker fetches all 5 Craft tracker collections, compares each item's `release_date` against today (YYYY-MM-DD in the local tz), and sends **one push per releasing item** deep-linking to that item's detail page (`/trackers/{slug}/{itemId}`).
4. The service worker (`app/sw.ts`) handles `push` events (shows the notification) and `notificationclick` events. The click handler reuses an existing window if the PWA is open, but always calls `client.navigate(url)` first so the tap lands on the notification's destination — not wherever the user had left the app.

**Key files:**
- `lib/push.ts` — `getSubscription`, `saveSubscription`, `removeSubscription`, `sendPush` (backed by SQLite `kv` table)
- `lib/release-notify.ts` — `checkReleaseNotifications` (daily Craft scan + push dispatch, date guard in SQLite `kv` table)
- `app/api/push/subscribe/route.ts` — CRUD for the push subscription
- `app/api/push/test/route.ts` — `POST` sends a test notification
- `components/AppMenu.tsx` — the alerts toggle button ("Enable alerts" / "Alerts on") with permission state handling

**Environment variables:**
- `VAPID_PUBLIC_KEY` — also exposed to the client as `NEXT_PUBLIC_VAPID_PUBLIC_KEY` via `next.config.mjs`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT` — `mailto:` URI for VAPID identification

**Testing:** `curl -X POST http://localhost:3000/api/push/test` (requires an active subscription; in production, use the auth cookie or `inspect.mjs`).

### Comics — reading orders for the Marvel Comics app
A static catalog of reading orders (Hickman X-Men, Hickman's Avengers/Secret Wars, Fraction's Hawkeye, plus any fan list imported since), each issue tappable to hand off to the Marvel Comics app on iOS (the WEBTOON-built app that replaced Marvel Unlimited, which closed Dec 28, 2026). Two pages: `/comics` (storyline index) and `/comics/[slug]` (the checklist).

**Catalog is static, generated offline.** The source of truth is `comics/` in this repo: `comics/storylines.json` (display order) and one `comics/<slug>.json` per storyline (title, description, where the order came from, and each issue's `appIssueId`). `node scripts/generate-comics-data.mjs` turns them into the committed `lib/comics-data.ts`; it leaves out any storyline with an issue still unmatched, so a half-fixed import can't ship. New lists come from fan reading orders (the CBL files in github.com/DieselTech/CBL-ReadingLists, or a hand-written "Series (Year) #N" list) via `node scripts/comics-import.mjs`, which matches each issue to the app and must run on the Mac Mini (the app's API only answers from inside a real Chrome page). See `scripts/comics-data-pipeline.md`. The app does not fetch from Marvel at runtime. `check:comics` (in prebuild) gates the catalog, the matcher and the read-mark move.

**Read state lives in SQLite.** Table `comic_state` has one row per read issue (`issue_id` PK = `mca-<appIssueId>`, `read_at`). Marks made before Nov 2026 were keyed on the old Marvel Unlimited `digitalBookId`; `lib/comics-rekey.ts` moves them to the new keys on the first comics read after start (map frozen in `lib/comics-legacy-ids.ts`). Routes: `POST /api/comics/[id]/read`, `POST /api/comics/[id]/unread`, and `GET /api/comics/state` (the full read set, originally for MU Shelf's sync). The `/comics` index calls `getReadComicIds()` from `lib/queries.ts` to compute `read / total` per storyline.

**The app handoff is the load-bearing UX trick.** `www.marvelcomicsapp.com/issues/{id}` is the obvious URL but it isn't a universal link, so from the PWA it opens a web page. `components/ComicsClient.tsx` instead links the AppsFlyer OneLink the site's own "open in app" button builds (`goto.marvelcomicsapp.com/w9za?…af_dp=marvelcomicsapp://issueHome?issueId={id}…`) **as a plain `<a>` with no `target` and no `preventDefault`**. iOS treats that as a top-level navigation and hands off to the app. The PWA gets backgrounded; swiping back returns to the same scroll position.

**Important: do NOT replicate the FeedClient `target="_blank"` anchor pattern here.** The whole PWA-handoff section #2 below explicitly opens in the in-app browser — that's the wrong outcome for comics.

### Books — the EPUB library + OPDS + KOReader sync server
Serves the Xteink X3 (CrossPoint firmware) and Readest on iOS: an OPDS 1.2 catalog, the vanilla
KOReader-sync (kosync) protocol, an upload/manage UI at `/books`, and reading statistics at
`/books/stats` derived from the sync log. Replaced the Stump server
that ran on the Mac Mini (torn down per `BOOKS_PLAN.md` §11; requirements source was
`~/Code/stump/MAC-MINI-DEPLOYMENT-PLAN.md`). Files live at `data/books/<id>/book.epub` on the
Railway volume; `/Volumes/HDD/Books` on the Mini remains the master copy/backup.

🔴 **The invariant everything rests on: byte identity** (`BOOKS_PLAN.md` §4). The kosync document
key is a partial MD5 of the FILE BYTES (`lib/books/partialMd5.ts` — offsets `1024 << 2i`,
i = −1..10, 1024 bytes each), computed independently by every device. Consequences: the stored
epub is never rewritten in passing (metadata edits touch only the DB row; the ONE path that
changes a book's bytes is `replaceBookFile`, which re-keys progress — see "Editing the file
itself" below), the
download routes serve bytes untouched (no compression/rewrite middleware may ever wrap them), and
a *different copy* of the same title (re-rip, Calibre re-export) silently never syncs. Breakage
here has NO error surface — both devices keep reporting success against different keys.
`check:books:bytes` pins it: our hash vs an offline Python reference digest
(`books-fixture/expected.json`), verified 13/13 against Stump's Rust hashes at build-out.

🔴 **Auth: key-in-URL** (`/opds/{key}/v1.2/…`, `/kosync/{key}/…`), the shape proven against
CrossPoint by the Stump deployment — e-readers store one URL and cannot complete a challenge.
`BOOKS_API_KEY` env var, timing-safe compare, exempted from `middleware.ts` alongside
`api/hoops/import`, and like it **fails CLOSED when unset** (do not "fix" to match middleware's
fail-open). kosync user auth on top: `x-auth-user` + `x-auth-key` headers where the key is
**md5(password) computed client-side** — the wire value is fixed by the KOReader protocol and must
never be "hardened"; only the at-rest storage is (sha256 of the wire key, `kosync_users.key_hash`).
**Rotating the sync password:** `GET/POST /api/books/kosync-password` (cookie- or app-token-gated like every
other `/api/books` route; GET names the account, POST `{password}` rotates it via
`setPassword`). The hub renders the username nowhere else; the devices are the only other place
the username and password live, so after a POST every reader needs its stored password
updated. Added 2026-10-22; the gate `check:books:kosync` pins old-key-dies/new-key-lives.

🔴 **`kosync_progress.progress` is OPAQUE** — an EPUB x-pointer from CrossPoint/KOReader (richer
with char offset from Readest), stored and returned byte-exact, never parsed or normalized. This
opacity is precisely what Stump got wrong from the other side (its own app wrote Readium locators
and clobbered x-pointers — `~/Stump/stump-issue-draft.md`). `kosync_progress.document` is
deliberately NOT an FK to `books` — devices may sync sideloaded files; the UI joins to books on
`books.partial_md5` when they match. Single-user registration: `users/create` is open only while
`kosync_users` is empty. **One deliberate exception to opacity — catch-up positioning, below —
SYNTHESIZES new pointers; it never parses or rewrites a device-written one.**

**Catch-up positioning ("Catch up from the audiobook", `/books/[id]`).** Listening happens on
Audible; when it's time to hand back to the X3/Readest, you type or dictate a phrase you just
heard, the hub finds it in the epub, and one confirmed tap writes the position — the device jumps
forward on its next sync. Built AFTER measuring the alternative: mapping Audible's
`position_ms`/`percent_complete` through runtime is ±4 pages at best (measured on real
chapter-aligned books), needs Amazon device credentials on Railway, and chapter matching dies on
epubs with no usable chapter structure (4 of the first 6 real books). A phrase is exact and needs
no credentials.
- 🔴 `lib/books/xpointer.ts` is the ONE place a `progress` value is ever CONSTRUCTED. The dialect
  (`/body/DocFragment[N]/body/…/p[K]`; DocFragment 1-based over the FULL spine; element steps
  indexed 1-based among same-TAG siblings) was validated **byte-exact against all three
  paragraph-level pointers real devices had synced to production** before anything shipped.
  Readest's richer `text()[i].offset` form is deliberately never synthesized — paragraph
  resolution is what a heard phrase justifies.
- 🔴 **The search is built for DICTATION, not copy-paste** — the phrase arrives by ear, with no
  punctuation, approximate spelling, dropped words. Word-level fitting alignment (whole query,
  free start/end in the book, gaps cost rather than disqualify) with lyric-follow's fuzzy tiers
  (exact / shared-prefix ≥4 / one edit for ≥5 chars) plus diacritic folding (heard "smeagol",
  printed "Sméagol"). Substring matching is the wrong tool; it was the first implementation and
  was replaced.
- Routes: `POST /api/books/[id]/find-position` `{phrase}` → candidates with snippet/percentage/
  confidence (read-only); `POST /api/books/[id]/set-position` `{pointer, percentage}` → writes via
  **`putProgress`, the same single write path device syncs use**, so `reading_events` records the
  movement (device `"hub"`) and the stats try/catch protects this write too. 🔴 set-position
  refuses anything `isSynthesizedPointer` doesn't recognise — it must never become a general
  "write any progress string" endpoint, and specifically refuses the device's own `text()` form.
  409 when no kosync user is registered yet (never invents the account).
- **The gate: `npm run check:books:xpointer`** (in `prebuild`). Dialect pinned against an
  independent Python implementation (`scripts/gen_book_xpointer_reference.py`, html.parser —
  itself the implementation validated against the real device pointers; 26 sampled pointers in
  `books-fixture/expected.json` under `xpointer`, byte-compared). The committed fixture is flat
  (900 `<p>` directly under body, all identical text), so the check also builds a nested epub
  in-memory for section/div indexing and the dictation-damage behaviour: a half-misheard phrase
  must resolve to the same paragraph as the exact quote, and gibberish must return nothing.
  Falsification-tested: wrong sibling indexing, 0-based DocFragment, and fuzzy tiers removed all
  fail (the last one needed the half-misheard assertion — the milder damaged phrase passed on
  exact words alone, which is exactly the kind of vacuous check the falsification run exists to
  catch).

**The current page, for Audible's camera (`/books/[id]/current`).** The other direction from
catch-up: Keith reads in Sheafs and listens in Audible on the SAME phone, so Audible's camera
page-sync can't see the page. This view shows the epub's own text at the latest synced position —
large serif, dark on `paper` (a fixed token, light in every theme, because the camera is tuned for
print) — on a second screen, a page's worth at a time with prev/next (and ←/→), following each new
sync on its own (polls every 10 s and on tab focus; a new sync replaces even a nudged page). Linked
from the book page as "Current page" once a position exists.
- 🔴 `lib/books/pageText.ts` is the one place a DEVICE-written pointer is PARSED. It is read,
  resolved for display, and discarded — never written, normalized or stored, so the opacity rule
  above still holds for everything kosync stores. A pointer it can't resolve degrades to the synced
  percentage (held inside the pointer's chapter when that chapter exists), never an error.
- What it reads: Sheafs pushes `/body/DocFragment[N]/<path>/text().OFF` (OFF = UTF-16 offset into
  the BLOCK's whitespace-collapsed text — Sheafs' convention), CrossPoint the paragraph alone
  (opens on its first word), Readest/KOReader `text()[k].OFF` (read as an offset into the block;
  can land a few words early when k > 1). Blocks mirror SheafsKit's `ElementRole` (p/h1–6/li/pre/
  figcaption/caption/dt/dd/tr own text; text directly in a container is an implicit block with the
  container's path; split pieces keep counting via `base`). Paths: same walk as `xpointer.ts`.
- Sheafs pushes 20 s after the last page turn and immediately when it backgrounds — so switching
  to Audible on the phone is itself the sync this page picks up.
- A page opens at the paragraph holding the position (or its sentence, deep in a long paragraph)
  and underlines the synced word. Parsed books are cached by sha256 (4 entries) so the poll doesn't
  re-unzip; a replaced file is a new sha, never stale. Route: `GET /api/books/[id]/current-text`
  (`?from=N` = a page from word N), cookie-gated, read-only.
- **The gate: `npm run check:books:pagetext`** (in `prebuild`). `books-fixture/sheafs-alice.epub` +
  `sheafs-alice-reference.json` are copied from the Sheafs repo, where they are the reference
  Sheafs' converter is tested against: all 40 sampled pointers (Sheafs' `text().0` form and the
  index-less form) must land on the paragraph with that text; the device-validated pointers in
  `expected.json` must open on their paragraph; offsets/inline/split-container/fallback cases on a
  built epub; paging forward shows every word once in order. Falsification-tested: all-sibling
  indexing, ignoring the offset, 0-based DocFragment all fail it.

**Ask about what you've read (`/books/[id]/ask`).** Questions about a book in progress, answered by
Claude from the part already read: a chat page of its own, one click in from the book page ("Ask",
shown once the book has a synced position). 🔴 **The conversation is kept** — one thread per book in
`book_ask_turns` (`lib/books/askStore.ts`; FK to `books` with `ON DELETE CASCADE`, keyed by book id
so it survives a file edit), the same on every device. Each turn stores `words` (how much of the book
had been read when it was asked), and the page puts a line between questions wherever that moved:
"You read 12 more pages" (`progressNote` in `ask.ts`, at `PAGE_WORDS` a page like the stats; under
half a page says nothing; going backwards reads "You went back N pages"). "Clear" (confirmed) is the only thing that removes it.
- 🔴 **The model is sent the book's text before the position and nothing at or after it.**
  `lib/books/ask.ts` (**pure**, imports only types) owns the cut: `readSoFar(book, cutoff)` returns
  every word with a global index below `cutoff`. The cut errs toward less: the word the position
  names is withheld. Two positions, two resolvers in `pageText.ts`, one shared body (`locate`):
  - **The app's `until`** (Sheafs Hub, `POST {question, until: {pointer, percentage}}`, or GET
    `?until=&percentage=`): the END of the page on screen, i.e. its first unread character, resolved
    by **`resolveEnd`**, which is `resolvePosition` except that past the last word means
    `totalWords` (the whole book), not the last word. 🔴 Added 2026-11-15 because the synced
    position is the START of the page: Keith selected "desultory" on page 233 and the answer quoted
    chapter 6, since the page holding the word was never sent. A malformed `until` is a 400 (never
    quietly the synced cut); with `until` no synced row is needed. `cut: "until" | "synced"` in GET
    and the `meta` event says which was used (absent from an older hub).
  - **The latest sync** (the web page, older apps): `resolvePosition` (the same resolution the
    current-page view uses), so a reader partway down a page is "behind" by up to that page. No
    `until` and no synced position → 409, never the whole book.
- 🔴 **What it cannot do: remove what the model already knows about a well-known book.** The system
  prompt (`ASK_INSTRUCTIONS`) separates two kinds of knowledge: everything about the world OUTSIDE
  the book is welcome (allusions, quotations, history, jargon — the owner reads le Carré and asked
  for exactly this), and what happens in THIS book past the position is off limits, hints included.
  The second half is an instruction, not a guarantee, and the section says so on screen. The title and author
  are not sent separately (the book's own front matter is in the text, including its contents page).
- Route: `GET /api/books/[id]/ask` (the thread, whether asking is available, how many words would
  be sent; `?until=&percentage=` for the app's cutoff), `POST {question, until?}` → an NDJSON stream
  (`meta`, `text`…, `done` | `error`), `DELETE` (clear). Each POST logs `[api/books ask] book …: cut
  until at <pointer> … → words/total, precision`. Cookie-gated. The earlier turns come from the database, never from the request.
  `ANTHROPIC_API_KEY` unset → 503 with a reason (fail closed). Model `claude-opus-5-5` at effort
  `medium`, streamed through `@anthropic-ai/sdk`, with `fallbacks: "default"` (beta
  `server-side-fallback-2026-07-01`) so a safety-classifier decline on a violent novel is re-run on
  a fallback model instead of stopping.
- 🔴 **The answer is finished and saved even if the browser goes away** — the model call is not
  tied to the request's signal, because a phone put away mid-answer kills the request. The
  question is stored when asked and the answer when done; a refusal or an error removes the
  question, so the thread always alternates. A second question is refused (409) while one is
  pending. 🔴 A question orphaned by a restart or a deploy mid-answer is removed on the next read
  (`liveTurns` in the route: an unanswered question this process is not answering, per its
  in-memory `inFlight` set) — left to `PENDING_SECONDS` it showed "Reading" and refused new
  questions for five minutes with nothing running. The page re-reads the thread on coming back into view and polls
  while a question is pending, so an answer finished in the background (or asked from another
  device) appears on its own.
- **The page** (`components/BookAskClient.tsx`). 🔴 The question box is `sticky bottom-0` at the
  foot of a screen-tall flex column, NOT `position: fixed`: on iOS a fixed bar was left stranded
  mid-screen, over the text, after the keyboard went away (owner's screenshot, 2026-11-15). The
  newest question is scrolled to the top of the screen on arriving and when one is asked, and at no
  other time: not while the answer streams and not when it finishes (it is being read); a spacer under the
  thread gives the last question room to get there. Answers render the Markdown the model actually
  writes — paragraphs, `-` and `1.` lists with hanging indents, headings (`#` or a line that is only
  `**bold**`) as mono kickers, `>` quotes — through `answerBlocks`; a raw hyphen list was the other
  half of that screenshot. The prompt also asks for plain paragraphs over headings and lists.
- **Caching.** The text goes in `system` as chunks of `CHUNK_WORDS` (20,000) whose boundaries depend
  on the book alone, with cache breakpoints on the last full chunk and on the tail: follow-up
  questions read the whole book from cache, and after a day's reading every full chunk still hits.
  Cost, roughly: the first question on a 200k-word book near its end is about a dollar of input;
  follow-ups within five minutes are a few cents.
- **The gate: `npm run check:books:ask`** (in `prebuild`): the expected text is rebuilt from the
  parsed blocks and every cutoff of a built all-distinct-words book must match exactly; sampled
  cutoffs on `sheafs-alice.epub` and the 180k-word fixture; 40 real Sheafs pointers resolved and
  cut; **`until`**: an end pointer at the start and the end of every word of the built book, the
  end of a chapter and of the book (last word included), and a page ending before every word of
  Sheafs' 40 reference paragraphs at Sheafs' own offsets (2,327 places: 0 past Sheafs' page; exact
  where the two texts agree, ~80 a word short where Sheafs collapses the `&nbsp;` this parser keeps
  after a `<br>`); chunk stability; static pins on the route (text only through `readSoFar`, cut at
  `position.word`, `until` → `resolveEnd` else sync → `resolvePosition`, a malformed `until` 400 on
  both methods, the two refusals, history from the database, no `request.signal`); and the saved
  conversation in a throwaway database through the real store. `check:books:app-token` drives the
  `until` over the wire (the fake model must receive the page past the synced start, through
  Sheafs' text of its last paragraph, and no word of the next chapter; 9 malformed shapes → 400).
  Falsified at writing: one word past the cutoff, finishing the paragraph, and a chunk boundary
  that follows the position each fail it; for `until` (2026-11-15): the route ignoring it, `resolveEnd`
  as `resolvePosition`, `resolveEnd` one word late, and no validation each fail it.

**CrossPoint parser constraints** (each a silent failure; asserted by `check:books:opds`, whose
assertions are ported from `~/Stump/healthcheck.sh` and anchored on a committed snapshot of
Stump's device-proven feed, `books-fixture/stump-books-feed.xml`): ≤62 entries/feed page
(`PAGE_SIZE=50`), acquisition type EXACTLY `application/epub+zip` (strcmp), rel containing
`opds-spec.org/acquisition`, href containing `.epub`, pagination rel `previous` never `prev`.

**The "To Read" shelf** (`books.to_read` / `to_read_at`, additive migration). A per-book star in
the hub — on each grid cover and on the detail page — that puts the book in its own OPDS feed at
`{base}/to-read`, listed **first** in the catalog root with a live count in its summary.
🔴 **It exists for the DEVICE, not the hub: the X3 has no search**, so reaching a specific book
means scrolling the whole catalog, which stops being viable as the library grows. A shortcut buried
below the other entries would be a shortcut to nothing, hence the ordering. The shelf is ordered
**newest decision first** (`to_read_at DESC`) and deliberately *not* run through `sortForCatalog` —
re-sorting it by author is exactly what the shelf exists to avoid. Clearing the flag nulls
`to_read_at`, so re-adding puts a book back on top. An empty shelf still returns a valid empty
acquisition feed, never a 404, because the catalog entry is always advertised and must always open.
Toggled via `POST /api/books/[id]/to-read` `{toRead}` — its own endpoint rather than a field on
`PUT /api/books/[id]`, so `BookEdit` (the shape `check:books:metadata` reasons about) is unchanged.
🔴 `setToRead` is a **second write path into the `books` table**, and `check:books:metadata` says
nothing about it — so `check:books:opds` asserts there too that flagging leaves the file, its
sha256 and its `partial_md5` untouched. Flagging the book you're reading must be free.

**Metadata comes from the epub, never from the folder.** 🔴 Author/series are read from the
file's OWN internal OPF at ingest — `/Volumes/HDD/Books`'s `Author/Series/NN - Title.epub` layout
is for human browsing only, and the hub never sees it (the upload endpoint receives a bare
filename). Consequence: a book whose OPF lacks series data gets none however its folder is named,
and the fix is to edit it in the `/books` UI, which exposes every field. 🔴 That is safe to do
freely — and `check:books:metadata` is the gate that keeps it so: a metadata edit writes database
columns only and can never change the file, its sha256, or its `partial_md5`, so editing a book
you're currently reading cannot lose your place. (Falsification-tested by making `updateBook`
touch the file.) `SERIES_OVERRIDES` in `normalize.ts` handles the case where a re-ingested file
should get its series back automatically; one-off corrections belong in the UI, not in that table.

**Editing the file itself — a new cover, a fixed title — without losing anyone's place.** A DB
edit changes the hub and the OPDS listing, but once a book is on a device the reader shows the
FILE's own OPF title and cover. Changing those changes the bytes, so it changes the partial MD5
every device keys progress on — done naively, every position silently strands on a key no file
has. The path that does it safely (added 2026-10-28):
- `lib/books/epubEdit.ts` (**pure**) rewrites the OPF `<metadata>` (dc:title, dc:creator — drops
  the stale `opf:file-as` — calibre series metas / EPUB3 belongs-to-collection) and the cover
  image (in place when the format matches; renamed with references followed when it doesn't; a
  new manifest item + `<meta name="cover">` when the book had none). 🔴 **Never the spine, never a
  chapter, never `dc:identifier`** (font obfuscation keys off it): an x-pointer is DocFragment[N]
  over the spine plus an element path inside one chapter, so an edit that leaves both alone means
  every saved position is exact in the new file. It re-checks the spine on the way out and throws
  rather than emit a moved one. Images are sniffed by magic number. Refuses ADEPT. Deterministic.
- `replaceBookFile` (`store.ts`) swaps the bytes under the SAME book id (OPDS entry id, To Read,
  history all stay): archives the old file to `data/books/<id>/versions/<sha256>.epub`, writes the
  new one, then ONE transaction updates the row and calls `rekeyDocument(old, new)` (`kosync.ts`):
  the progress row and `reading_events` move to the new key (only the key column — no event is
  added or altered) and `kosync_aliases` gets old → new. 🔴 **kosync GET/PUT resolve the device's
  key through `resolveDocument` and ECHO the key the device sent**, so a device still holding the
  old copy reads and writes the same position as one holding the new copy, until it re-downloads.
  Aliases are kept flat and a current key is never an alias (a restore to an earlier version
  un-aliases it). A DB failure puts the old file back. `restoreVersion` undoes any replacement.
  `textChanged` in the result says whether the chapters differ (false for every epubEdit edit;
  true means a different text — progress carries but may land near, not on, the sentence; a new
  edition is better uploaded as a new book).
- Routes (cookie-gated): `POST /api/books/[id]/edit-file` (multipart `title/author/series/
  seriesIndex/cover`, or JSON without cover — the row gets the same values so listing and file
  agree), `POST /api/books/[id]/replace-file` (a file edited elsewhere; through
  `prepareForIngest` like an upload; `metadata=file` to take the row from the new OPF),
  `GET/POST /api/books/[id]/versions` (list / restore — a restore takes the row's metadata back
  from the restored OPF unless `metadata: "keep"`). **`scripts/edit-book.mjs`** drives them —
  `find`, `show`, `edit <id> --title … --cover img`, `replace`, `restore`, `download` — this is the
  tool for "put a new cover on X" / "fix this title" (FEED_BASE + FEED_PASSWORD, like push-books).
- OPDS cover hrefs carry `?v=<sha256 prefix>` (the route ignores it) so a client that cached the
  old cover for its hour sees a new URL. Each entry's `<updated>` moves with the replace; Sheafs
  uses entry id + `<updated>` to offer "Update" on a book it downloaded from the catalog.
- **The gate: `npm run check:books:edit`** (in `prebuild`). Falsification-tested 10/10: GET or PUT
  without alias resolution, GET not echoing the device's key, reading history not re-keyed, the
  self-alias kept on restore, aliases not flattened, the rollback removed, cover references
  rewritten by basename instead of resolved path, a chapter touched by the rewrite, a cover page
  added to the spine (caught by the gate's own spine assertion with the module's guard disabled).

**DRM: every upload is brought into the clear before it is ingested, or it is refused.** The
upload route runs `prepareForIngest` (`lib/books/prepare.ts`) on the raw bytes FIRST; nothing
downstream — `ingestBook`, OPDS, kosync, stats — ever sees an encrypted file. This is the seam
that will make an `.acsm` upload identical to an `.epub` upload from the user's side: the route
does not branch on file type beyond the accept filter, and the `.acsm` fulfilment step (not yet
built — step 2) slots in as a single call inside `prepareForIngest`, which then recurses through
the same decrypt path. 🔴 **It exists first as a guard against a silent failure with no error
surface**: measured on a real Adobe-DRM (ADEPT) epub, the old ingest path accepted it happily and
produced a "34-page" edition of a 400-page book — 13k words against a true 155k, a cover that was
139 KB of ciphertext stored as `cover.jpg`, and a catch-up phrase search that found nothing, with
every layer reporting success. Refusing is strictly better than ingesting broken, so a file that
can't be brought into the clear never reaches `ingestBook`.
- 🔴 **A DRM-free epub passes through BYTE-IDENTICAL** — no repack, no re-hash, so `partial_md5`
  is untouched (BOOKS_PLAN §4). Only an ADEPT file is rebuilt, and font-obfuscated epubs (which
  reuse `encryption.xml` with a different algorithm and carry no `rights.xml`) are *not* DRM and
  pass through untouched too.
- `lib/books/adept.ts` — detect (`inspectEncryption`) + strip (`decryptAdept`). ADEPT = content
  entries AES-128-CBC encrypted (deflated first, IV = first 16 bytes), the AES key RSA/PKCS#1-v1.5
  wrapped in `rights.xml` with the account key. 🔴 The decrypt logic is a faithful port of DeDRM's
  `ineptepub.py`, **corrected against a real Google Play Books fulfilment** (see the validation note
  below) — three things the port got from reality that a synthetic fixture would not have: (1) real
  Adobe `encryption.xml` carries **no `<Compression>` element** (an earlier version invented one);
  compression is implicit, so every entry is try-inflate-then-fall-back-to-raw. (2) The content key
  is **PKCS#1 unwrap then take the LAST 16 bytes** (`bookkey[-16:]`), not "exactly 16" — real keys
  can unwrap to a longer payload. (3) A separate `aes128-cbc-uncompressed` algorithm marks
  already-compressed payloads (video) that must NOT be inflated. 🔴 Unlike `epubMeta.ts`/
  `epubText.ts`, failure here is NOT benign — a half-decrypt would ingest as readable-looking
  garbage — so every failure throws `AdeptError` and the upload refuses. 🔴 **Wrong-key defence is
  inflate-based, and this is load-bearing**: Node's `privateDecrypt` does not reliably throw on a
  wrong key, and the naive "decrypted markup contains a `<`" backstop is far too weak (random bytes
  carry a `<` within 1 KB ~98% of the time — and a real CSS file legitimately has none, which
  false-*rejected* a perfect decryption). The strong signal is that a content document's AES
  plaintext is a valid DEFLATE stream (noise never is); the decryption is CONFIRMED only when at
  least one XHTML/OPF/NCX/SVG entry both inflates and reads as markup, and is refused otherwise. The
  deliberate cost: an all-STORED epub (which real producers never emit — content XHTML is always
  deflated) is refused even with the right key. Safe failure over shipping unverified bytes.
- `lib/books/zip.ts` — a minimal deterministic ZIP writer, because `adm-zip` (the reader) **cannot
  emit a conforming EPUB**: measured, it sorts entries alphabetically (so `mimetype` stops being
  first) and ignores a per-entry STORED override. `writeEpub` forces `mimetype` first + STORED and
  uses fixed 1980 timestamps, so a re-decrypt is byte-identical and can never mint a new
  `partial_md5` for an already-synced book.
- `lib/books/adeptKey.ts` — `ADOBE_ADEPT_KEY` env var (PKCS#8 DER, base64). Fail-CLOSED when
  unset, same convention as `BOOKS_API_KEY`/`HOOPS_IMPORT_TOKEN`: no key → DRM'ed uploads refused,
  DRM-free unaffected. 🔴 Becomes mostly vestigial once `.acsm` fulfilment lands (the hub will mint
  its own **anonymous** Adobe activation into the `kv` table — no account, no secret to rotate);
  structured now so the call sites never change.
- **The gate: `npm run check:books:drm`** (in `prebuild`). Builds an ADEPT fixture in-memory from
  `fixture.epub` — shaped like the real Google file (no `<Compression>`, `<ResourceSize>` instead,
  a deflated-XHTML body plus one `aes128-cbc-uncompressed` clip, and a 20-byte wrapped payload so
  last-16 is load-bearing) — and asserts decrypt-or-refuse: right key → word count matches the
  offline Python reference and every spine doc + the cover is byte-identical; the uncompressed clip
  decrypts without inflating; wrong key / no key / AES-256 / `.acsm` / non-zip → refused with a
  typed code and nothing left on the volume; clean + font-obf epubs pass through byte-identical.
  🔴 **What it cannot see, stated in the script header**: the fixture is self-built, so the gate
  proves the decryptor inverts our encryptor and loses nothing — it does NOT prove the on-disk-layout
  reading is right. No real ADEPT file can live in the repo (it would be a DRM'd book). Committed
  throwaway keys (`books-fixture/adept-test-keys.json`, not secrets) because a randomly generated
  "wrong" key made the wrong-key refusal probabilistic. Falsification-tested: **11/11** perturbations
  caught (guard removed, font-obf as DRM, inflate-confirmation removed, weak `<`-only canary,
  first-16 vs last-16, wrong IV, uncompressed force-inflated, AES-256 un-rejected, clock timestamps,
  mimetype not first/STORED, rights.xml retained).
- 🔴 **Real-file validation (the anchor the gate can't be, done once, 2026-08-18).** A real Google
  Play Books purchase was fulfilled to an encrypted epub (anonymous Adobe activation via
  Leseratte10's `acsm-calibre-plugin` standalone scripts, in a scratchpad venv — the `.acsm` token
  lives ~15 min, so fulfil within minutes of download), and `decryptAdept` produced a correct,
  readable book (right title/author, valid JPEG cover, plausible word count). The decisive check:
  its decrypted spine is **byte-for-byte identical** (same SHA-256) to an independent Python +
  pycryptodome reference decryptor over the same file — two implementations, different languages
  and crypto libraries, agreeing on real bytes. That confirms the layout reading; the gate then
  guards against regressions. This is exactly what surfaced the three corrections above.

##### ACSM fulfilment — uploading a `.acsm` is uploading a book

🔴 **The whole point: from the user's side there is ONE gesture.** Drop an `.epub` or an `.acsm`
on `/books` and a book appears. `prepareForIngest` resolves the difference — it fulfils the token
into the encrypted epub it names, then **recurses into its own decrypt path**, so there is exactly
one decrypt implementation and the two upload types cannot drift apart. The route branches only on
the accept filter.

An `.acsm` is a ~1 KB XML *download token*, not a book, and it **expires in about 15 minutes**
(Google Play Books). So fulfil promptly after downloading; an expired token is refused with a
message saying to download it again, because that is the actual fix.

🔴 **`accept="…,.acsm"` alone made the file unselectable ON THE PHONE, which is where the token is
downloaded.** iOS resolves each `accept` token to a UTType and filters the Files picker on the
result, and a file's type there comes from its EXTENSION — no iOS app declares `.acsm`, so the
token resolved to nothing, only `.epub` filtered, and a perfectly good fulfilment token sat in
Files greyed out. An unregistered extension gets a dynamic UTI conforming to `public.data`, which
is what `application/octet-stream` maps to, so that MIME type is listed alongside the extensions
and is the thing that actually makes the file pickable. It does **not** drag the camera and
photo-library options into the sheet the way dropping `accept` entirely would — UTType conformance
runs one way (an image conforms to data, data does not conform to image), so the picker still opens
straight into Files. 🔴 Because that admits anything in Files, the real gate is the server's:
`looksLikeBook` (`prepare.ts`, beside `isAcsm` so the name rule and the sniff can't drift) takes
the name first, then falls back to CONTENT — `isFulfillmentToken`, or the EPUB spec's STORED
`mimetype` entry at its fixed offset. Deliberately stricter than "PK": a bare `.zip` must not
ingest as a broken book, which is what `prepareForIngest` exists to prevent. The content half also
means a token the phone renames is still recognised for what it is.

- `lib/books/acsm.ts` — the protocol: (1) once per operator, POST credentials to `<operator>/Auth`
  then register via `<activationURL>/InitLicenseService`; (2) POST a SIGNED `<adept:fulfill>` to
  `<operator>/Fulfill`; (3) fetch and cache the licence service certificate; (4) download the epub
  and **inject `META-INF/rights.xml`** built from the reply's `licenseToken`. 🔴 Step 4 is what
  makes the file decryptable — the download carries no `rights.xml`, so without it `decryptAdept`
  would correctly refuse it as malformed. Deliberately does NOT notify the distributor: that only
  matters for returnable loans, and these are purchases, so a notify failure would be a confusing
  way to lose a book. 🔴 `ADOBE Digitial Editions` is a genuine typo **in ADE itself** and must be
  reproduced in the request — do not correct that spelling.
- `lib/books/adeptXml.ts` + `adeptSign.ts` — 🔴 **the crux, and the reason this is portable at
  all.** Adobe only answers a request signed over a byte-exact CANONICAL serialisation of the
  request tree: namespace URI + local name per element, attributes sorted, strings length-prefixed
  as **UTF-8 byte** counts, text trimmed and chunked at 0x7fff, each part preceded by a type tag,
  with `adept:signature`/`adept:hmac` excluded. One wrong byte and every fulfilment fails with an
  opaque server error naming nothing. That is why a real XML parser lives here while the rest of
  `lib/books/` reads XML with regexes. 🔴 The signature is **not** a standard RSA signature:
  textbook RSA over `00 01 FF..FF 00 <sha1>` with **no DigestInfo prefix**, so `crypto.sign()`
  cannot produce it (it is the obvious "cleanup" and it is wrong — the gate asserts the mismatch).
  The raw operation is `privateDecrypt` with `RSA_NO_PADDING`.
- `lib/books/adeptActivation.ts` — 🔴 **activation is PROVISIONING, not part of the loop.**
  Registering the (anonymous) Adobe account is one-time and needs PKCS#12 parsing Node has no
  native support for, so it is done once out of band and pasted in as `ADOBE_ADEPT_ACTIVATION`.
  That keeps ~900 lines of account protocol and a PKCS#12 implementation out of this codebase while
  the ongoing path stays entirely in the hub. 🔴 The blob holds **two unrelated RSA keys** —
  `signingKey` signs requests, `licenseKey` decrypts book content keys; swapping them fails
  confusingly. Operator/licence-service state accumulates in the `kv` table (key
  `adept_operator_state`), seeded from the blob's own lists.
- **The gate: `npm run check:books:acsm`** (in `prebuild`). Pins the canonicalisation and the
  signature against reference values from an INDEPENDENT Python implementation
  (`books-fixture/adept-hash-cases.json`, regenerated only by
  `scripts/gen_adept_hash_reference.py`, never by copying TypeScript output back in), plus the
  structural rules a rewrite would plausibly break and the parser behaviours the signature depends
  on. Falsification-tested **10/10** (signature not excluded, attributes unsorted, character-count
  length prefixes, untrimmed text, missing ASN_CHILD, namespace not hashed, unprefixed attribute
  taking the default namespace, wrong RSA padding byte, `crypto.sign`, serialiser dropping
  namespace declarations — the last one found a genuine coverage gap in the gate itself).
  🔴 **What it cannot cover: the live HTTP exchange.** Auth/InitLicenseService/Fulfill/download
  need an unexpired token and a network, so no build can replay them. Verified once by hand
  (below).
- 🔴 **Offline cross-check against a real request (2026-08-18).** Before any live call, the port
  was validated against the Python reference on the REAL Google ACSM: identical canonical SHA-1
  **and** a byte-identical signature — including when built by this codebase's own request builder,
  re-serialised ACSM and all. The riskiest part of the port was therefore confirmed **without
  spending a fulfilment token**, which is the technique to reuse if this ever needs reworking.

**File health — the checker card on `/books/[id]`.** A pure read over the stored bytes
(`lib/books/health.ts`) that answers "is this file actually a working book?": leftover DRM
(reuses `adept.ts`'s `inspectEncryption`, so font obfuscation is never flagged — the two can't
disagree), ciphertext spine documents (🔴 the retroactive sweep for ghosts ingested BEFORE the
upload-time DRM gate existed — the "34-page" failure with no error surface), no/sparse text,
mojibake (UTF-8 read as Latin-1), artifact characters (U+FFFD / controls / private-use),
OCR damage (digit-in-word, split hyphens, scanno tokens, stray single letters — the English-only
signals are gated on the MEASURED language, and the stray-letter one has its own rules, below), a book that **is not in English** (or whose text and
`dc:language` disagree), and a missing/sparse TOC (flagged only on books ≥10k words; a short story doesn't
need chapters). Findings are red/amber/info, each a MEASUREMENT with its number, and one red
cause suppresses the downstream noise (a ciphertext book doesn't also nag about covers). Healthy
renders as one quiet line, deliberately — no dashboard. 🔴 **Diagnoses, never repairs**: the only
remedy the card ever offers is "replace the file, which is a new book with a fresh sync
identity" (byte identity, §4) — with ONE exception, `language-mismatch`, which a metadata edit
fixes for free (`lib/books/healthRemedy.ts`'s `METADATA_FIXABLE` / `needsReplacementFile`; the
card's footer is gated on it, so a wrong two-letter tag never tells you to re-download a
perfectly good book). The report is cached in `books.health_json` — computed at ingest,
lazily backfilled on the next detail-page open (the `word_count` pattern), and the JSON carries
its own `version` so a `HEALTH_VERSION` bump re-checks every book instead of trusting stale
verdicts. A **Re-check** button on the card (`POST /api/books/[id]/health` →
`recheckBookHealth`) recomputes on demand over a current cache — already-uploaded books need no
button for their FIRST check (the lazy backfill covers it); this is for re-running at will, and
it goes through the same single write path so every guarantee below holds. 🔴 `getBookHealth`
(`healthData.ts`) is a THIRD write path into `books` (after
`updateBook` and `setToRead`) and carries the same guarantee: one DB column, file/sha256/
partial_md5 untouched, `updated_at` not bumped; a missing file reports red but is NEVER cached
(a volume restore could bring the bytes back). **The gate: `npm run check:books:health`** (in
`prebuild`): a clean in-memory multi-chapter book must produce ZERO findings, each damage
perturbation exactly its finding and nothing else, plus the read-only persistence assertions in
the `check:books:metadata` mold. Stated limit (in the script header): fixtures are self-built —
no real OCR-mangled or DRM'd book can live in the repo — and the thresholds are judgment calls
pinned only at their boundaries. 🔴 The language half is the exception and has to be: text built
from the detector's own word lists would verify itself, so it runs against
`books-fixture/language-samples.json` — real passages from **11 Project Gutenberg books in seven
languages, labelled by Gutenberg's own catalogue header**, regenerated by
`scripts/gen-language-samples.mjs` (network needed to regenerate; the gate only reads the JSON).
Falsification-tested **8/8** originally (ADEPT suppression removed,
font-obf flagged as DRM, markup test weakened to the `<` canary, language gate removed, TOC
length gate removed, health check rewriting the file, stale version served, file-missing cached),
plus **14/15** for the language check — the 15th (folding diacritics before scoring) is
deliberately UNCAUGHT and was the useful one: it proved an overclaim in the source comment, since
folding costs 0.2–3.1 points of the winner's rate and changes no verdict on any of the 11 books.
The comment now records the measurement instead of the claim. A second probe (dropping the
near-tie MARGIN) went undetected until the check grew the mixed-language case it had never
exercised.

##### 🔴 Stray single letters — the signal that cried wolf on Tolkien

The weakest of the four OCR signals, and the only one with rules, because it flagged a perfectly
good book. **The Return of the King** (210,909 words) reported *"278 OCR-style artifacts — 13 per
10k words. Likely a scanned or re-ripped source"* and was **DEGRADED** on the card, with no OCR
damage in it whatsoever. What it actually had, measured:
- **94 in Appendix E, "Writing and Spelling"** — an essay whose SUBJECT is individual letters
  ("C has always the value of k even before e and i"). One file of 132.
- **~96 of the `c .` form** — circa in the chronology tables, where this file's typesetting puts a
  space before the period, so the abbreviation arrives as two tokens.
- **78 abbreviations and elisions** — "see p. 1351", "Vol. I p. 6", hobbit dialect "a lot o' beer",
  "one of them 's in charge". Stripping trailing punctuation turned each into a bare letter.
- A few of Sindarin's `o` ("silivren penna míriel o menel").

Three rules now, each measured (`countStrayLetters`): the token must be **bare** (a real OCR split,
"t he", leaves no punctuation attached, so this costs the true signal nothing); a letter followed by
a lone `.`/`,` is an abbreviation; and 🔴 **the hits are ignored entirely when CONCENTRATED** —
a scan is damaged in every chapter, an appendix about letters is damaged in one, so
`STRAY_MIN_DOC_SHARE` (25% of spine documents, applied only at `STRAY_MIN_DOCS` = 8+) is what
separates damage from subject matter. Return of the King showed the signal in **7 of 132 documents**.

Measured after the fix: real English prose (Alice, Pride and Prejudice, Madame Bovary) **0.0 per
10k**, Return of the King **0 findings**, and a book split once per 100 words in every chapter
**29 per 10k**, still amber. 🔴 **The accepted cost, stated: damage confined to one chapter of a
dozen is now missed.** Better than calling Tolkien a bad scan.

🔴 **Severity is a RATE, never an absolute count.** The old rule was `total >= 50 || rate >= 5`, and
the absolute half made every long book amber on its own length — 50 hits in a 210k-word book is 2.4
per 10k, which is nothing. `OCR_AMBER_TOTAL` is gone; `check:books:health` pins a 128k-word book
with 60 hits at **info**.

##### Is this actually an English book?

The library is English, and a file that isn't is invisible to every other check in the
report: it unzips, its spine resolves, it has plenty of prose and a full TOC, and it reads as a
perfectly healthy book right up until you open it on the device. `lib/books/language.ts` measures
the language of the TEXT and compares it with what the file CLAIMS. Two findings, at most one per
book: **`not-english`** (info — a fact about a library that is otherwise entirely English) and
**`language-mismatch`** (amber — the text and `dc:language` disagree, and the device picks
hyphenation and dictionary lookup from the tag).

🔴 **The sharper reason it exists is the OCR gate.** The English-only signals (the scanno list,
the stray-single-letter test) used to be gated on the DECLARED tag, which is exactly what a
mislabelled file gets wrong, and it failed in both directions: measured on the gate's own Don
Quijote passage, a Spanish novel tagged `en` scores **288 stray single letters** — every ordinary
"y" and "o" in the book — and was reported as OCR-damaged; an English novel tagged `de` silently
skipped the scanno list that would have caught its real damage. The gate is now the MEASURED
language, with the declared tag only as the fallback when there is too little text to measure, and
`check:books:health` pins both directions (asserting the Spanish passage really does carry the
signal before asserting it is not reported, so the case can't pass for the wrong reason).

**How it measures, and why not a dependency:** the share of tokens that are FUNCTION WORDS. They
are the most frequent words in any language, closed-class so the list can't go stale, and their
share is stable across authors and centuries — measured on the fixture, real English prose runs
**50–54%** and every other language scores **1.4–6.3%** on the English list. A language-detection
package would be more precise on a single sentence and buy nothing on a book. Non-Latin scripts
(Cyrillic, Greek, CJK, Arabic, Hebrew, Devanagari, Hangul, Thai) are caught by ALPHABET first,
before any word is counted.

🔴 **It refuses to guess, in four separate places, and each is pinned.** Under
`MIN_WORDS_FOR_VERDICT` (200) there is no verdict at all. A near-tie is no verdict: `MARGIN`
(1.5×) is what makes a half-English, half-Dutch book return *nothing* rather than a coin toss —
measured, a 40/60 mix scores 25.0% and 26.3%, a ratio of 1.05. A text that matches no known
language is reported as "does not read as English" but is **never NAMED**. And 🔴 **an accusation
requires a name**: the amber `language-mismatch` fires only when the check can say what the text
actually IS, so unnameable text tagged `en` gets the info line stating its number, never "tagged
English, reads as some other language" — a claim no measurement here supports, and far more
likely to mean damaged text than a lying tag. The repo's own `books-fixture/fixture.epub` (180k
words of `word0 word1 …`, tagged `en`) is the gate's case for it. `tagLanguageCode` maps only the
seven languages this check can actually measure, so an unrecognised tag (`ru`, `ja`) never becomes
an accusation either.

Known limits, stated rather than smoothed: a bilingual book is scored on its dominant language (or
gets no verdict, per the margin); the sample is STRIDED across the whole text, not taken from the
front, precisely so an English copyright page can't outvote the novel; and the seven-language
list is the seven it can name, not the seven that exist.


**Key files:** `lib/books/partialMd5.ts` (the hash — do not touch), `epubMeta.ts` (regex OPF
extraction; failure falls back to filename, never fails ingest), `normalize.ts` (author/series
rules + `SERIES_OVERRIDES`, ported from `~/Stump/organize-books.py`), `store.ts` (CRUD + ingest,
content-addressed dedupe on sha256; `replaceBookFile`/`restoreVersion`, the one bytes-changing
path), `epubEdit.ts` (**pure** — OPF + cover rewrite, never the spine), `opds.ts` (pure XML emitters), `kosync.ts` (protocol
semantics), `apiKey.ts` (the credential gate); `store.ts` also carries `listToRead`/`setToRead` for
the To Read shelf. File health: `health.ts` (**pure** — the checker), `language.ts` (**pure**, imports
NOTHING — the function-word language detector; asserted, the `pages.ts` lesson),
`healthRemedy.ts` (**pure**, imports NOTHING — which finding a metadata edit fixes, read by the
client card) + `healthData.ts` (the cached
read / lazy-backfill edge). DRM path: `prepare.ts` (the upload boundary — `prepareForIngest`, the ONE place
`.acsm`/`.epub` converge and the ghost-book guard lives), `adept.ts` (detect + strip ADEPT),
`zip.ts` (deterministic OCF-conforming writer, since `adm-zip` can't emit one), `adeptKey.ts`
(which key decrypts, activation-over-env), `acsm.ts` (ADEPT fulfilment over the network),
`adeptXml.ts` + `adeptSign.ts` (the canonicalisation and signature the whole exchange rests on),
`adeptActivation.ts` (the provisioning blob + operator state). Routes: `app/opds/[key]/v1.2/[...path]/route.ts`
(catalog/feeds/search/file with Range support/cover), `app/kosync/[key]/[...path]/route.ts` (the
five kosync endpoints), `app/api/books/*` (cookie-gated manage + `kosync-import` for the Stump
migration). UI: `app/books/*`, `components/BooksClient.tsx` (grid + upload + on-screen device
setup incl. the two silently-failing settings: CrossPoint matching=Binary / Readest checksum=File
Content), `components/BookDetailClient.tsx`. Scripts: `push-books.mjs` (bulk upload; idempotent),
`gen-language-samples.mjs` (refetches the real Gutenberg passages the language check is anchored
on; FAILS if Gutenberg no longer reports the language it expects, rather than silently recording
the new label), `migrate-stump-progress.mjs` (one-time; carries `koreader_progress`+`end_percentage` only, ignores
Readium `end_locator`, never rolls back a newer device position, ends by asserting every migrated
hash resolves to a catalog book). Relative `.ts` imports in `lib/books/` follow the hoops
convention so plain node runs the check scripts against the real modules.

#### Books app API (`BOOKS_APP_TOKEN`) — the hub's book features for a native app

A private build of Sheafs (the iOS reader) uses the hub's book features (finding the hub's book
for the file it has open, To Read, metadata edits, the ask thread, reading stats) without the hub
password. **The contract the app is built against is `docs/books-app-api.md`**: every endpoint,
request and response field, NDJSON event and error status. Change it in the same commit as any
route it lists.
- **Auth:** `Authorization: Bearer <BOOKS_APP_TOKEN>` on `/api/books/*`, checked in `middleware.ts`
  right after the cookie check by `appTokenAllows` (`lib/books/appToken.ts`). A right token is let
  through **exactly as the cookie is**, so no route behind it knows or cares which it got.
  🔴 That means the token reaches the WHOLE `/api/books` surface, including `DELETE`, upload,
  replace-file and `kosync-password`, not just the endpoints the contract lists.
- 🔴 **Four rules, each pinned against the real middleware:** a dedicated var (never `FEED_PASSWORD`,
  never `BOOKS_API_KEY`, and neither stands in when it's unset); **fail CLOSED** (unset or blank =
  every bearer refused; the `HOOPS_IMPORT_TOKEN` convention, opposite to `FEED_PASSWORD`'s, which
  still waves everything through in local dev before the token is consulted); **scoped** to
  `/api/books` and `/api/books/…` (look-alike prefixes like `/api/bookshelf` are out, and so is
  any path with an encoded dot, slash or backslash, since none is needed and the router may decode
  one differently from how the scope check reads it); **the cookie path is unchanged** (a valid cookie wins whatever the
  header says).
- 🔴 **It is checked IN the middleware, not by exempting `/api/books` from the matcher** the way
  `api/hoops/import` / `opds` / `kosync` are: an exemption would make every `/api/books` route
  responsible for its own auth, and none of them has any.
- 🔴 **Edge runtime:** `appToken.ts` imports nothing. Node's `crypto.timingSafeEqual` isn't
  available in middleware, so `tokensEqual` hashes both sides with Web Crypto (fixed 32 bytes,
  which also hides the length) and XOR-accumulates with no early exit.
- **New endpoints:** `GET /api/books/by-md5/{partialMd5}` looks a book up by its kosync key
  **through `resolveDocument`**, so a device's copy from before a file edit still finds the book
  (`matchedAlias: true`). It returns `{ book, matchedAlias, aliases, sync, history }`, built the
  way `/books/[id]` builds its page (latest sync from `listProgress`, `getBookHistory`). File
  health is left out on purpose: its first read unzips the book, and it is a diagnostic.
  `GET /api/books/stats` returns `{ stats: getReadingStats(), pageWords, timeZone }`. 🔴 It makes
  the page's own call and must never compute a number itself, so the app and `/books/stats` can't
  disagree.
- **The gate: `npm run check:books:app-token`** (in `prebuild`). It drives the real `middleware()`
  with `NextRequest`s and the real route handlers in a throwaway DB. That needs
  `scripts/lib/ts-resolve-hooks.mjs`'s `next/*` mapping: Next 14 has no `exports` map, so ESM
  can't resolve a bare `next/server`. External anchors: the lookup uses the OFFLINE Python partial
  MD5 from `expected.json` and must find the title, author and series in that file's OPF, and the
  stats pages are checked against the Python word count. The ask stream runs against a fake
  Anthropic SSE server on `127.0.0.1` (via `ANTHROPIC_BASE_URL`). Falsification-tested 10/10 at
  writing: scope dropped, fail-open when unset, a prefix compare, a `FEED_PASSWORD` fallback, the
  encoded-path guard dropped, `api/books` exempted in the matcher, the middleware check removed,
  by-md5 without alias resolution, stats computed at another instant, the ask `done` event renamed.
  It cannot measure timing; constant time is by construction.

#### Reading statistics (`/books/stats`)

A streak, a year heatmap, finish projections and badges — all derived from the kosync log, none
of it entered by hand. Entry points: the `Stats` link and streak strip on `/books`, a per-book
history block on `/books/[id]`.

🔴 **`kosync_progress` cannot answer a single historical question, which is why `reading_events`
exists.** That table is ONE UPSERTED row per document — every sync destroys the position it
replaces, so "when did I read" is not recoverable from it at any later date. `reading_events` is
an append-only row per sync, written inside `putProgress` from the previous position read *before*
the upsert overwrites it. Consequence worth stating plainly: **history begins the day this
shipped**; nothing earlier can be reconstructed, and the UI dates its own record rather than
implying otherwise.

🔴 **The history write is wrapped in a `try/catch` inside `putProgress`, and that is load-bearing.**
Statistics are decoration; the reading position is the product. A missing table or a locked DB must
cost a number on a page, never a reader's place in a book. `check:books:stats` falsifies it by
DROPping `reading_events` and asserting the PUT still stores and returns the position.

🔴 **Three rules keep the numbers honest, each pinned by the gate** (`lib/books/readingEvents.ts`):
an UNCHANGED position writes nothing (KOReader/CrossPoint re-PUT the same position on a timer while
a book merely sits open — recording it would light up the streak for days nobody read); the FIRST
sync of a document is a `'baseline'` with delta forced to 0 (the device is announcing where it
already is, and crediting it books a migrated library's entire past to one afternoon); and `delta`
is stored SIGNED but never subtracts from a day's pages (going backwards is a re-read, not
un-reading). `computeReadingStats` counts only `kind='read'` events as activity.

🔴 **Day bucketing goes through `Intl` with an explicit `America/Denver`, never `floor(ts/86400)`
and never server-local time.** Railway runs UTC, so a 9pm page turn is already tomorrow there — an
evening reader's streak would show gaps on days they actually read, and DST's 23/25-hour days
drift on top. The gate anchors this on the real 2026 transitions (re-derived from the second-Sunday
/ first-Sunday rule, not hardcoded) and asserts the naive bucketing DISAGREES.

**Pages come from the epub's own text.** `books.word_count` (additive migration; NULL = never
attempted, 0 = attempted and empty so a broken file isn't re-unzipped forever) is filled at ingest
and backfilled lazily by `getReadingStats`. A page is `PAGE_WORDS = 387`, printed on screen next to
the numbers.

🔴 **`PAGE_WORDS` is MEASURED, and 250 is the trap.** 250 words/page is the *manuscript* convention
(a double-spaced typescript page), not a printed one — it put The Two Towers at **621 pages against
a real 352-page edition**, which is how the error surfaced: the page said "403 pages to go" on a
book with 229 left. The real value comes from the only ground truth available: some EPUBs carry
their print edition's own pagination as `epub:type="pagebreak"` anchors plus a nav `page-list`, and
two books in `/Volumes/HDD/Books` have one. Pooled (total words ÷ total real pages, not a mean of
per-book ratios): *The Two Towers* 155,347 w / 352 pp and *Call for the Dead* 47,621 w / 172 pp →
202,968 / 524 = **387**. The derivation and its limit live in `pages.ts`'s header — those two books
disagree by **60%** (277 vs 441 w/p), so any single book lands within roughly ±20% of its printed
edition, and the UI says so rather than implying a count. Re-measure and move the constant if more
page-list books arrive; `check:books:stats` pins the value and asserts it stays within 20% of the
Two Towers ground truth, so it can't drift back to a tidy-looking number. **Deliberately NOT done:**
paging a page-list book exactly while others are estimated — every book is measured the same way so
totals stay comparable.

🔴 **`PAGE_WORDS` lives in `lib/books/pages.ts`, which imports NOTHING** — sourcing it
from `epubText.ts` (the tidy-looking place, next to the counting) drags AdmZip into the client
bundle and shipped **182 kB** of zip library to `/books/stats` with everything still working
perfectly. Only the bundle size ever said so; `check:books:stats` now pins it statically.

🔴 **A sync timestamp records WHEN THE DEVICE PUSHED, not when the reading happened — and on the
X3, pushing is MANUAL.** The owner taps it about once a day, in the evening, when handing off to
Readest on the phone, and the overwhelming majority of reading is on the X3. This single fact is
why several obvious-looking statistics are *deliberately absent rather than merely unbuilt*. Each
was built, found to be measuring the push, and removed:
- **Sittings / session lengths.** Clustering syncs reconstructs the shape of the *pushes*. One push
  a day means every sitting spans zero minutes. There is no duration signal in this data — not a
  weak one, none. (Took `SESSION_GAP_MINUTES`, the `Session` type, `records.longestSession`, the
  `Marathon` badge and the per-book "Sittings" tile with it.)
- **Time of day.** An hour histogram plots when sync was tapped, so it reads "you read most at 8pm"
  regardless of when the reading happened. (Took `byHour`, `localHour`, and the `Night Owl` /
  `Dawn Patrol` badges.)

`check:books:stats` pins their **absence** structurally — no `sessions`/`byHour` on the model, no
`longestSession` on `records`, none of those badge keys, and no clock/session helper in the source
— because each one renders as a confident, plausible number that measures the wrong thing.
Falsification-tested by reintroducing each; all caught. Replacements that *are* derivable from
day-and-progress: `Double Century` (200 pages in a day), `Comeback` (resume a book after 30+ days),
`Series Sweep` (finish two from one series).

**The known distortion is stated on screen, not smoothed away:** a day's progress lands on the day
it was *pushed*, so reading spread over two days can arrive as one big day — a quiet Monday beside
a double Tuesday. Spreading a delta backwards across the days it "probably" covers would be
inventing data. Days, positions and pages are measured; nothing else is claimed. Finishing is a
CROSSING of `FINISH_THRESHOLD` (0.97 — readers stop short of 1.0), not a state, so a device idling
at 99% doesn't re-finish a book on every check-in.

🔴 **The forecast rate is GLOBAL — one figure for the reader, divided into each book's remaining
pages — and it must stay that way.** It was per-book first, which sounds more precise and was
useless: a book had to survive `MIN_RATE_DAYS` (3) separate days inside the 21-day window to earn a
forecast, so the feature could only ever fire on the books being read *slowly*. This reader puts a
Discworld away in two days, and those never qualified at all. The evidence belongs to the reader,
so a book opened this morning is forecast on its first sync — and an **unopened** one can be too
(`/books/[id]` on a never-synced book shows what the whole thing costs, since nothing about the
forecast comes from the book beyond its page count). The cost, accepted: a dense book is projected
at the same rate as an easy one. Pages are word-normalised, so prose density partly washes out; how
fast this reader moves through a given author does not, and no arithmetic recovers it from a log
where the fast books never accumulate evidence of their own. Read a per-book number as "if this
book got all of your reading" — with several on the go each is optimistic while their **sum** is
right.

🔴 **Two denominators, deliberately, because the push distortion above hits exactly one of them.**
`perCalendarDay` divides by the FIXED window, so days off count against it and it becomes a real
date ("around Sep 2") — a weekend of reading arriving in one Sunday push moves only the numerator,
so it cannot be skewed by bunching. `perReadingDay` divides by days actually read, answers "how
many more evenings", makes no calendar claim, and *is* exposed to that bunching. The UI shows both
(`approx. 3 days of reading · around Sep 2`) rather than picking one and being wrong about the
other. `check:books:stats` measures the asymmetry directly: the same 600 pages spread over four
pushes vs. bunched into three leaves `perCalendarDay` identical and moves `perReadingDay` 150→200.
Still refuses thin evidence — under `MIN_RATE_DAYS` days in the window there is no rate and no
forecast anywhere, rather than a confident wrong date.

**Key files:** `lib/books/stats.ts` (**pure** — no DB, no fs, `now` always passed in, so the gate
drives it with streams whose answer is known independently; keep it that way; `readingDaysFor` /
`calendarDaysFor` / `finishLabel` are exported so a shelf estimate and a Now Reading estimate share
one implementation), `readingEvents.ts` (the recorder + baseline seeding), `statsData.ts` (the only
impure edge; 🔴 `getBookHistory` runs the model **twice** on purpose — the FORECAST from the whole
log because the rate is global, the TOTALS from this document's events alone because "pages read"
on a book's page means that book. Collapsing it back to the one filtered run it used to be silently
restores per-book rates on the detail page; the gate pins both halves), `epubText.ts` (spine-walking
word count), `pages.ts` (the page convention, dependency-free). UI: `app/books/stats/page.tsx`,
`components/BooksStatsClient.tsx`. Reference generator: `scripts/gen_book_wordcount_reference.py`
(Python `html.parser` + `ElementTree` — an independent implementation whose answer is committed to
`books-fixture/expected.json` under `text`; regenerate only when the fixture epub is rebuilt, never
by copying the TS output back in).

#### The Discworld reading map (`/books/discworld`)

The printed "Discworld Reading Order Guide 3.0" as a pan-and-zoom map, filling in with colour as
the library is read. Its own section (Contents / ⌘K read "Discworld"), also linked from the `/books`
header. Drag to pan, pinch or ctrl-scroll to zoom, `+`/`-`/`0` on a keyboard, tap a coin for a
sheet with the book's status and the mark buttons.

**Two sources of truth, and the manual one outranks the sync.** Every node's status is DERIVED on
each render — from the library (`books`), the sync positions (`kosync_progress`) and the finish
crossings the reading-events model already computes. `discworld_state` stores only what the reader
has said BY HAND, and only where they have said it.
🔴 **A hand mark wins in both directions, including when it is *less* advanced than the sync.** The
event log only began the day it shipped (see `lib/db.ts` on `reading_events`), so most of a
lifetime of Discworld is invisible to it and has to be assertable by hand; a mark a later sync could
overwrite would make the map lie about the one thing the reader stated directly. Clearing a mark is
a **DELETE**, so the node goes back to being answered by the sync rather than pinned to the old
verdict. 🔴 The sync path must never write this table — `check:books:discworld` asserts `kosync.ts`
and `readingEvents.ts` don't know it exists.

🔴 **`series_index` is the primary match key, not the title, and that came from a measurement.**
The reader's real *Men at Arms* epub carries the `dc:title` `"Pratchett, Terry - Discworld 15 - Men
at Arms"` — it matches no node at all, and only its index places it. Titles are the fallback (plus
per-node `aliases`, e.g. the US "The Color of Magic"), used when a row has no series data. When a
Discworld-flagged row's two keys disagree the index wins, as a deliberate tie-break. A Discworld
book that matches nothing is **reported on screen**, never dropped — a book the map can't see is
otherwise indistinguishable from one you haven't read.

**Finishing is the same crossing the stats use** (`FINISH_THRESHOLD`, 0.97), imported rather than
re-declared — 🔴 the gate asserts `discworld.ts` contains no threshold of its own, because a second
copy of 0.97 can drift away from the one the streak and the heatmap share. A synced 0% is `owned`,
not `reading`: opening a book once on the X3 is not reading it. A finished book re-opened at 3%
stays finished, because the events log remembers the crossing where the upserted percentage cannot.

**`pubOrder` is an external fact and the poster's layout is not.** The graph, node positions and
solid/dotted connections are a hand transcription of the poster and are meant to be edited; the 41
canon novels, their order and their years are not. 🔴 `LAYOUT` (cell size, coin radius, viewBox)
lives in the pure module beside the coordinates **so the gate can assert things about the
picture** — no two coins overlapping (a coin under another can never be tapped, so it can never be
ticked), no sequence label written across the row it names (the bug the first draft shipped with:
"RINCEWIND NOVELS" straight through The Colour of Magic — invisible to every other assertion and
caught only by a screenshot), nothing off-canvas at Fit, **every arrowhead landing outside the coin
it points at**, and **every margin label keeping room for its arrow into the row** (`seqShift`'s
whole purpose — shrink it and no collision assertion notices, but the renderer silently stops
drawing all nine arrows). 🔴 `labelCharWidth` is MEASURED in the browser and rounded up to the worst
case: Almendra SC runs 16.1 units/char on "Civilizations" and 21.8 on "Novels", so character count
is a poor proxy for proportional type and the bound has to hold for the widest ratio — the canvas
carries the extra left margin that costs.

**The gate: `npm run check:books:discworld`** (in `prebuild`). Anchored on things true
independently of the code: publication order and years written down a second time in the check
itself; the canon being CLOSED (Pratchett died in 2015, so nothing may postdate The Shepherd's
Crown); geometry; and `books-fixture/discworld-opf.json` — metadata read out of the reader's own
epub files by Python (`scripts/gen_discworld_opf_reference.py`, zipfile + ElementTree), never by
this codebase. Falsification at merge: **14/14** perturbations caught (transposed publication
order, a 42nd novel, the sync overwriting a less-advanced mark, a cleared mark pinning its verdict,
the match keys reordered, an unplaceable book silently dropped, stacked coins, an absent book
reading as finished, 0% counted as reading, a re-opened book un-reading itself, the threshold
re-declared, a dangling edge, the module losing its purity, companions counted as novels) plus the
two geometric ones. Re-run after the parchment restyle at **18/18**, and two of the three new
geometric assertions FAILED that run and had to be strengthened: the arrow check recomputed the
renderer's formula (so it verified itself, and its shaft-length assertion was true by construction
of the clamp), and `seqShift: 0` is not a collision at all. The fixes are `trimEdge()` moving into
the shared pure module, an assertion about arrowheads landing outside their target coin, and one
about the label arrows still being drawn. 🔴 The 15th probe — **reordering the match keys — initially went UNDETECTED**,
because the mangled title matches nothing and falls through to the index either way; only a row
whose two keys point at *different* nodes pins the choice. It also surfaced an overclaim in the
source comment, since what is load-bearing is having both keys, not their order.

##### The parchment restyle

Styled to a Claude Design handoff (`Discworld Map.dc.html`, project *Discworld design improvements*)
after the printed guide's own look: glossy rimmed coins with a hand-pinned wobble, red arrows
trimmed to the rims with arrowheads, wax-seal read badges, gold studs for hand marks, Almendra /
Almendra SC display type, and a shield-swatch key. Two variants — **parchment** (light) and
**parchment at night** (dark: candlelit vellum, gold ink, coins that glow once read).

🔴 **The two variants are ONE implementation.** Every colour and opacity that differs is a
`--dw-*` CSS variable defined per theme in `globals.css` (three blocks: `:root` dark,
`[data-theme="light"]`, and the `prefers-color-scheme` copy for `auto` — emitted from one string so
the two light copies can't drift). There is **no theme branch in the component**, so Auto works with
no JS and nothing can hydrate wrong. Fonts are loaded in `app/layout.tsx` via `next/font` but
referenced only by this section.

🔴 **The pan/zoom transform moved from an SVG `<g>` to an HTML layer** wrapping both the SVG and a
positioned text overlay, so coin titles are real HTML and get `text-wrap: balance` and the browser's
own line breaking instead of hand-broken `<tspan>`s. Consequence: `tx`/`ty` are now plain screen
pixels (no viewBox conversion), and `baseScale` is measured from the box with a `ResizeObserver`
rather than hardcoded — "Fit" means the same framing on a phone and a desktop.

🔴 **Trimming the arrows to the coin rims does not fit the poster.** The two trims sum to 132 units
and the closest pair of coins is 129 apart, so eight edges must be clamped or their arrows point
BACKWARDS down the reading order. `trimEdge()` lives in the pure module — shared by the renderer and
the gate, because a copy of the arithmetic in the check would only ever verify itself. It reserves
the minimum visible shaft FIRST; scaling both trims by `len/need` (the obvious version) still leaves
every short edge too short, which the gate caught on all eight.

**Deviations from the handoff, all deliberate:** the design's spinning ring replaced the old
progress arc, but the percentage is measured data off the device sync and the map is the only place
it appears — so it is kept as a **second circle at a deliberately different circumference**: the
dashed ring orbits at r = 71 and the progress arc rides the coin's own **rim** (r = 58, the coin
radius), so a part-read book visibly fills in with gold from the top. Layering them at the SAME
radius was tried first and is the version to not go back to — a small percentage just hides beneath
a dash, and at any percentage the two read as one ring to decode. Nor can the second band go
*outside* the dashes: the closest pair of coins is 129 units apart against a 58-unit radius, so
anything past r ≈ 71 crosses into the neighbouring coin. Two bands 5 units apart are invisible
(measured, on a screenshot); rim-to-ring is 7 apart edge to edge at different stroke weights. The `owned` coin keeps
its **dashed rim** — the design separates "in your library, unread" from "not in your library" by rim
opacity alone, which isn't legible at Fit across 55 coins. `--dw-label-faded` is `#c9b58f` rather
than the design's `#a08a6c`, which measures ~3.5:1 on the night vellum. And the sheet keeps the
richer honesty content (the sync/mark disagreement line, the absent-book explanation, the library
link) over the design's single status line.

**The ageing pass (a later deepening of the same restyle):** `AGE_TEXTURE`/`AGE_STAINS` in
`DiscworldMap.tsx` are a turbulence tile (vellum mottle + thresholded foxing blotches +
anisotropic fibre grain) plus fixed water rings and blots, painted as the FIRST child of the
pan/zoom layer — inside the layer so the stains travel with the sheet rather than floating as a
viewport wash, but UNDER the drawing: the first version multiplied over everything, and stains
tinting the coins and seals read as transparent objects rather than aged paper (user-reported).
Paper foxes; enamel and wax on top of it do not. Stain colours are deliberately
theme-independent; only `--dw-age-op` differs per theme. Wax seals are built like the object: a deterministic lumpy blob
(`waxBlobPath`) with gravity-obeying drips (`waxDrips`), the `dw-seal-grad` radial wax gradient
(`--dw-seal-hi`/`--dw-seal-lo`), a pressed matrix impression (offset dark/light rings), an
embossed check, and a per-coin tilt — all seeded from the node's index, never random, so SSR and
client agree. Coins get `dw-coin-dome` curvature shading (`--dw-dome-op`). 🔴 The hand-inked
arrow look is a second fainter "retrace" stroke on a different bow plus per-edge width jitter —
an feTurbulence+feDisplacementMap roughen was considered and REJECTED because a displacement
filter over the whole edge layer re-rasterises ~1900×1440 units on paint and janks pinch-zoom on
the phone, the primary device. The candle wash flickers at night via `dw-flicker` (opacity-only,
compositor-cheap); its amplitude vars are 1 in the light theme so daylight stays still with no
theme branch in the component.

Animations (`dw-pop-in`, `dw-spin-ring`, `dw-seal-in`, `dw-burst-out`, `dw-bob`, `dw-flicker`)
live in
`globals.css` because each coin needs its own stagger delay, which a Tailwind utility can't carry.
🔴 All of it is decoration — the map is fully legible and usable with none of it running — so a
`prefers-reduced-motion` block disables them, scoped to `dw-*` so it can't silence the rest of the
hub. Verified both ways (0 running under reduce, 2 running normally, before `dw-flicker` joined).

**Key files:** `lib/books/discworld.ts` (**pure** — the graph, `LAYOUT`, `trimEdge`, `seqArrowSpan`,
`matchLibrary`,
`autoStatus`, `resolveStatus`, `computeDiscworldProgress`; imports NOTHING, asserted, so the gate
drives the real module and the client bundle stays small — the `pages.ts` lesson),
`discworldData.ts` (the only impure edge), `components/DiscworldMap.tsx` (the SVG map; zoom/pan is
hand-rolled, no dependency. 🔴 Node selection is a **hit test on `pointerup`**, NOT an `onClick` on
the coin: panning needs `setPointerCapture`, and capture retargets the synthesised click to the
capture element, so a click handler on the `<g>` fires unreliably). `app/books/discworld/page.tsx`,
`app/api/books/discworld/[nodeId]/route.ts` (POST a mark, DELETE to clear).

### Hoops — the NBA simulation studio
🔴 **Two areas since 2026-10-29 (owner).** Hoops is its own group in Contents with two sections
(`lib/sections.ts`): **Scores** (`/hoops/scores`, `g n` — the real NBA off ESPN: scores, standings,
teams, players) and **Sim** (`/hoops/sim`, `g i` — the hoops-sim studio; lands on Projections).
Each area has its own tab row in `HoopsNav` (`area="scores" | "sim"`, `SCORES_TABS` / `SIM_TABS`,
also the `1..n` key order) and the header links across to the other. Every sim route moved under
`/hoops/sim/…` and standings under `/hoops/scores/standings`; the old paths (`/hoops/matchup`,
`/hoops/teams`, `/hoops/players`, `/hoops/game`, `/hoops/projections`, `/hoops/standings`, and
everything below them) redirect in `next.config.mjs`, so old links and bookmarks still land. Older
paragraphs below still use the pre-split paths; read `/hoops/X` as `/hoops/sim/X`.

An NBA sim & what-if studio as its own section, built to the plan in `HOOPS_PLAN.md` (tracking epic: GitHub #63). **Shipped so far: milestone 1, the read-model spine (#64) — `/hoops/teams` and `/hoops/teams/[tri]`; milestone 2, the RNG parity + engine port (#65, #66) — `lib/hoops/{rng,philox,blake2b,engine}.ts`; the Mac Mini PUSH endpoint (#73, wire contract kad-air/hoops-sim#24) — `POST /api/hoops/import`; milestone 3, the matchup + box score (#67) — `/hoops/matchup` (originally `/hoops`) and `/hoops/game/[runId]`; and the player rankings — `/hoops/players`, which is also what finally carried the bundle's offence/defence value split into the read model.** The engine now runs from a screen. Next up: the studio (#69), with the design spike (#68) ahead of it.

**Zero runtime dependency on the Mac Mini for READS.** Same shape as `/comics`, scaled up: heavy work (fitting a possession model against a 20GB DuckDB over 8TB of parquet) runs offline in `~/Code/hoops-sim`; what ships here is a bundle plus a TypeScript port of the engine. The Mini reaches OUT to push that bundle (below) — the hub never calls back to the Mini.

**🔴 Byte source, as of #73: the Mini PUSHES via `POST /api/hoops/import`; `hoops-data/*.json` is now a cold-start FALLBACK only, not the production path.** Before #73, the only way a fresh bundle reached the hub was a `git commit` of `hoops-data/*.json` plus a redeploy (`uv run hoops export-hub ~/Code/keith-hub/hoops-data` from `~/Code/hoops-sim`, still how `hoops-data/README.md` describes regenerating the COMMITTED files, still exercised by `npm run check:hoops`/`check:hoops:fixture` against whatever's on disk). Going forward, the phone/Mini pushes a fresh bundle directly and the DB updates without a deploy at all. `lib/hoops/data.ts` (`loadBundle()`) still reads the committed files with `fs` from `process.cwd()`, but it is called from exactly ONE place now: `lib/hoops/import.ts`'s disk-seed path.

**Cold-start choice, stated explicitly: committed bundle as fallback, volume state wins once anything real has landed.** `hoops_params.import_source` ('seed' | 'push') records which family produced the live data. `ensureHoopsImport()` (every hoops read, memoized per process) checks this FIRST: if it's already `'push'`, disk is never even read — a real push is permanently authoritative for the life of that Railway volume, so a stale committed bundle from a later `git push` to `main` (still possible during the transition) can never silently clobber a live push on the next redeploy. Until the first push, behaviour is unchanged from before #73: a redeploy carrying a refreshed committed bundle still auto-imports it (content-hash comparison, `writeBundle` in `lib/hoops/import.ts`), which is what keeps a fresh Railway volume non-blank on `/hoops` before the Mini has ever pushed.

**The wire contract (kad-air/hoops-sim#24) is capability-negotiated, asymmetrically on purpose.** `lib/hoops/contract.ts` is the ONE place the receiver's supported `SUPPORTED_FEATURES`/`SUPPORTED_PRICING_VERSION`/`REQUIRED_CONSTANTS` live — an unknown `feature` in the pushed envelope REJECTS (naming it), an unknown `constant` is silently ignored (the sender may add freely), a `constant` this receiver needs but doesn't get REJECTS (naming it, never defaulted), a `pricing_version` higher than supported REJECTS, a `generated_at` older than what's stored REJECTS (stale-replay protection), and an unchanged `content_hash` is a NO-OP (200, no rewrite). 🔴 `NO_CONTRACT_FALLBACK` in that file is the ONE named place a bundle with no `contract` block at all (the sender, kad-air/hoops-sim#23, may land after this receiver) gets treated as `pricing_version: 1, features: ["symmetric_off_def", "absorption"]` — do not inline that default anywhere else. The route also tolerates a bundle whose top-level `constants` block hasn't been promoted out of `hoops_params.json`'s own nested `constants` yet, merging in `hoops_players.json`'s `replacement_per36` (see `app/api/hoops/import/route.ts`'s own comment) — this merge is inert the moment the sender ships a real top-level `constants` block.

🔴 **`POST /api/hoops/import` auth deliberately diverges from `middleware.ts`'s `FEED_PASSWORD` convention, in the opposite direction.** A dedicated `HOOPS_IMPORT_TOKEN` env var (bearer, timing-safe compare via `crypto.timingSafeEqual`, length-checked first so it can't throw on a mismatched length), never `FEED_PASSWORD` — different blast radius, and a machine credential has to be rotatable without logging every device out of the hub. The route is exempted from `middleware.ts`'s matcher (alongside `api/auth`) and does its own auth entirely — **and fails CLOSED when `HOOPS_IMPORT_TOKEN` is unset**, the opposite of `middleware.ts`'s deliberate fail-OPEN when `FEED_PASSWORD` is unset (fine for a human cookie gate in local dev; would be a public endpoint that rewrites the entire read model here). Do not "fix" this divergence to match the middleware — it's commented in both files as deliberate. Generate the real token with `openssl rand -hex 32`, set it in the Railway dashboard and as a plain env var on the Mini (never behind `op` — see the global `CLAUDE.md`'s note on why a Mini push flow can't wait on a Touch ID prompt nobody's there to give).

**Transactional — validate the whole bundle, then swap in ONE SQLite transaction.** `lib/hoops/bundleValidation.ts`'s `validatePushedBundle` runs BEFORE the write (30 known franchises present and no others, every team ≥8 rostered players, the exact 1,230-game regular-season schedule count, no tied result, at least one line) — found necessary by falsification while building this: `decodeParams` alone validates `hoops_params.json`'s own internal shape and says nothing about whether the other five files have a PLAUSIBLE AMOUNT of content, and a bundle truncated to 5 players (of a real ~530) sailed through it and wrote successfully before this check existed. Beyond that gate, `lib/hoops/import.ts`'s `writeBundle` already runs inside `db.transaction()`, which rolls back on any thrown exception (e.g. better-sqlite3 refusing to bind a field a malformed row is missing) — a truncated or invalid bundle leaves the previous read model completely intact, verified directly by falsifying both gates and confirming the read model was bit-for-bit unchanged after each rejected POST.

**`generated_at` is surfaced, not just imported.** `HoopsMeta.generatedAt` (`getHoopsMeta()`, `lib/hoops/queries.ts`) already rendered on `/hoops/teams` before #73 ("Exported: <date>" in `components/hoops/TeamsClient.tsx`) — what changed is that `hcaPts`/`replacementPer36`/`valueAsOf` moved from a live `loadBundle()` (disk) read to columns on the `hoops_params` row itself (`import_source`/`hca_pts`/`replacement_per36`/`value_as_of`/`pricing_version`/`features_json`/`constants_json`, added by an additive migration in `lib/db.ts`), so they reflect whichever byte source is actually live instead of silently reading stale disk bytes forever once a push has happened. 🔴 **A pre-#73 DB row has `hca_pts IS NULL`** (added by the migration, never backfilled by a no-op hash match) — `importHoopsData`'s no-op check requires `state.hasScalars` in addition to a hash match, specifically so an existing production row backfills those columns on its very next boot instead of `meta.replacementPer36` reading `null` forever (which would throw on `app/hoops/teams/[tri]/page.tsx`'s `meta.replacementPer36.toFixed(2)`) — found and fixed by testing against a real pre-migration local DB, not assumed safe.

🔴 **Read-model tables are rewritten wholesale; user tables are never touched.** `hoops_params`/`teams`/`players`/`schedule`/`results`/`lines` are projections of the bundle (pushed OR seeded). `hoops_scratch` and `hoops_runs` are the user's own (roster experiments, saved sims) and the importer deliberately does not `DELETE` them. **Data flows one direction only: Mini → hub.** A roster edit made on the phone must never write back to hoops-sim's `data/roster_edits.json`, which drives the CLI — that's a two-writers-one-file bug that's very hard to see afterwards.

🔴 **`off - def` is the team's strength, not `off + def`.** hoops-sim's own convention (`rosterratings.py`: "off = +strength/2, def = -strength/2"), and `sim.py` consumes the halves separately as `home_off + away_def`. A positive `def` means points *allowed* above average, so a good defence reads negative. `netOf()` in `lib/hoops/rating.ts` is the single implementation; don't "fix" the minus sign. `lib/hoops/pricing.ts` (below) carries the same convention for RAW, uncentered strength.

**Honesty carries that are correctness, not polish** (every one of these is printed on hoops-sim's CLI output today and has to render in the UI): the ratings-mode choice is exposed with its caveat on screen, never as a tooltip; player value is labelled a model estimate with its as-of date; roster minutes are labelled pre-normalisation. The plan's ">30% roster churn" caveat can't be computed — the export doesn't carry churn — so instead of transcribing hoops-sim's league figure as if it had been measured here, the UI shows the *actual* |results − roster| disagreement from today's bundle (median/max, and a per-team flag above 5 pts). When the engine lands, the variance-honesty note and a visible, shareable `run_id` join this list.

**The pricing fixture (#24's last section) — RETIRED in Wave 1 cleanup (2026-12-31).** `lib/hoops/pricing.ts`, `hoops-data/hoops_pricing_fixture.json`, and `check:hoops:pricing-fixture` had zero runtime callers (`allocateMinutes` was inlined into `lib/hoops/boxscore.ts`), and retiring them unblocked `use_composition=True` on exported `roster`/`blend` ratings. Also in Wave 1: `app/api/hoops/{boxscore,teams}` and `app/hoops/sim/game/[runId]` now fall back to `resolveRatingMode()`, and the ad-hoc `has*`/`*Settled` schema-migration probes were collapsed into a single `RECEIVER_SCHEMA_VERSION` (`lib/hoops/contract.ts`).

#### Hub v2 — the Split, the Depth Chart and nightly strength (2026-09-02)

Three things the site had never had, all gated on `contract.features`, all taught here BEFORE hoops-sim was allowed to send them. Sender's half and the measurements: `~/Code/hoops-sim/docs/milestones/hub-v2.md`.

🔴 **THE DEPLOY ORDER IS THE WHOLE DESIGN.** `checkFeatures` REFUSES a publish carrying an unknown token — it does not degrade, it rejects, and the site keeps serving whatever it had. So this receiver deploys first and hoops-sim's `exporthub.FEATURES` flip is a separate commit cherry-picked afterwards. **Never add a token to hoops-sim's list before the matching `SUPPORTED_FEATURES` entry is LIVE on Railway.** The reverse order takes the hub's data down.

| token | what this receiver does with it |
|---|---|
| `symmetric_off_def` | v1: price a roster edit as `off = net/2`, `def = -net/2` |
| `split_off_def` | v2: price it per side, from `value_off_per36`/`value_def_per36` |
| `depth_chart_minutes` | v2: allocate minutes off the fitted rotation curve, not proportionally |
| `nightly_strength` | v2: prefer the last-ten-games team read when pricing a game |
| `season_projection` | 2026-10-28: the bundle carries `projections.json`, hoops-sim's nightly rest-of-season projection; `/hoops/projections` renders it. Display only — nothing is priced off it. See "The rest-of-season projection" below |
| `goto_scorer` | v3 (2026-09-06, hoops-sim issue #73): a team built around one big scorer is worth more than its five men summed — add `star_goto_premium × (clamp(leading scorer's share of projected points, star_goto_share_band) − star_goto_league_share)` to a roster's raw strength, the share projected from each man's `pts_per36` over his allocated minutes, summed in ascending order. Net only; the tilt (game totals) never moves. Seven fixture cases (`v3 goto …`), including one that proves the port charges NOTHING when the token is absent. `pts_per36` ships on every player but is not stored in `hoops_players` yet — nothing on the site prices at runtime; the site's team ratings are transported from hoops-sim, which carries the term once its `FEATURES` flips |
| `projection_history` | 2026-11-11: the bundle carries `projection_history.json`, every night's projection this season (nightly files plus nights the sender rebuilt back to opening night); it REPLACES the stored season and the sim team page charts it. Display only. See "The projection's season" below |
| `partial_schedule` | 2026-10-28: `hoops_schedule.json` may carry FEWER than 1,230 games if it accounts for every missing one (`n_pending`, `pending_per_team` × 30, `pending_window`) and the arithmetic closes to 82 a team. No new file. Without the token the exact-1,230 rule stands. See "The partial schedule" below |

`SUPPORTED_PRICING_VERSION` is 3 since the go-to round (was 2). Rule 4 is one-directional, so **every bundle hoops-sim sends today still imports and is still priced the v1 way** — which it will be until the flip lands. Two negotiation rules were added, both about a bundle being ACCEPTED and then priced wrongly (the failure nobody sees on screen): `checkFeatureCoherence` refuses `symmetric_off_def` and `split_off_def` together, and `checkFeatureConstants` refuses a DECLARED feature whose constants are absent while never demanding an undeclared one's (`FEATURE_CONSTANTS`) — which is what keeps a v1 bundle importable forever.

**What changed in `pricing.ts`, in basketball terms.** A player's offence now lands on his new team's offence and his defence on its defence, instead of half his net landing on each — under the old formula every team's two sides were mirror images, so the site projected the same total points for every matchup in the league. And minutes come off the fitted rotation curve rather than each man's own average, because a real rotation is top-heavy: a star arriving in a trade slots near the top of the chart instead of stranded at bench-tier rank. 🔴 The NET is still computed by the untouched lines and is never derived from the two sides, which is what makes it structurally impossible for the split to move a margin or a win probability.

🔴 **The dressed-list cut is deliberately NOT ported and stays server-side.** hoops-sim's own trade pricer (`price_trial_move`), `whatif` and `seasonwhatif` all price an edit through `team_net_rating`, which takes no availability at all — the dressed weighting is applied only by the 30-team baseline pass whose output we transport. Porting it would give this hub a pricing function no hoops-sim surface has, which is exactly the second-implementation trap the fixture exists to prevent.

🔴 **A known non-portable edge, recorded rather than hidden:** hoops-sim's `_depth_chart_rank_key` builds its calibration by sorting a Python SET, whose iteration order for EQUAL values is hash-derived and not reproducible here, so two teammates with exactly equal `value_per36` can order differently on the two sides. Distinct values — every real roster, every fixture case — are byte-for-byte matched. Also: `depthChartBlend` must emit its map in RANK order, because the renormalisation that follows sums floats in iteration order; that one is guarded by a comment, not by the fixture, since a reassociation difference (~1e-15) sits below its 1e-6 tolerance by construction.

**Nightly on `/hoops/teams`.** A fourth lens beside Results/Roster/Blend: each team re-priced from the men who actually played its last ten games, mixed with the season-long results rating. Three refusals that are correctness, not polish — a team with no read is stored **NULL, never 0** (a zero reads as "exactly average lately"); the lens is offered **only when all 30 teams are covered** (`availableRatingModes`, pure, in `rating.ts` so the client and the plain-node build check can both reach it — a half-covered table is two different questions in one column); and the page **names** the teams the read abstained on. The on-screen disclosure says it is a MARGIN read only: a team's contribution to a game's total is carried through from the Results rating unchanged. Whether the site may PRICE a game with it is the sender's call, carried as `nightly_priced`; the block ships either way, so the number is visible before it is trusted. `run_id` gained mode code `n` (position 2 — the court code `n` for neutral is position 1, so they cannot collide) and every historical id still resolves.

**Three build gates**, all appended to `prebuild` AFTER `check:books:discworld` (do not reflow that line): `check:hoops:contract` (negotiation; its first case is the literal v1 contract block and it must sail through), `check:hoops:pricing-fixture` (16 cases in two families, plus eight backward-compatibility pins recorded before hub-v2 so a v1 regression is convicted even if the sender's own numbers moved with it), `check:hoops:nightly` (the real schema, the real importer INSERT, the real rating helpers, and every run_id mode × court combination). Falsification at merge: 10 receiver probes, 10 caught — one only after a REAL HOLE was found and the CHECK repaired (clamping the rank-key interpolation at a single end still passed, i.e. a star arriving better than anyone already on the roster would have been projected for the worst man's minutes; a new fixture case now reaches that branch).

🔴 **Two decision pins in `check-hoops-players.ts` were RE-DECIDED, not softened.** The scope guard used to grep `pricing.ts` for the string `value_off_per36` — a pin that fails the build the day the receiver is legitimately taught the split. It now asserts the BEHAVIOUR (a symmetric bundle prices `tilt` exactly 0 and `off` exactly `net/2` even when every player carries a real split; the same roster under the split prices a non-zero tilt, so "gated off" is distinguishable from "not implemented"; and the split never moves the net) — strictly stronger, since a grep never proved any arithmetic. The absence-tolerance check likewise now asserts coverage when the bundle carries stack ratings, and forces the absent branch by STRIPPING the fields from real rows, so that branch is exercised on every build instead of only while the exporter happened not to ship them.

#### What moved (nightly movers) — 2026-09-02

The nightly rating is one number and one number cannot say why. A team page now names the men behind it: the gap between the nightly read and the SAME roster priced off its season-typical minutes, split one piece per player, biggest three shown. Milwaukee reads 6.6 points a game below its own season-typical price and the block says 3.2 of that is Giannis Antetokounmpo not having played one of the last ten. Sender's half and the measurements: `~/Code/hoops-sim/docs/milestones/nightly-movers.md`.

**The data.** Display fields under each team's `nightly` block, **no wire token** (the `value_off_per36` / explain-sidecar precedent), plus top-level `nightly_league_typical_shift` and `nightly_movers_note`. Here: `nightly_movers_json` + four scalars on `hoops_teams`, `nightly_league_typical_shift` on `hoops_params` (additive migrations), a **sixth** no-op marker in the importer (`hasMovers`, read off the BLOB column so an existing volume backfills once), `getTeamMovers(tri)` and `NightlyMeta.leagueTypicalShift` in `queries.ts`. `getTeamRows()` still returns the raw row; nothing but `getTeamMovers` parses the JSON column.

🔴 **Four numbers the copy must keep apart, and only three of them are related.** `delta_pre_mix` is the team's WHOLE gap and the FULL decomposition sums to it exactly; `movers_delta_sum` is the sum over the three SHOWN, which can legitimately EXCEED the whole gap when the men below cancel (Boston: +1.5 shown against a +1.2 team gap); `delta_post_mix = delta_pre_mix × (1 − results_w)` is the share that survives the mix into the nightly number. `nightly_vs_results` is a FOURTH quantity that these men do not decompose, so the page never quotes it and the read model does not store it.

🔴 **`athlete_id` −1 is the "next man up" absorption slot, not a person** — rendered as dim text, never linked to a player page that cannot exist. 🔴 And `back` is an AVAILABILITY word, not a minutes word: a returning man's delta can be negative if he is below replacement and taking a bigger share (Ousmane Dieng, MIL, back at 32.4 minutes a night against 9.8, −1.40). The league-wide drift (this build, 1.3 points a game lower off ten games than off a season) is printed apart from the movers precisely so it is charged to nobody's name.

Gate: `npm run check:hoops:movers` (appended to `prebuild` at the END, after `check:hoops:matchup`). It reads the importer's own `run(...)` argument list and demands the blob's slot binds the serialised block **by position**; round-trips MIL and BOS through the real schema and the real INSERT, plus a team with no read that must come back NULL; and over the committed bundle asserts the sort, the count, both sums, the mix identity, the abstain rule and the −1 rule. Two REAL-basketball anchors from `espn_player_box` (hoops-sim's, not this bundle's movers): Giannis is Milwaukee's biggest mover, `out`, none of the last ten; Tatum is Boston's, `back` — each clear of the runner-up by more than 1.2 a game, and if either leaves the league the failure says the ANCHOR LIST is stale rather than blaming the decomposition. **11/11 falsification probes caught, one only after a REAL HOLE was found and the CHECK repaired**: the marker assertion grepped the whole file for `moversSettled` and stayed green when the term was deleted from the no-op `if` and left declared above it — it now reads the CONDITION.

##### Early season: movers against LAST season (2026-10-30)

Keith's rule: "this should be early movement versus last year until we have the appropriate
sample size." With 4–5 games played the "last ten" and "season-typical" halves read the SAME
games, so every card shipped all zeros ("0 men moved it; these are the biggest", Doncic "playing
less — 28.4 min a night against 28.4 on the season"). hoops-sim (the sender, on a branch) now
declares per team, inside the nightly block: `movers_baseline` (`season_typical` — ≥ 10 games
played, the card as it was — or `last_season` — fewer than 10: this season's games against each
man's minutes a night across LAST season's schedule, any team), `movers_state` (`moved` |
`nothing_moved`, the latter with an empty `movers` list), two more `direction` values (`new` — no
baseline minutes, a rookie or a man who sat out; `same` — equal minutes, a 0.00 row the sender
never ships), no 0.00 rows at all, and a league count `nightly_movers_last_season_teams`.

🔴 **The receiver was never going to REJECT that bundle — it was going to mislabel it.** Measured
before the change: no zod/enum/CHECK on any of these; the importer stored the movers blob verbatim
and ignored the new fields; the card then read a 5-game team as "last 10 games … season-typical
minutes", a `nothing_moved` team as "0 men moved it; these are the biggest … Those 0 account for
+0.0", and a `new`/`same` row with NO phrase at all (the `moverPhrase` switch had no default, so the
row rendered a name and a number and nothing under them). Three new nullable columns on
`hoops_teams` (`nightly_movers_baseline`, `nightly_movers_state`, `nightly_games_played`) and one on
`hoops_params` (`nightly_movers_last_season_teams`), additive migrations, bound by the importer.
**No no-op marker**, deliberately: the fields ride INSIDE `hoops_teams.json`, which is in the
content hash, so a bundle carrying them can never match a stored hash from one that did not — and
NULL reads as the only reading an older bundle ever had (`season_typical` / `moved`).

🔴 **Every sentence of the card lives in `lib/hoops/movers.ts` (pure, imports only types).**
`moversFromRow` is the one parse (getTeamMovers calls it) and `whatMovedCopy` returns the card as
data — `nothing` (one plain line, "Nothing has moved this team's number yet.", with every other
field empty), `lead`, `rows`, `accounts`, `drift` — and the page renders exactly what comes back,
with no copy or branch of its own (the gate greps the page for any). Under `last_season` the lead
is "Early season: priced off the men who have played LAL's first 5 games, this team reads X points a
game better than the same men at their minutes last season.", every row says "last season" ("new
this year — A min a night", "hasn't played yet — B min a night last season"), and the league-drift
line says "off this season's games so far than off last season". Under `season_typical` the copy is
today's exactly, except that equal rounded minutes read "same minutes — A a night", never "playing
less". A `nothing_moved` row with NO blob still renders the one line (a null there would say "we
never looked"). An unknown baseline string from a sender ahead of this receiver falls back to the
old reading rather than dropping the card.

`check:hoops:movers` grew: the two INSERTs' new slots by position (`hoops_params` columns now
checked as `bundle.teams.<col>` generically), the new-sender rules over the bundle when it declares
them (baseline ⇔ games played < 10, `nothing_moved` ⇒ empty list and total 0, no row under 0.01,
`same` never shipped, `new` only against last season with 0 baseline minutes, the league count
equal to the teams declaring it) with a note saying which shape the committed bundle is, and over
a throwaway DB through the REAL INSERT, the REAL `getTeamMovers` SELECT (lifted from queries.ts
and required to name every column) and the real `moversFromRow`/`whatMovedCopy`: an old row
(LAL stripped of the fields) must produce today's exact lead, Doncic phrase, accounting and drift
lines; a `last_season` row every direction's exact phrase and no "season-typical"/"on the
season"/"full season"/"last 10 games" anywhere; `nothing_moved` with and without the blob exactly
the one line; equal minutes never "playing less"; the unknown baseline falling back; the module
importing nothing but types. **15/15 falsification probes caught** (nothing_moved rendering the
card, the early lead/drift keeping the old wording, equal minutes "playing less", the no-blob
nothing_moved returning null, the default flipped to last_season, `new` phrased as `up`, a runtime
import, each new slot bound null or swapped, the SELECT dropping a column, the schema dropping one,
copy inlined in the page, the list rendered unconditionally).

#### The matchup + box score (milestone 3, #67)

`/hoops/matchup` is the sim's front door: home/away pickers, a neutral-court toggle, a ratings-mode row, and one accented **Sim**. `/hoops/game/[runId]` is one sampled game. 🔴 **The section landing is Scores, not the Matchup** (2026-10-23): `/hoops` redirects to `/hoops/scores` (`app/hoops/page.tsx`), the masthead entry in `lib/sections.ts` points there, and the tab row reads Scores, Standings, Projections, Matchup, Teams, Players (`HOOPS_TABS`, which is also the 1..6 key order). An old `/hoops?home=&away=&mode=&neutral=` link still carries its pickers through to `/hoops/matchup`.

🔴 **The `run_id` is self-describing, and that is load-bearing.** `DEN-OKC-hb-3f2a9c1b0d4e5f6a` encodes home, away, court (`h`/`n`) and rating mode (`r`/`o`/`b`/`n` — hub-v2 added nightly; the two `n`s live in different fixed positions), so `/hoops/game/[runId]` reproduces the game **from the URL and nothing else** (`encodeRunId`/`parseRunId`, `lib/hoops/matchup.ts`). The alternative — a random id plus a `hoops_runs` row — would make a shared link depend on this device's DB, which is the property "reproducible forever" was supposed to buy. `hoops_runs` stays reserved for sims the user deliberately saves; it is not touched by this milestone. A malformed id parses to `null` (never throws) so the page 404s rather than 500s. `/hoops/game/new?home=&away=&mode=&neutral=` mints a fresh id and redirects, so a rendered result always sits at a stable URL.

🔴 **The answer leads with the FAVOURITE, not the home team (2026-10-30, owner).** The engine's numbers are all home-side (`homeWinProb`, margin = home − away, `homeSpread`), and the first screen rendered them as-is, so "Orlando at Brooklyn" headlined BKN 38.1% in the accent with ORL 61.9% small and grey, the win bar's accent fill was BKN's share, the histogram's accent bars were BKN wins and the triangle marker sat on BKN's side — the page read as if it were pushing the underdog. `favouriteView(summary)` in `lib/hoops/matchup.ts` (pure) is now the ONE place the answer section reads from: the favourite is the team whose **unrounded** win probability is over 0.5; when the two print the same at the displayed precision (`fmtWinProb`, one decimal — so 50.04/49.96 as well as exactly 0.5) it falls back to the home team as before (`coinFlip: true`); every signed margin on the view is **favourite − underdog** (`mirrorHistogram` reverses the bins and negates the axis, `mirrorQuantiles` swaps p25 ↔ −p75 and p5 ↔ −p95). What each element does: headline = favourite's tri + accent %, underdog small and grey on the right; win bar accent fill = the favourite's share from the left; **Line** = `FAV −4.5` (market convention from the favourite's side; it can read `+` in the rare case the win probability and the mean margin disagree, which is honest); **Score** = the label row reads `ORL–BKN` over the value `117–109`, sub-line `OT 4.0%` — the favourite's mean score first, read off `favScore`/`dogScore` on the view (it used to be a bare home–away pair labelled "Score" under a favourite-led headline, with nothing saying which was which). The names are the LABEL because a sub-line `ORL–BKN · OT 4.0%` wrapped in the third column at 375px (measured), and the label row is the one line short enough to hold at every width; histogram axis = the favourite's margin, accent bars = margins where the favourite wins (always on the right), the mean triangle sits on that axis; the end labels, the caption ("ORL by 4.5 is the middle of a cloud…, half of these games land between BKN by 6 and ORL by 13") and the market-comparison sentence all go through `marginLabel`, so no signed number is ever printed — a reader never has to know which way the sign runs. `MarginHistogram` takes `fav`/`dog` and a favourite-side histogram and does not know who is at home. The `SeriesBlock` already led with the series favourite (its own `p >= 0.5 ? home : away`) and is unchanged; the head-to-head rows still accent the HOST (a schedule convention, not a hero), and `/hoops/sim/game/[runId]` accents the WINNER of that sampled night. `check:hoops:matchup` §3 pins the rule on synthetic summaries (both sides favoured, the coin-flip fallback at 50.0%, 49.9/50.1 deciding on merit, the mirror being its own inverse) and against the REAL engine on six committed-bundle matchups (top-three away at bottom-three and the reverse): the accent bins must hold EXACTLY the engine's count of favourite wins — bins are snapped to multiples of the bin width so zero is always an edge and no game ends level, so it is an identity. Falsified at merge: always-home and an unmirrored histogram both fail it.

🔴 **A sampled game must never reuse the matchup screen's simulation.** `possessionCounter` in `engine.ts` is scoped to the whole batch (a faithful port of `sim.py`), so replicate 0 of an `n=1` run is **not** replicate 0 of an `n=1000` run — measured: the same run_id gives DEN 128-137 at n=1 and 135-134 at n=1000. Feeding a sample-mode box score a multi-replicate simulation would produce a game its own run_id can never reproduce. `buildBoxscore` throws on the mismatch and `check-hoops-boxscore.ts` asserts the refusal.

**Where `lib/hoops/boxscore.ts` deliberately diverges from `hoops.boxscore`** — each forced by the export boundary (no DuckDB here), each changing a NUMBER, all four written up in that file's header:
1. **Participants.** Python's "last-game actives" branch is unreachable (no game logs in the bundle); the **season-typical rotation branch is ported exactly** (`selectRotation` — rank by the export's `minutes`, fill to 265 historical minutes, bounded 8–13 players, hoops-sim's own `ROTATION_FILL_MINUTES`/`ROTATION_MIN`/`ROTATION_MAX`). 🔴 Projecting the full 16–20 man roster instead was the first implementation and was **measurably wrong**: it deflated every rotation player's line ~40% (Maxey 15.4 projected vs 28.3 actual, −4.9 bias over 137 players) while every TEAM total stayed perfectly correct, because points come from the engine and shares renormalise. Only comparing against the bundle's independently-measured `game_rates` caught it.
2. **Non-PTS team level.** No team game logs, so the level is built as `Σ per36[stat] × allocated_minutes / 36`. 🔴 Do **not** "fix" this by summing per-GAME rates — a per-game rate is conditioned on the games that player appeared in, so summing 18 of them inflates the level ~30%.
3. **PTS shares** come off the same per36 × minutes basis as every other stat (Python uses ppg), so one roster edit moves all six stats coherently.
4. **No playoff concentration** (`playoffrotation`'s `share**alpha`). `effective_alpha(False) == 1.0` is an exact identity on the Python side, so regular-season output is unaffected.

**`lib/hoops/binomial.ts` is a bit-exact port of numpy's `random_binomial`/`random_multinomial`** — the box score allocates every integer stat with `stream(...).multinomial(total, shares)`, and numpy's binomial has two samplers (inversion at `p*n <= 30`, BTPE above) that consume different numbers of uniforms, so a port that picks the wrong one returns plausible integers while being silently desynchronised forever. Asserted against real numpy by `npm run check:hoops:multinomial`.

**Two new build gates, both in `prebuild`:**
- `npm run check:hoops:multinomial` — `hoops-data/hoops_multinomial_cases.json`, generated by running numpy 2.5 through hoops-sim's own `hoops.rng` (`scripts/gen_multinomial_cases.py`). 17 cases + 6 long sequences (1,090 draws). The sequences are long **because falsification demanded it**: with one draw per shape, five separate perturbations of the port went undetected; BTPE's rejection regions need hundreds of draws before they fire. The check measures its own branch coverage (inversion / BTPE / complement flip / early exhaustion / rejection redraws) and fails if any falls below a floor.
- `npm run check:hoops:boxscore` — seven kinds of evidence over the real bundle, each present because falsification showed the others couldn't see its failure. Most notably: the integer identity is asserted **against the engine's own realised score**, not just against the box score's internal total (nudging that total by +1 left all 2,150 other assertions green); pace→stat coupling is measured as a correlation (replacing each replicate's possession count with the league average is otherwise invisible); and player lines are anchored on **share of team points vs the bundle's measured `game_rates.pts`** (the absolute MAE carries a systematic −2.46 bias from the rotation-fill mechanism and cannot see a share error — mis-weighting threes as twos moves it 2.46→2.50, but moves the share metric 0.192→0.585).

**Honesty carries that render, not tooltips:** the variance note and the "how these lines were built" caveats on every box score (`VarianceNote` / `BoxScoreCaveats`), the `run_id` + fit version + data-as-of on every result (`RunProvenance` — the fit is printed *next to* the id because a Mini push can replace the model under an old link), the ratings-mode blurb, the participant basis and omitted-player count per team, and the histogram's "the answer is a distribution" paragraph naming the actual cloud width and quartiles.

**Key files:** `lib/hoops/types.ts` (the export's shapes), `blob-contract.ts` (what the engine expects the blob to be — the stale-blob guard's source of truth), `params.ts` (decode into flat `Float64Array` + stride, throws `StaleBlobError`; `expectVersion: null` is the fixture-only escape hatch), `data.ts` (read + hash the COMMITTED disk bundle — cold-start seed only, see above), `import.ts` (project either byte source into SQLite; `ensureHoopsImport`/`importHoopsData` = the disk-seed path, `importPushedBundle` = the push path), `contract.ts` (the wire-contract capability negotiation), `bundleValidation.ts` (the structural completeness gate on a pushed bundle), `pricing.ts` (the pure roster-pricing formula port, for the not-yet-assertable pricing fixture), `queries.ts` (server reads, all off the DB, never disk), `rating.ts` (**pure** — no fs/db, so the client can re-rank all three modes without a round trip), `nba-franchises.ts` (the 30 real franchises, as an external fact), `blake2b.ts` (hand-rolled because the engine runs in the browser too and Web Crypto has no blake2b; matches node:crypto on 510 inputs), `philox.ts` (Philox4x64 + numpy's `random`/`standard_normal`), `ziggurat.ts` (generated tables), `rng.ts` (coordinate-keyed streams), `engine.ts` (the possession loop), `binomial.ts` (numpy's multinomial/binomial, for the box-score allocation), `boxscore.ts` (**pure** — the two-mode box score; the studio re-runs it in the browser), `matchup.ts` (**pure** — the run_id encoding + the distribution summary), `run.ts` (the server glue: DB + engine + box score in ONE place so the routes and the SSR pages cannot drift into simulating different games). API: `app/api/hoops/import/route.ts` (the push endpoint), `app/api/hoops/teams/route.ts`, `app/api/hoops/sim/route.ts`, `app/api/hoops/boxscore/route.ts`. UI: `components/hoops/HoopsNav.tsx` (the section self-hosts its in-page nav — there is no global sub-tab bar to extend; #68's first question is answered in favour of SIBLING PAGES with an in-section switcher, so every result is linkable and server-renderable), `components/hoops/MatchupClient.tsx`, `components/hoops/BoxScoreTable.tsx` (the shared table + the three honesty blocks), `components/hoops/MarginHistogram.tsx`, `components/hoops/TeamsClient.tsx`, `components/hoops/PlayerExplain.tsx`, `app/hoops/page.tsx`, `app/hoops/game/[runId]/page.tsx`, `app/hoops/teams/*`, `app/hoops/players/[athleteId]/page.tsx`; `lib/hoops/series.ts` (best-of-seven arithmetic), `app/api/hoops/meetings/route.ts`.

#### The rest-of-season projection (`/hoops/projections`) — 2026-10-28

Keith's ask: "new projections for the rest of the season based on the games played heretofore this
year", updating daily with no hand in it. hoops-sim (the sender, on the Mini) simulates the remaining
schedule nightly and publishes the result inside the same push as everything else; this is the
receiver half, and per both repos' rule it SHIPPED FIRST — the sender adds the token only after
probing `GET /api/hoops/import` and seeing it listed.

**The contract.** Feature token **`season_projection`**; bundle file **`projections.json`**:
`{ season_start_year, as_of_date (YYYY-MM-DD, Mountain, the last completed game), generated_at,
replicates, method (plain English, rendered verbatim), teams: [ { team, conference, wins, losses,
proj_wins, proj_losses, wins_p10, wins_p90, playoff_pct, playin_pct, top6_pct, conf_finals_pct,
finals_pct, title_pct } × 30 ] }`, every `*_pct` a fraction in [0, 1]; `playoff_pct` = a top-6 seed
or won the play-in, `playin_pct` = landed in the 7–10 play-in at all. 🔴 **Gated on the TOKEN, not
the file** (`checkFeatureFiles` in `contract.ts`, the file analogue of `FEATURE_CONSTANTS`): a
declared token with no `projections.json` rejects the push naming both; an undeclared file is
ignored exactly as any unlisted file in `files` always was, because the sender has not said it is
fit to show. A bundle without the token imports exactly as it did before.

🔴 **Validated as NBA arithmetic, not just shape** (`lib/hoops/projections.ts`, pure): 30
franchises each once, in the conference `nba-franchises.ts` already knows; 82 games a team and
`proj_wins ≥ wins`; `wins_p10 ≤ proj_wins ≤ wins_p90`; `title ≤ finals ≤ conf_finals ≤ playoff`,
`top6 ≤ playoff ≤ top6 + playin`, `top6 + playin ≤ 1`; and the league identities — one champion
(Σ title = 1), two finalists, four conference finalists, per conference eight playoff teams, six
top-6 seeds and four play-in teams, 1,230 projected wins, league wins = league losses so far. The
sum tolerances (`SUM_TOLERANCE`) cover the sender's rounding and nothing else; a percentage shipped
where a fraction was promised is a factor of 100 off and is refused before anything is written, with
the first problem named. `NEST_EPS` (0.002) is the only slack on the inequalities, for two figures
that were equal before independent rounding.

**Storage** (`lib/db.ts`: `hoops_projection_meta` singleton + `hoops_projections`, one row a team;
`lib/hoops/projectionStore.ts` is the one writer/reader pair, taking the DB handle so the gate drives
the real pair). 🔴 **Written INSIDE `writeBundle`'s transaction but NOT truncated with the six
read-model tables — keep the latest.** A push without a projection (every bundle until the sender
flips, and any later one that omits it) leaves the last projection standing, dated on the page by
its own `as_of_date`; a push with one replaces it whole. The committed disk seed never writes here.
The route's rule-6 no-op gained a `projectionSettled` marker: a same-hash push carrying a projection
whose `generated_at` differs from the stored one still falls through to the write, so a sender whose
`content_hash` scope forgot the file cannot publish a fresh projection every night that never lands.

**The page.** East and West tables in `ProjectionTable.tsx`, the `/hoops/standings` shape, ordered
by **projected wins** (`orderForTable`/`conferenceTable` in the pure module — the page and the table
never sort on their own, asserted): W-L now, Proj (one decimal), vs Pace, the 80% win band, Playoffs,
Title; vs Pace, Play-in, Conf F and Finals fold away below `sm`. A **Sim | Record pace** model
switcher (`?model=pace`, pure helpers in `lib/hoops/projections.ts`: `paceProjection`, `simVsPace`,
`orderForPaceTable`, `conferencePaceTable`, `paceComparisonLine`) adds the raw win-percentage baseline
(`wins ÷ (wins + losses) × 82`, `null` at 0-0, no playoff/title odds, no wire change in `hoops-sim`),
overlays a dashed comparison line on focused teams in `LeagueProjectionTrend` and a dotted pace line
plus summary sentence on `TeamProjection`. "as of <date>" from the sender's `as_of_date`, then
what it is ("Simulated N times from the standings after the games of <date>…", the sender's
`method` verbatim), how to read the columns, and that the rules under 6th/10th are by projected
wins only. Honest empty state when nothing has been received. The tab sits between Standings and
Matchup; number key 3 (the sim tabs shift to 4–6). `check:hoops:mobile` walks it (landmark "Rest
of season", rendered in both states).

**The gate: `npm run check:hoops:projections`** (appended to `prebuild` at the END, after
`check:hoops:scores`). Over `hoops-data/hoops_projections_fixture.json` — a synthetic file shaped
exactly to the contract, built once by a throwaway script with every league identity holding — it
first re-derives those identities LONGHAND over the raw JSON (not via the validator) so the fixture
is anchored on facts independent of the code, then: the contract (token accepted, file demanded
with it, a v1 bundle untouched, `describeContract()` lists both), the validator accepting the
fixture and refusing **27 damage patterns** each for its named reason, the order (by projected wins,
pinned on a pair whose record and projection disagree so the test cannot be vacuous), the
formatting, and in a throwaway DB the real schema, the store round trip field by field, and the
**real `importPushedBundle` over the committed bundle** three times — without a projection (stored
one stands), with a newer one (replaced), without again (latest kept). Falsified at merge
**13/13**: duplicate-team rule removed, title≤finals removed, probability bound loosened to 100,
calendar-date rule removed, team-count + missing-franchise removed, league sums removed, ordered by
the record, ordered ascending, projection truncated with the read model, projection never written,
token dropped from `SUPPORTED_FEATURES`, file no longer demanded, route storing it unvalidated.

**Key files:** `lib/hoops/projections.ts` (**pure** — validator, order, formatting),
`lib/hoops/projectionStore.ts` (the SQLite edge), `lib/hoops/contract.ts` (`FEATURE_FILES`,
`checkFeatureFiles`, `describeContract`), `app/api/hoops/import/route.ts` (GET discovery + the
token-gated validation), `app/hoops/projections/page.tsx`, `components/hoops/ProjectionTable.tsx`,
`scripts/check-hoops-projections.ts`, `hoops-data/hoops_projections_fixture.json`.

#### The projection's season (`projection_history`, sim team page) — 2026-11-11

Keith's ask: "the sim section needs the projection for each team on the team page. i also want the
trend of the projection over the course of the season, as they outplay or underplay their ratings
... backdate it to the start of the season." The hub kept only the latest projection; hoops-sim had
kept a dated file a night from Oct 27 (none before, Nov 7 lost), so the sender REBUILDS every past
night with today's model and only what was known that night, and ships the archive.

**Two writers into one table, one rule each** (`hoops_projection_history`, one row a team a night,
PK season + date + team; `lib/hoops/projectionStore.ts`): every pushed `projections.json` records
its own `as_of_date` as a `nightly` point (so the line grows by itself with no sender change), and
a declared `projection_history.json` **replaces the season's rows whole** (`rebuilt` and `nightly`
nights as the sender chose them), then tonight's projection is recorded on top, inside
`writeBundle`'s transaction. A push with neither leaves the line alone. Contract: `{
season_start_year, generated_at, snapshots: [ { as_of_date, source: "nightly"|"rebuilt",
replicates, method, teams: [30 × the projections.json team object] } ] }`, ascending, one a date.

🔴 **Every night is held to the projections.json rulebook** (`validateProjections`, reused, not
retyped) **plus the one rule only a series can break: a team's record never shrinks** from one
night to the next. The route's same-hash no-op gained `historySettled` (meta singleton's
`generated_at`), the `projectionSettled` pattern. GET discovery reports `stored.projection_history`
(nights, first, last, file_generated_at).

**The card** (`components/hoops/TeamProjection.tsx`, on `/hoops/sim/teams/[tri]` between the
rating lenses and What moved): tonight's projected record, 80% range, playoff and title odds, then
the chart on the full `0–82` season scale — projected wins by night with the 80% band, a banked-wins
floor staircase (`0 → W`) with a soft fill below it, a dashed max-possible-wins ceiling staircase
(`82 → 82 − L`), a dashed line where it started, and the dotted raw record pace line — plus a
compact swatch legend with live figures under the X-axis and one sentence from `trendVerdict`
("Playing above what we expected: +4.2 projected wins since opening night", ±`VERDICT_WINS` = 2).
The SVG is stretched to its box (`preserveAspectRatio="none"`, non-scaling strokes); `trendChart`
returns every coordinate as a percentage and the labels are HTML at those percentages, so text stays
phone-sized. One night is not a trend (the card says the line starts at two). The caption names the
last rebuilt night when there is one.

**The league chart** (`components/hoops/LeagueProjectionTrend.tsx`, client, on
`/hoops/sim/projections` above the tables; added 2026-11-12): one line per team from the same table
(`readLeagueTrend`, one query). League / East / West narrows and rescales it; Wins / Playoffs / Title
switches the measure (odds drawn 0..100, title to a round ceiling over the best team). Drag or hover
scrubs night by night — the line nearest the pointer lights up and a tooltip reads out the focused
teams; a tap on the chart or a key chip pins a team (a division name pins all five), and everything
unpinned fades. One focused team on Wins also gets its 80% band; a dashed line marks 41 wins. Scope,
measure and pins live in localStorage (`hoops:sim:projection-trend:v1`), convenience only. Geometry
and the pointer maths are `lib/hoops/leagueTrend.ts` (**pure**, gated); team colours are
`lib/hoops/teamColors.ts`, tuned for the dark ink and darkened for light themes by the
`.hoops-team` rule in `app/globals.css`. The late-October step in every line (each team's third
game) is real model behaviour and stays visible; the caption names it.

**Key files:** `lib/hoops/projectionHistory.ts` (**pure** — validator, summary, words, chart
geometry), `lib/hoops/projectionStore.ts`, `lib/hoops/import.ts`, `app/api/hoops/import/route.ts`,
`components/hoops/TeamProjection.tsx`, `scripts/check-hoops-projection-history.ts` (falsified
13/13 at writing: record rule, date order, per-night validator, trend order, history appends,
nightly not recorded, history not written, y flipped, x by index, verdict sign, token dropped, file
not demanded, band edges). The league chart's checks were falsified 5/5 on 2026-11-12 (y flipped,
nearest line inverted, labels not spread, odds read as fractions, nights indexed per team).

#### The partial schedule (`partial_schedule`) — 2026-10-28

Keith's ask: "Fix the hub first." The receiver demanded exactly 1,230 games of every push, and that
one rule kept the hub on LAST season's schedule for all of October 2026: the real 2026-27 slate
hoops-sim could send had 1,200 fixtures, every team at exactly 80, because the **NBA Cup knockout
week is drawn from the group results** and the league had not drawn it yet. The sender deliberately
never pads with placeholders (a placeholder is a lie the matchup page would print as a meeting with
a date), so the contract gained a token instead. Receiver first, as always: this shipped before
hoops-sim added the token to its list.

#### Unified Season MVP ladder (`/hoops/sim/players`, `RECEIVER_SCHEMA_VERSION = 12`) — 2027-01-01

`/hoops/sim/players` collapsed from four mixed-model tabs (`Value/G | Net | Offense | Defense`,
which mixed multi-year expected-minutes projections with frozen per-36 rates) to **three unified
tabs (`Overall | Offense | Defense`)** powered by `hoops.valuemodel`'s single-season MVP block
(`mvp_json` on `hoops_players`, `mvp_meta_json` on `hoops_params`). Values are Points Added per
Team Game above replacement (`round(off, 2) + round(def, 2) === overall`) plus cumulative
`wins_added`, with preseason history fading linearly to 0% by 1,750 offensive possessions (~25
games) and go-to scoring creation credited on Offense. Legacy `?sort=value` and `?sort=net` deep
links resolve to `overall` via `normalizePlayerSort` (`lib/hoops/playervalue.ts`), while
`/hoops/sim/teams/[tri]` continues ordering expected active rotations via `rankRosterByPredictive`
and `/hoops/sim/players/[athleteId]` + `/compare` surface both current-season MVP value and the
multi-year predictive `/36` breakdown (including tracking `dreb_contest`/`dreb_uncontest`/`rim_fga`/
`rim_stop` items).

**The contract.** Feature token **`partial_schedule`**, no new file (`feature_files` is unchanged;
the discovery GET lists the token under `features`). When declared, `hoops_schedule.json` carries
`complete`, `n_pending`, `pending_per_team` (exactly the 30 franchise keys, each an int ≥ 0) and
`pending_window: { from, to, why }` (required while `n_pending > 0`; may be null or absent when it
is 0), and `games` holds real fixtures only. 🔴 **Validated as NBA arithmetic, fail-closed**
(`lib/hoops/schedule.ts`, pure): `games.length + n_pending == 1,230`; for all 30 teams
`scheduled + pending_per_team[team] == 82`; `Σ pending_per_team == 2 × n_pending` (implied by the
first two, kept as the contract's restatement — the gate says so); `complete == (n_pending == 0)`;
window dates are real calendar dates with `from ≤ to`; `n_games == games.length`. Token or not, the
fixtures themselves are now checked too: known franchises only, nobody plays itself, no duplicate
`game_id`, calendar dates. 🔴 **Decided by the TOKEN, never by the file's fields** (the
`season_projection` precedent): without the token the exact-1,230 rule and the 82-a-team rule stand
exactly as before and the partial fields are ignored, so every bundle today's sender publishes
imports unchanged — `check:hoops:partial-schedule` pins both directions. `validatePushedBundle`
takes `{ partialSchedule }` and delegates its schedule rule to the pure module; the route passes
`contract.features.includes("partial_schedule")`.

**Storage.** Six nullable columns on `hoops_params` (`schedule_complete`, `schedule_n_pending`,
`schedule_pending_from/to/why`, `schedule_season_start_year`; additive migration in `lib/db.ts`),
written by `writeBundle` from `scheduleStatusOf(file, partial)` — the ONE reader of the fields,
beside the validator so the two can't drift. A **ninth** no-op marker (`hasScheduleStatus` on the
seed path, `scheduleSettled` in the route's rule 6) forces the one rewrite that backfills a settled
volume; NULL on a row from before the columns reads **complete**, which the old exact rule made it.
The disk SEED has no contract block, so there the file's own `n_pending` is the declaration and
`scripts/check-hoops.ts` holds a committed partial slate to the same arithmetic at build time (so a
regenerated `hoops-data/` from the 2026-27 slate still builds). `getHoopsMeta()` exposes
`schedule: ScheduleStatus` + `seasonStartYear`; the discovery GET's `stored` block gains
`schedule: { season_start_year, n_games, complete, n_pending }` so the sender can see its slate
landed and how many games it still owes.

**The pages.** Every note is worded from the STORED count and dates through `pendingNote()`
("30 games not scheduled yet (Dec 4 to 8)"), never hardcoded — the sender said its window is derived
from ESPN's TBD rows and can change, and the gate greps both components for a literal count or
month. Teams: the Rows line reads "1200 games scheduled" and a mono footnote adds the note plus the
sender's `why` verbatim. Matchup: the head-to-head section renders the note (even with no meetings
listed) because a meeting between the two may not exist in the schedule yet. Standings, Scores and
Projections never read `hoops_schedule` (ESPN and `projections.json` respectively), and `getMeetings`
is a plain filter, so 1,200 rows mis-state nothing there.

**The gate: `npm run check:hoops:partial-schedule`** (appended to `prebuild` at the END, after
`check:hoops:projections`). Over `hoops-data/hoops_partial_schedule_fixture.json` — the committed
1,230-game schedule with a 30-game cycle removed (team *i* vs team *i*+1), so every team is 80
scheduled + 2 pending, built once by a throwaway script — it first re-derives the arithmetic
LONGHAND over the raw JSON, then: the contract (token accepted, no file demanded, the v1 block
untouched), the validator accepting the fixture and a whole 1,230 slate under the token (window null
or absent), refusing the 1,200 file WITHOUT the token by the exact rule, refusing **20 damage
patterns** each for its named reason (wrong total, a team at 81 + 2, pending sum off, `complete`
lying both ways, a missing/unknown/negative team key, duplicate `game_id`, a team playing itself, an
unknown franchise, a bad or backwards or missing window, an empty `why`, `n_games` off, a
non-calendar date, the token without the fields, a string count), the real `validatePushedBundle`
with and without the option, the formatter on the sender's real window, and in a throwaway DB the
real `importPushedBundle` three ways (partial with the token → 1,200 rows + the status; the same
file WITHOUT the token → complete; whole under the token → complete). Falsified at merge **19/20**:
the one miss is the implied sum rule above. 🔴 The importer-trusts-the-fields probe initially went
UNDETECTED — the gate's "without the token" push used the FULL file, which has no fields to
mistrust — and the check was repaired to push the partial file.

**Key files:** `lib/hoops/schedule.ts` (**pure** — `validateSchedule`, `scheduleStatusOf`,
`pendingNote`, `fmtPendingWindow`, `COMPLETE_SCHEDULE`), `lib/hoops/bundleValidation.ts`,
`lib/hoops/contract.ts`, `lib/hoops/import.ts`, `lib/hoops/queries.ts` (`scheduleStatusFromRow`),
`app/api/hoops/import/route.ts`, `components/hoops/TeamsClient.tsx`,
`components/hoops/MatchupClient.tsx`, `scripts/check-hoops-partial-schedule.ts`,
`hoops-data/hoops_partial_schedule_fixture.json`.

#### Real scores, box scores and standings (`/hoops/scores`, `/hoops/standings`) — 2026-10-22

The one part of Hoops that is NOT the sim. Real NBA results, tonight's slate (tip times in
Mountain, the network, the live clock), date navigation (`/hoops/scores/[YYYY-MM-DD]`, prev/next,
a date picker, `p`/`n` keys), a real box score per game (`/hoops/scores/[date]/[away-home]`, e.g.
`atl-orl` — plaintextsports' URL shape; a bare ESPN event id also resolves), notable lines for the
day, and conference standings. Modelled on plaintextsports.com: dense, monospace, finite.

🔴 **Separate on purpose (owner's instruction).** Nothing in `lib/hoops/scores/` reads the
hoops-sim bundle, the read-model tables or the engine, and nothing there reads this; the only shared
pieces are `nba-franchises.ts` (names, tri codes) and `HoopsNav`. `RealBoxTable` is its own
component rather than a reuse of `BoxScoreTable`, which is shaped around SIMULATED lines.

**Source: ESPN's public JSON** (`site.api.espn.com` — `scoreboard?dates=YYYYMMDD`,
`summary?event=<id>`, `apis/v2/…/standings`). Undocumented, so the parsers (`parse.ts`, pure) read
defensively and stat columns BY NAME, never by index; a payload with no recognisable top level
throws rather than rendering as "no games". ESPN's short codes (GS, NO, NY, SA, UTAH, WSH) are
mapped to the canonical tri. ESPN lists games under the US Eastern date, which equals the Mountain
date for any NBA tip.

**Caching** (`data.ts`, the only impure edge; policy in `policy.ts`, pure): parsed responses in the
`hoops_scores_cache` table (`lib/db.ts`), keyed `v<CACHE_VERSION>:<kind>:<arg>` — bump
`CACHE_VERSION` when a parser's output shape changes, because a FINAL row is never re-read. A past
day whose games are all final, a final box score and a finished game's core read are cached
forever; a live day's scoreboard 10s; a live box score 6s; a live game's core read 2.5s (see "The
live overlay" below); today / tomorrow 60s; further out 15 min; an empty past day 6h; standings
5 min. 🔴 On an upstream failure the last copy is served with a visible "couldn't reach ESPN,
showing the copy from …" line — never a blank day that reads as an off night. Pages with a live
game (or tonight's unfinished slate) tick in place through `LiveProvider` (the old whole-page
`LiveRefresh` is gone). "Today" is `todayIn()` in the VIEWER's zone, never the server's UTC date.

**The viewer's time zone (2026-11-05, owner: "I travel").** Game times, "today" vs "last night", the
noon drop and the 3 AM spoiler cutoff all follow the device's zone, not always Mountain.
`components/hoops/scores/ViewerTz.tsx` (mounted by `app/hoops/scores/layout.tsx`) compares the
device's `Intl` zone with the one the server rendered in and, when they differ, writes the `hub-tz`
cookie and `router.refresh()`es once (also on coming back into view — a PWA left open on a flight);
`lib/hoops/scores/viewerTz.ts` reads it on the server (pages, the live and game-log endpoints) through
`normalizeTz`, falling back to **America/Denver** when there's no cookie or it's not a zone the
runtime knows. Client components format with `useViewerTz()` — the same zone the server used, so no
hydration mismatch. The status label carries the zone's short name (`7:30 PM MT`, `2:00 AM GMT`,
`tzLabel`). Dates in URLs stay the ESPN (Eastern) slate date; "today" is the viewer's calendar date.
🔴 **The spoiler floor**: `spoilerUntil` is 3 AM in the viewer's zone OR 3 AM Eastern, whichever is
later, and `lastNightUntil` never falls before it — east of the US a slate is played after the
viewer's midnight (3 AM London is 10–11 PM Eastern), so a plain local 3 AM would open live games. For
every US zone the viewer's own 3 AM is the later one, and Mountain behaves exactly as before. Gate:
section 6b of `check:hoops:scores` sweeps 17 zones every 15 minutes across both DST changes and
asserts a slate is guarded from noon Eastern on its day to 2 AM Eastern the next; dropping the floor
fails it (London, Puerto Rico).

**The live overlay — the fast path (2026-10-25).** A game in progress ticks IN PLACE every 3s:
clock, period, both totals and the last play on every card, the box score on the game page every
6s. `lib/hoops/scores/live.ts` (**pure**) + `getLive`/`getLiveGame` in `data.ts` +
`GET /api/hoops/scores/live?date=&game=` + `components/hoops/scores/LiveProvider.tsx` (client
context; `GameCard`, `LiveBoxScores` and `SourceNote` read it). 🔴 **Why a second path:** ESPN's
scoreboard is one document republished ~every 10s and its summary trails it; the per-game CORE
resources (`sports.core.api.espn.com …/competitions/<id>/status`, `…/competitors/<teamId>/score`,
`…/situation → lastPlay.$ref`) were **measured side by side on live games to LEAD the scoreboard by
3–15s and the summary header by 15–20s** — the table and the method are in `live.ts`'s header; the
old 30s cache + 30s whole-page `router.refresh()` left the phone 30–60s behind. 🔴 **It is an
OVERLAY, never a replacement**: `applyLive` moves exactly state/detail/period/clock/postponed and
the two totals (a null total keeps the scoreboard's; winner flags are recomputed once `post`) and
touches nothing else — records, quarters, TV, series come from the scoreboard (now cached 10s on a
live day), so a quarter cell may trail the total for a few seconds. **The current quarter's points
are never inferred from the total.** 🔴 **The last play's own `awayScore`/`homeScore` are NOT a
score source** — measured, they wobble as ESPN re-sequences plays; only its text/clock/period are
used. `playRef` follows a `$ref` only on ESPN's core host, https. Cadence is decided by the LAST
response (in progress → `LIVE_POLL_MS` 3s; only scheduled games → `PENDING_POLL_MS` 30s; nothing →
stop), only while the tab is visible, one tick in flight; a STATE flip (tip, final) triggers one
`router.refresh()` so the slow-path fields catch up. Scheduled games are probed from
`TIP_LOOKAHEAD_MS` (5 min) before their listed tip. Server side, `cached()` now takes a loader
(several requests per key) and dedupes concurrent readers of one key in an in-flight map, so N
tabs cost one upstream read; a game's core read lives `LIVE_TTL_MS` (2.5s — ESPN's own max-age is
2–4s) and is final once `post`. Cost, stated: ≤5 small requests per live game per tick, only while
a scores page is open on a live game. 🔴 The ONLY thing that must succeed in a core read is the
status; a missing total or play degrades to null and the scoreboard's figure stands, and a game
whose core read failed outright keeps its scoreboard copy — the page degrades to the slow path,
never to a hole. `SourceNote` takes `SourceMeta` (never the data) and shows the live tick's time.
Gate: section 9 of `check:hoops:scores`, over the recorded core responses (`core-*.json`, BKN@IND
2026-10-25): the parsers, the `$ref` host rule, the overlay's touched/untouched split, the
candidate rule at the tip window, the policy constants' ordering. 🔴 Deliberately NOT built: a
locally ticking clock between polls (a game clock stops constantly; a fabricated running clock is a
confident wrong number) and a stream-delay knob (owner: not worried about spoilers). Verified by
the same side-by-side sampling the header records; re-run it if ESPN's cadence seems to change.

**Spoiler mode — today's page (2026-10-26, owner's design).** On TODAY's page every started game is
**veiled by default**: the card shows the two teams, the clock and the quarter and nothing else — no
score, quarters, records, winner or last play, and `Final/OT` reads `Final` (overtime is a result).
**Hold the card** (the feed's Clear-Above gesture: same 1s, same 2px accent bar — `useLongPress.tsx`
lifts it) to reveal the score. **Tap** it and the options unfold INSIDE the card (`SpoilerPanel.tsx`
— 🔴 part of the card, not a sheet: at the bottom of a long list the controls have to be found where
the game is): hold-to-reveal again, or **"I'm at <quarter> <time>"** — the hub resolves that game
moment to a real-time OFFSET and the card then shows the score as of now − offset and follows the
play-by-play from there (`synced`). The panel stops pointer events at its edge so a press in the
clock field never starts the card's hold.
Yesterday's games and past days are untouched; the game page follows the same rule (see "The game
page under spoiler mode" below). 🔴 **No recorded history is
needed: the play-by-play IS the history.** Every play ESPN ships carries `wallclock` (the real time
it happened) plus the cumulative score, so `lib/hoops/scores/spoiler.ts` (**pure**) does it all:
`momentAt(plays, targetMs)` (the game as of an instant, quarters DERIVED from each period's last
play, never inferred), `offsetForMoment(plays, period, clockSec, now)`, `veilGame`, `gameAtMoment`,
`protectedStatus`. `parseSummary` now also parses `plays` into `GameBox.plays` (`CACHE_VERSION` 2).
🔴 **Everything errs toward showing LESS**: wall-clocks are NOT monotone in game order (ESPN
re-sequences; measured 15 of 512 steps on a real final), so each play's EFFECTIVE time is the
running max in game order and a moment is "the last play with effective time ≤ target" — at or
BEFORE the truth; a typed clock resolves to the first play AT OR PAST it (clock ≤ typed), so the
view lands a few game-seconds behind the viewer's stream, never ahead; the synced clock is the
play's own text and steps play to play — nothing is ticked locally. 🔴 **No hidden score is ever on
the wire**: `ScoresDay` veils today's started games BEFORE handing them to the client card (so the
HTML and the RSC payload carry none), and the live endpoint takes `protect=1&reveal=&sync=` so the
SERVER veils or syncs each game per the viewer's choices; a synced game ships only its moment; the
box never ships its plays (`boxForWire`). Choices live per device in localStorage
(`spoilerStore.ts`, keyed by date, other dates pruned) and ride every tick; any change kicks an
immediate tick; a synced game whose moment reaches the final is promoted to revealed. A synced
card's tap unfolds the same panel (never the live box score — the panel offers it with the warning
spelled out). Today's **notable lines are last night's only** — a 40-point line names the game it
came from. Gate: section 10 of `check:hoops:scores` over two summaries recorded WITH plays
(`summary-plays-*.json`: LAL@UTA final, IND@BKN at 6:57 4th): the final and all eight quarter
figures off the plays, the leak property swept over the whole game (a moment never stands on a play
after its target and is exactly the last one before it), the envelope exercised, the first-at-or-past
rule and its round trip, `ahead` on the future, the veil's touched/untouched split. 🔴 Deliberately
NOT built: a delay knob (replaced by this design), interpolating the wall-clock between plays
(could land ahead).

**The game page under spoiler mode — box score and play-by-play (2026-10-28, owner).** The game page
has two tabs, sibling routes: the box score (`/hoops/scores/[date]/[game]`) and the **play-by-play**
(`…/plays`), both rendered by `components/hoops/scores/GamePage.tsx`. On TODAY's date a started game
is `guarded` exactly as its card is: the server renders the card veiled and NEITHER the box nor the
plays (it can't know this device's choice — the guarded render doesn't even read the summary), and the
first live tick (`LiveProvider` with `protect` + `gameId`, `plays=1` on the plays tab) fills them in
per the viewer's choice. Veiled → nothing. **Synced → the plays up to the moment and the box score
REBUILT from those plays**; revealed → the live box and every play. 🔴 All three (card, box, plays)
are cut from ONE summary read per request in `getLive`, so they stand on the same play;
`playsAt(plays, t)` (`spoiler.ts`) is the prefix the moment stands on and shares `momentIndex` with
`momentAt`, so the list ships nothing after the moment — no later play, no later period header, no
count or scroll length that gives the result away. The plays tab lists newest first, a section per
period, with period links to jump down; a wire play (`wirePlay`) carries only what a row prints.
**The held box** (`lib/hoops/scores/boxAt.ts`, pure): every counting stat is a sentence in a play, the
actor matched by the line's leading words against the box's own roster names (longest name first —
"Jaren Jackson Jr."); threes off the play's `pointsAttempted` (most threes say "three point", not all —
`Play` gained the field, `CACHE_VERSION` 3); a MISSED heave is not a field-goal attempt (ESPN's box
leaves it out), a made one is. 🔴 **MIN and +/- are not rebuilt and a held box drops those columns**
(`RealBoxTable held`): the feed carries no lineups at a period's start, so who was on the floor is an
inference. Bench players are listed in the order they first appear in the plays (the live box's bench
order can reflect minutes played later) and anyone not yet in reads "Not in yet", never the live box's
reason or a later ejection. The SpoilerPanel's synced links (Box score, Play-by-play) no longer warn:
both hold. Gate: section 12 of `check:hoops:scores` — LAL@UTA rebuilt from all 512 plays equals
ESPN's box in every counting column for every player and both team rows; IND@BKN (recorded live)
equals ESPN's player lines one play back (measured: ESPN's team row already counted the last play, its
player row hadn't) and its team rows at the end; then the sweep: the plays are exactly the moment's
prefix, the held team points ARE the moment's score, no held stat shrinks or passes the final, no held
line carries minutes, +/-, a reason or an ejection, nobody is in before they are. Falsified: dropping
the heave rule, the attempt-value rule, the not-yet-in rule, or cutting one play past the moment each
fails it.

**The cover screen (2026-10-26).** The owner also reads this on the narrow outer screen of a folding
phone, so the whole section has to hold at **280px**, not just 375. Two mechanisms: Tailwind gained
an `xs` breakpoint (360px, `tailwind.config.ts`) so `max-xs:` can drop what cannot fit — the
GameCard's quarter-by-quarter cells give way to the total there — and `globals.css` carries ONE
rule: below `xs`, every `.truncate` not marked `data-truncate-ok` WRAPS instead of clipping, since
at that width an ellipsis eats the half of a line worth reading (a surname, a team) and the gate's
assertion (b) treats a clipped `truncate` as a failure. The card's last play is `line-clamp-2`
(a running caption, never a clipped single line); the TV label and notes wrap; the Teams lens row
and the players' controls wrap; the players' team `<select>` is capped at the page width (a
`<select>` is as wide as its longest option); the standings table scrolls sideways. 🔴
`check:hoops:mobile` now walks **four** widths — a SYNTHETIC 280 (the 320 iPhone SE profile
squeezed), 320, 375, 430 — and **five more pages** (the play-by-play tab joined 2026-10-28): today's scores (its prepare taps a veiled card
so the unfolded panel's controls are measured too), a recorded past day, a real box score, its play-by-play, the
standings. `CHROME_PATH=<binary>` points it at a specific Chromium where no Google Chrome is
installed (a container; it still never downloads one). Baseline before the pass: 508 problems at
280/320 across the sim pages, zero on the scores pages; after: zero.

#### Real teams, players and schedules (`/hoops/scores/teams`, `/hoops/scores/players`) — 2026-10-29

Same upstream and the same separation as the scores pages (`lib/hoops/scores/`, never the sim
bundle). `/hoops/scores/teams` lists the 30 clubs (no fetch); `/hoops/scores/teams/[tri]` is one club:
its record, the next three and last five games, the roster with each player linked, the coach;
`/hoops/scores/teams/[tri]/schedule` is the whole season by season type and month;
`/hoops/scores/players/[id]` is a player's bio, per-game averages and game log. Interlinks: a game
page's team names and a box score's team heading go to the team page, a box score's player names to
the player page, standings rows to the team page; every schedule row goes to its game page and its
opponent's team page; a player page links back to their team and each log line to its game. The real
and sim pages link to each other ("In the sim →", "Roster & schedule →", "Game log →"; sim player
ids ARE ESPN athlete ids). `teams.ts` (**pure**) parses ESPN's roster, team schedule, athlete and
game-log endpoints; `getRoster`/`getTeamSchedule`/`getTeamGames`/`getAthlete`/`getGamelog` in
`data.ts` cache them (30 min; a schedule 30s while a game is live, 2 min with a game today).

🔴 **Spoiler mode carries over** (`guard.ts`, **pure**): a STARTED game on a guarded date (today,
and last night until 3 AM — `isGuardedDate`) ships veiled (`veilGame`), and under a
`LiveProvider` the schedule rows pick up the viewer's reveal or sync from this device exactly as
the scores list's cards do (`TeamGameRow.tsx`). Everything a result could leak through is
computed from the unguarded games and never read off ESPN's own summaries: the team record,
home/road, streak and last-five (`teamRecord`, which counts what it `held`), a player's averages
(`averages` over `guardLog`'s shown lines; a guarded log line ships date and opponent only), and
the roster's injury notes (`guardRoster` holds any stamped at or after the guarded tip, or
undated). The parsers deliberately skip `recordSummary`, `standingSummary`, `statsSummary` and the
game log's `summary`/`totals` — the gate checks it. 🔴 **An unlocked game counts again (owner,
2026-10-29).** Once the viewer has revealed a game on this device, or synced it through the final,
it goes back into the team record, the player's averages and the game log: the record line
(`TeamRecordLine.tsx`) re-tallies with each held game the live tick shows unveiled and final
(`tally`, `resultFor`), and the player page (`PlayerLogView.tsx`) reads the spoiler store and asks
`GET /api/hoops/scores/players/[id]/log?reveal=&sync=` for just those lines (`unlockedLines`; a
synced one only once its moment is final). A game still locked never leaves the server. Injury
notes stay held until 3 AM either way. **`/hoops/scores/standings` is NOT guarded** (the source's own records, last night included) —
unchanged from before the split.

**Gate: `npm run check:hoops:teams`** (in `prebuild`, offline) over `hoops-teams-fixture/` (Utah's
roster and schedule, Jokić's and Walker Kessler's bio and game log, recorded the morning of
2026-10-29), with the guard read at 11 PM, 2 AM and 7 AM Mountain.

**Notable lines** (`notable.ts`): every threshold lives in `NOTABLE` and the page prints the rules
from it. Finished games only. Career/season highs are NOT detected — the upstream carries no
per-player history.

**Gate: `npm run check:hoops:scores`** (in `prebuild`, offline) over recorded responses in
`hoops-scores-fixture/` (opening week 2026 with three games live, a preseason OT day, a Finals
game, an offseason day, Christmas 2025 MIN@DEN in OT, standings). Real-basketball anchors: quarters
sum to the final, player lines sum to the team total and the final, shooting reproduces points,
~240/265 player-minutes, Jokić 56/16/15, Mountain tip times across the DST change. Falsified 11/11
(two only after synthetic cases were added: ESPN already lists starters first, and the opening-week
fixture carries no season-series field).

#### The player page (`/hoops/players/[athleteId]`) — how we come to a player's number (2026-09-02)

Every row on the ranking and on a team's roster now opens a page that lays out HOW the stack
rating was built, as a ledger that adds up: what his box line earns on the wage sheet (itemised
stat by stat — scoring, shots used, turnovers, assists, boards, efficiency on volume; steals,
blocks, defensive boards — each against the league rate), what his plus-minus history before the
tape window said, how the two are mixed (the reliability weights), what a year of age costs him,
the resulting scouting report, and how far seven seasons of tape moved him from it — then the
wage sheet itself in points per event, and the tape's own facts (window, memory, luck-stripped
defence, playoff possessions counting as one). Sender side and the measurements:
`~/Code/hoops-sim/docs/milestones/explain-sidecar.md`.

**The data.** hoops-sim's `tape-refresh` writes an explain sidecar beside its values snapshot,
and `export-hub` attaches an `explain` block per stack carrier plus one top-level `explain_model`
block on `hoops_players.json` — display fields, **no wire token** (the `value_off_per36`
precedent). Here: `explain_json` on `hoops_players`, `explain_model_json` on `hoops_params`
(additive migrations), a fifth no-op marker in the importer (`hasExplain`) so an existing volume
backfills once, `getPlayer`/`getExplainModel` in `queries.ts`. 🔴 **List reads never hydrate the
blob** (`getAllPlayers`/`getRoster` leave `explain` null): ~530 itemised blocks would triple the
ranking payload for a page that shows none of them. Only `getPlayer` parses it.

🔴 **`mu + move == final` is an identity, not a finding** — the tape's contribution is defined as
the shipped number minus the scouting report. What `npm run check:hoops:explain` (in `prebuild`)
actually convicts: the blend `w·hist + (1−w)·box + aging == mu`, the itemisation `Σ items +
baseline == box` with each item equal to `coef × (rate − league)` on the shipped coefficients,
`final` equal to the stack fields on the same row, real-basketball sign anchors on the wage sheet
(a steal paid, a turnover charged, a three worth more than a two), the schema/INSERT cross-check,
a 25-player round trip through the real schema, and **the importer's own `run(...)` argument in
the `explain_json` slot, by position** — the first draft of the check bound the values itself and
stayed green while the real importer wrote NULL. 6/6 probes caught at merge. The page's
offence/defence ranks are on the STACK halves, never the flagship split the ranking's Off/Def
sorts use (Jokić is defence #89 on one and +1.67 on the other; different models).

🔴 **2026-09-03 (issue #70 round 2): the wage sheet stopped being ONE set of prices for the whole
league, so an item's `coef` is now shipped PER ITEM and reconciliation reads that first, never
`explain_model.coefficients` (the pooled, league-wide reference) unconditionally** — a
group-interacted arm (`explain_model.positional_arm`, e.g. `"arm2"`) prices each position group's
box events at its own rates, which the ridge shrinks toward the pooled sheet but does not equal.
Reconciling against the pooled sheet unconditionally was the exact bug the sender's own promotion
exposed (wing-defence.md §9e): 3 of 532 carriers failed outright and the other 529 "near-missed" —
close enough to pass a loose tolerance while quietly reading the wrong number. `check:hoops:explain`
now also asserts the DIFFERENTIATION directly (≥100 carriers must show an item whose `coef` genuinely
differs from the pooled sheet whenever the arm isn't the plain pooled one), because an item that
happens to equal the pooled coefficient satisfies the reconciliation identity just as well as a real
per-player wage — a sender that silently stopped shipping real wages would sail through the identity
check alone. `ItemRow`/`ItemPair` show the item's own coefficient (`×N.NN`) next to its rate, never
the pooled one; "The wage sheet" section is labelled the league-wide REFERENCE when the arm isn't
pooled.

🔴 **Owner decision 2026-09-03 (issue #70 F5): "I would like 0 to be replacement player" — RE-DECIDED
2026-09-04 to a single scale, after the owner saw the shipped round-1 ledger print "+4.98 minus
replacement −1.18 = +6.16" and correctly called it "still average-zero with a conversion bolted
on."** Round 1 (superseded below) moved only the two headline fields and left off/def
average-referenced; round 2's rule is **0 = a replacement-level player everywhere a player's LEVEL
is shown — off/def included, not just Value/game and Rate/36.**

**The one helper**, `lib/hoops/playervalue.ts`'s `toReplacementScale(side, value, levels)` (`side`
is `"off" | "def" | "net"`), subtracts the matching entry of `ReplacementLevels` — `{ net, off, def
}`, built by `replacementLevelsOf(replacementPer36, replacementTiltPer36)` from hoops-sim's own
`off = (net + tilt) / 2, def = (net − tilt) / 2` formula (`rosterratings.py`'s SPLIT team-pricing
section — read from the source, never guessed): `off_repl + def_repl == replacement_per36` exactly,
asserted live by `check:hoops:players`' `checkReplacementLevels`. `replacement_tilt_per36` (the
off-minus-def LEAN of a replacement player, `hoops.playervalue`'s convention) is a new bundle-level
scalar on `hoops_params`, an eighth no-op marker (`hasReplacementTilt`) since it rides in a LATER
migration than `hca_pts`/`replacement_per36` and an already-settled volume would otherwise never
learn the column exists. **Null `levels` (an older bundle) means every surface below renders EXACTLY
as it did before issue #70 F5 ever existed — average-zero throughout, never a half-shifted page.**

**Where the shift applies — LEVELS only, never DELTAS.** A level is a standing rate (a box line's
worth, a plus-minus history, the final rating); a delta already has no reference point (the aging
offset, what the tape moved him by, a wage-item's `contrib`) and subtracting a level from one would
be a unit error. `rankPlayers`'s optional 4th argument (`levels`) shifts `net`/`off`/`def`/
`stackNet`/`stackOff`/`stackDef`/`valuePg` ONCE, at construction — every list (Players, a team
roster) just reads the field. `lib/hoops/compare.ts`'s `shiftExplainToReplacement(e, levels)` does
the same for one player's explain block, and because `ledgerLines`/`additiveTerms`/`compareVerdict`/
`verdictSentence` only ever read `RawPlayerExplain`'s own fields, feeding them the shifted copy is
enough — none of their own code changed. The proof the chain still adds down: a weighted blend of
two equally-shifted numbers (`w·history + (1−w)·box`) shifts by that same constant regardless of the
weight, so `mixed`, then `mixed + aging` (an unshifted delta), then `+ tape move` (another unshifted
delta) all end up shifted by exactly the per-side replacement level — `check:hoops:explain` asserts
this box → mixed → +aging → report → +tape move → rating chain on every carrier.
`stackDisplay(row, levels)` is the shared helper for a player ROW's headline (Value/game, Rate/36,
off/def) so the player page, the team roster, and the compare page can never quote different
numbers for the same man.

**Every surface**: the player page's ledger (every LEVEL row shifts, the box baseline reads "what a
REPLACEMENT-level line earns"), its top stat cards and one caption near the top ("0 = a
replacement-level player…"); the players list's Val/G **and** Net/Off/Def sorts and blurbs (`net`/
`off`/`def` here are the FLAGSHIP split, a different model from Val/G's stack rating, sharing the
same replacement levels); the team roster's Val/G and Rate columns; the compare page's paired ledger
**and** its verdict sentence (fed the shifted blocks, so the table and the prose beneath it can never
disagree). 🔴 **Order is provably unaffected only for the three per-36 RATE sorts** (a constant shift
can't swap who's ahead); **Val/G (per-GAME) is NOT order-invariant and that is correct, not a bug** —
`value_pg = (net − replacement) × minutes / 36`, so the (negative) replacement level hands every
player a bonus proportional to HIS OWN minutes, and a heavy-minutes average starter gains far more
than a lightly-used hot-rate bench man. Measured on the real bundle: 440 of ~500 rankable players
change rank once Val/G is priced above replacement — the same reason real VORP re-ranks a per-minute
rate stat substantially, not a defect.

`check:hoops:explain` adds the ledger-chain assertion above (every carrier) and re-derives the
compare page's Jokić-vs-Wembanyama anchor on the SHIFTED blocks (not the raw wire ones, since that's
what the page now actually renders); `check:hoops:players` adds `checkReplacementLevels` (the
off_repl+def_repl identity, and that `rankPlayers(…, levels)` preserves order under net/off/def on
the real bundle) alongside a rankPlayers-with-levels re-run of the synthetic stack fixture.
`pricing.ts` is untouched — it keeps reading the old `value_per36`/`replacement_per36` pair exactly
as before; this is display only.

#### Side by side (`/hoops/players/compare?a=&b=`) — 2026-09-02

Two players' ledgers in two narrow columns **at every width** (a comparison read one man at a time
is not a comparison — that sets the four-digit numbers and the short row labels), the wage sheet
as paired bars on ONE shared scale, and a closing sentence saying who is rated higher, by how much
a game, and the single biggest reason. `?a=`/`?b=` are the whole state, so every comparison is a
link; only the two `<select>`s are client code (`ComparePicker.tsx`, which also supplies the
player page's "Compare with…" shortcut). An unknown id 404s; `a` alone renders the picker filled.

🔴 **The "biggest reason" is NOT the biggest gap in the printed table.** Six of the ledger's rows
contain each other (mixed is box+history, the scouting report is that plus aging, the rating is
that plus the tape), so a max over them counts one difference three times. The reason is picked
over the ADDITIVE terms — `final = w·history + (1−w)·box + aging + tape move`, or the coarse
`scouting + tape` both shapes support — in `lib/hoops/compare.ts`, which also owns the ledger's
ROWS and wording so the single-player page and this one cannot drift. 🔴 And the biggest gap does
not have to run the LEADER's way: when it favours the trailing man the sentence says so ("the
biggest single gap actually favours X … so Y is ahead on the rest of it") rather than claiming a
reason the numbers contradict. 🔴 The block carries `weights` even for a man with NO history to
mix in (403 of 532 carriers are box-only) — gate any "mixed 20% history" copy on
`explain.history`, never on `weights`.

Gate: `npm run check:hoops:explain` grew a comparison section — the additive terms must sum to the
shipped rating on every carrier, and for two named anchors (Jokić, who has a history half, and
Wembanyama, who does not) the reason is re-found LONGHAND off the raw JSON and every figure in the
sentence is extracted back out and matched to a block quantity ("36" is the only literal). 8/8
falsification probes broke it.

#### The usability pass (2026-09-02)

**Phone-fit conventions that look like regressions but are decisions (2026-09-02):** box scores
abbreviate names to first initial below `sm` and drop the `Pts p10–p90` column there (the
`VarianceNote` carries the spread), and scroll sideways rather than truncate; the matchup pickers
show `TRI — Nickname` because no full team name fits a half-phone-wide `<select>` at a readable
size, with tri, rank, strength and form on the context line under each; the Players rows below
`sm` drop the duplicated val/g text (it is the right-hand column) and shorten the evidence string;
the team page roster is on the STACK model (val/g + rate), the same one the ranking and the player
page use, sorted by value a game — the older flagship per-36 no longer appears there.

**The phone-fit gate: `npm run check:hoops:mobile`** (`scripts/check-hoops-mobile.mjs`; `FEED_BASE`
defaults to `http://localhost:3000`, pass `--password` or set `FEED_PASSWORD` for production, `--out`
picks the screenshot directory). The usability pass below was judged by a human taking screenshots,
which does not repeat — this is the runnable version. It drives the *installed* Google Chrome through
`playwright-core` (a devDependency that never downloads a browser; `CHROME_PATH` names another
binary) at four widths — a synthetic 280 for a folding phone's cover screen, 320, 375 and 430 —
dark, and walks twelve pages (the seven below plus the five scores pages, see "The cover screen"): the matchup (including a sim and a best-of-seven), Teams, a team page,
the rankings, a player page, the side-by-side comparison, and a fresh game. Per page and width it asserts the page does not scroll
sideways, that nothing carrying Tailwind's `truncate` is *actually* clipping its text (escape hatch:
`data-truncate-ok` on the element — there are none today, adding one is a decision), that every
`<select>`, `<button>` and `<a>` in `<main>` has its right edge on screen (controls inside a
deliberate `overflow-x` scroller, i.e. the nav tabs, are skipped and counted), and that the page
rendered its named landmark at all, so a dead server or a login redirect can never pass by rendering
nothing. A failure prints the offending element's tag, classes and text and saves a full-page
screenshot to `/tmp/hoops-mobile/`. Falsified 36/36 with `--falsify`, which injects a 2000px element,
squeezes a `truncate` to 20px and parks a button off the right edge on every page at every width.
Two traps worth keeping: `innerText` is useless for the landmark assertion because CSS `uppercase`
transforms it, and `textContent` is worse because it includes the RSC flight payload — so the script
walks visible text nodes itself; and a click that lands before React hydrates is swallowed silently,
so every interaction retries until its answer appears. Deliberately **not** in `prebuild` — it needs
a running server, exactly like `check:tracking-hidden`.

Judged on iPhone-emulated screenshots, not on the source. What changed and why:
- **`HoopsNav` is compact**: one line ("Hoops · games through Apr 12, 2026", the results window's
  end via a `through` prop every page passes) plus the tabs. The old three-line preamble spent a
  quarter of the first phone screen on developer words.
- **The matchup offers the same lenses as Teams and defaults the same way** (`availableRatingModes`
  + `resolveRatingMode`): it used to offer three and default to the blend while Teams offered four
  and defaulted to the nightly read the sim actually prices with. Same on the team page's cards.
- **Matchup**: the pickers are in the URL (`?home&away&mode&neutral`) before a sim is run; a swap
  button; "Surprise me" (random pair); the answer scrolls into view on a phone; keyboard `s`/`x`/`r`;
  the Sim button says how many games. Head to head this season under the button (`GET
  /api/hoops/meetings?a&b`, the pure `meetingsBetween` in `matchup.ts` over schedule + closing lines
  + the results window), and after a sim, our line next to the market's closing line the last time
  the two met — **framed as the sim's read, never an edge** (HOOPS_PLAN.md §8; the sentence says the
  market misses by less than we do). **Best of seven** on demand: a second, mirrored sim for the
  other floor, then `lib/hoops/series.ts` (pure, 2-2-1-1-1 state walk) — labelled regular-season
  strength with no playoff rotation tightening, because the engine here has none.
- **Teams**: the nightly provenance and the disagreement note fold under a visible summary line;
  the abstained-teams disclosure stays outside the fold (correctness, not polish). Rating blurbs
  rewritten in basketball terms (`MODE_COPY`).
- **Players**: a name search (accent-insensitive). **Team page**: a link into the league ranking
  filtered to the team, roster names link to the player page. **Game page**: "Sim another night"
  at the top next to the score, not only under two box scores.
- Gate: `npm run check:hoops:matchup` (in `prebuild`) — series odds against the closed form for a
  constant p, complement symmetry on the mirrored court pattern, monotonicity, home court favouring
  its holder; head to head anchored on real facts (the 2025-26 opener was HOU at OKC on 2025-10-21,
  division rivals meet four times) and finals attached only inside the results window.

#### The player rankings (`/hoops/players`)

Every rostered player ranked by the value model, with the offence/defence split that had been
shipping in the bundle and reaching nothing. Three controls, all client-side over a payload that
already contains the whole league: a Net/Offence/Defence sort, a team `<select>`, and a
rotation-only toggle. A row links to that player's team — there is deliberately no player-detail
page in this round.

🔴 **The sign convention is the OPPOSITE of the team one, and both are right.** A player's value
splits **additively** — `value_off_per36 + value_def_per36 === value_per36` — and a **positive
defence is GOOD defence**, points prevented. `netOf()` in `rating.ts` is `off − def` for a TEAM,
where a positive def means points ALLOWED. Two conventions in one bundle is a standing invitation
to "fix" the plus into a minus, so `lib/hoops/playervalue.ts` carries the reasoning and
`check:hoops:players` asserts **both directions**: that the plus form reconciles (524/524 players
on the committed bundle) **and that the minus form still does not** (0/524). Asserting only the
first would pass happily on a bundle whose defence sign had been inverted upstream. Backed by
real-NBA anchors rather than internal agreement — Rudy Gobert (four DPOYs) and Wembanyama must
read def > off; Curry and Trae Young must read off > def. If one of those names leaves the league
the check fails and says the anchor list is stale, which is the loud failure that matters.

🔴 **The importer used to drop the split on the floor.** `hoops_players.json` has carried
`value_off_per36`/`value_def_per36` all along — the exporter even ships a `value_off_def_note`
about them — and `writeBundle`'s INSERT simply never wrote them, so the read model did not have
them and nothing noticed. The insert now goes through `playerRowsFromBundle` (in the pure module)
so the build gate can drive the REAL projection, and the gate cross-checks the INSERT's column
list against the REAL DDL from `lib/db.ts` in a throwaway cwd, then round-trips 25 real players
through both. 🔴 **An existing read model needs one forced rewrite to backfill**: the columns
arrive by additive migration but every value is NULL, and an unchanged content hash would keep it
that way forever — so `StoredState.hasPlayerSplit` joins `hasScalars` in the no-op condition,
same trick as #73 and for the same reason. **A PUSH-sourced volume cannot backfill from disk at
all** (a push is authoritative by design and the players file is not retained), so it needs a
fresh `hoops publish-hub` from the Mini; until then the page drops the two sorts that would rank
nobody and says why, rather than rendering a column of dashes.

🔴 **Display only — pricing stays on the net.** The wire contract declares `symmetric_off_def`,
and the exporter's own note says these fields are unused until a v2 `split_off_def` flip on BOTH
sides. `check:hoops:players` asserts `pricing.ts` and `boxscore.ts` have not learned the field
names.

**Honesty carries, on screen and not in tooltips:** what the number means in one line, the
bundle's `value_as_of` date, replacement level (so a bench player sitting below zero reads as
intended), the count of players with no value estimate at all, and the rate caveat — this ranks by
a per-36 *rate*, so a deep-bench name can out-rank a star. Two halves to that: a `!` flag on
anyone under hoops-sim's own `absorption_rotation_floor_minutes` (read by name off the blob's
constants, never hardcoded — the page simply drops the lens if a bundle lacks the constant), and
the games-played count on every row, because a big number off a three-game season is mostly the
model's prior talking. 🔴 **A team filter never renumbers.** Ranks are LEAGUE ranks computed
before any filter runs, so LAL reads Luka #11 and Austin Reaves #91 rather than #1 and #4 — the
page is a league ranking and a filter is a lens on it. Asserted, because re-ranking after
filtering is the obvious "tidy-up".

**Key files:** `lib/hoops/playervalue.ts` (**pure** — the sign convention, `rankPlayers`,
`filterPlayers`, `playerRowsFromBundle`), `components/hoops/PlayersClient.tsx`,
`app/hoops/players/page.tsx`, `scripts/check-hoops-players.ts`. Falsification at merge: defence
sign inverted, off/def swapped, a half-split player, the importer dropping `value_off_per36`
again, the schema losing `value_def_per36`, `filterPlayers` renumbering, `pricing.ts` reaching for
the split, and `rankPlayers` dropping unvalued players — 8 probes, all 8 broke the check.

#### The engine port (milestone 2)

`lib/hoops/engine.ts` is a port of hoops-sim's `sim.py::simulate_game`, and `lib/hoops/rng.ts` + `philox.ts` + `blake2b.ts` port `hoops.rng`. **Bit-exact parity with numpy was achieved and is asserted, not hoped for**: 480,000 draws (uniforms + normals, tail path included) verified bit-identical to numpy, and every per-replicate score/possession-count/OT value identical to Python across both fixtures.

🔴 **The RNG is Philox4x64, not PCG64** — `HOOPS_PLAN.md` §6 originally said PCG64 and was wrong (corrected there now). Philox is counter-based lane arithmetic, so it ports with plain 64-bit math and no 128-bit multiply.

🔴 **`lib/hoops/ziggurat.ts` is generated, not authored.** numpy's `standard_normal` is a 256-level ziggurat whose tables are C constants not exposed to Python and not shipped in the wheel. They were recovered two independent ways that agree bit-for-bit: empirically (on the fast path `x = rabs * wi[idx]`, so one raw uint64 and one normal from two identically-seeded streams give `wi[idx] = |x| / rabs` exactly), and by locating that recovered block verbatim inside numpy's compiled `_bounded_integers` .so, which yielded the adjacent `ki`/`fi` tables. `ki[0] * wi[0]` reproduces `ziggurat_nor_r` to the last ulp — that's what confirms `ki` is the normal table, not the exponential one beside it. The file's own header records the method. If a future numpy changes these, the fixture fails, which is correct.

🔴 **Relative imports inside `lib/hoops/` use explicit `.ts` extensions** (`from "./philox.ts"`), and `blob-contract` / `nba-franchises` are `.ts` modules rather than JSON. **Do not "normalise" either.** Both exist so plain `node` can execute `scripts/check-hoops*.ts` directly against the REAL engine modules — Node's type stripping resolves only explicit `.ts` specifiers, and it requires import attributes for JSON. Webpack accepts the same specifiers (verified), so nothing is lost. Consequences: `package.json` pins `engines.node >= 24` (type stripping shipped unflagged in 23.6) with a matching `.nvmrc`, and `tsconfig.json` sets `target: ES2020` for the Philox BigInt literals.

**Not ported, deliberately:** `LineupPlan` (the L3 per-slot on-court delta). The committed export carries no lineup plan, and Python's `lineups=None` path is bit-identical to an all-zero plan — that's the path reproduced. It's a stated omission, not a silent approximation.

**Measured throughput** (Mac Mini, node): a 2000-replicate distribution takes **~606ms**, ~0.66M possessions/sec — only ~3× slower than vectorized numpy, but well above `HOOPS_PLAN.md` §0.2's "tens to a few hundred ms" estimate, which the live-while-editing studio (milestone 4) is premised on. **~53% of that is the BigInt Philox** (319ms of 606ms is RNG alone), so 32-bit limb arithmetic in `philox.ts` is the obvious lever, with the fixture as the safety net proving the optimisation changed no draw. 500 replicates is 172ms if fewer replicates turn out to be acceptable.

**The gates: `npm run check:hoops` and `npm run check:hoops:fixture`, both wired as `prebuild`.** It is deliberately *not* the export agreeing with itself — hoops-sim's own `validate_export` already does the producer-side checks. This asserts the committed bundle against things true independently of it: the real NBA (30 franchises with fixed conference/division assignments, 82 games each, 1,230 total, and games that cannot end tied), mathematics (probability rows sum to 1, CDFs are monotone 0→1, the PPP grid matches its declared min/max/step), and the engine's declared contract (`PARAM_VERSION` must match, or a blob from an older fit fails the build). It also pins both landmines carried over from hoops-sim: no score column may reappear in `hoops_lines.json`, and no result may be a tie. Falsification-tested at merge against 14 perturbations (stale `PARAM_VERSION`, dropped team, wrong division, null/NaN rating, tied final, resurrected score column, broken probability row, non-monotone CDF, missing schedule game, mis-joined line, unknown player team, truncated `theta_grid`, fixture swapped for the production fit) — all 14 failed the check.

`check:hoops:fixture` is the cross-implementation one, and it has **two halves that are not redundant** — which was established by falsification, not assumed:

- **`hoops_fixture.json`** — the synthetic fixture hoops-sim's own `hoops verify` also asserts. Five laddered rungs (seeding digest → raw Philox → uniforms → ziggurat normals → box score) so a break localises itself. Its `ParameterSet` is deliberately synthetic so the pinned result doesn't move when the model is re-fit. It is the **only** check that exercises `pace_sigma`/`efficiency_sigma`: production ships both at **0.0**, so against the real blob you can delete both latents entirely and nothing notices.
- **`hoops_realblob_cases.json`** — Python `simulate_game` over the exact rounded blob that ships, 5 matchups × 200 replicates. It is the **only** check that reaches overtime (39 replicates do), the end-game time buckets, the margin buckets, and margin feedback inside the end-game window — an 8-replicate fixture never ties. Regenerate with `cd ~/Code/hoops-sim && uv run python ~/Code/keith-hub/scripts/gen_real_blob_cases.py` **whenever the blob is regenerated**; it is keyed to the blob's sha256 and fails loudly when they drift, deliberately, because a new fit means the cross-implementation evidence has to be re-established rather than assumed. The check also fails if the cases stop reaching OT, so coverage can't quietly shrink while staying green.

Engine falsification at merge: HCA not halved, margin feedback inside the end-game window, the duration row taken from the post-transition start type, the dispersion shrink dropped, a pending possession redrawn instead of resumed, the possession flip removed, the opening tip inverted, the end-game time bucket off by a second, the margin bucket boundary off by one, OT not triggered on a tie, and each latent dropped — every one caught by at least one half. (One perturbation is genuinely undetectable and correctly so: `searchsorted` left vs right differ only when `target_ppp` lands exactly on a grid point, where both sides interpolate to the same theta.)

### Jobs — new senior roles at watched companies (`/jobs`)

A daily radar over the careers boards of the companies in `config/jobs.yml`: the Mac Mini reads
every board, the hub stores what passes a loose title filter, a cheap Claude pass scores each role
against the profile, and one push goes out when something new and plausible appears. Section
`g j`, group **Work**.

**`config/jobs.yml` is the whole admin panel** — the watchlist (`companies:`), the profile text the
scorer judges against, the fit lines, the title filter, and the notification switches. Edit, merge,
done: the hub reads the deployed file, and the collector asks the hub for it
(`GET /api/jobs/collector/config`), so nothing changes on the Mini and there is exactly one live
copy. 🔴 `check:jobs` (in `prebuild`) refuses a file with a mistake in it — unknown collector,
duplicate key, bad regex, a Workday URL with no site — so a typo fails the deploy, not the 6 AM run.

🔴 **The split: ALL collection runs on the Mac Mini; the hub only stores, scores and notifies.**
Workday rate-limits cloud IPs, so that half cannot run on Railway. Running the public-API boards on
Railway too was considered and rejected: it would mean two schedulers, two failure paths and two
half-runs to stitch into "one push per run", to save nothing — the Mini reads all 83 boards in about
ten minutes. The Mini holds one secret (the ingest signature) and no API key; scoring happens on the
hub because that is where `ANTHROPIC_API_KEY` and the dismissal history already live.

**The collector** (`scripts/jobs-collect.ts`, plain node, 🔴 NO `node_modules` — `check:jobs` walks
its import graph and fails on any bare import; it runs from a checkout that never had `npm install`).
- Lives at `~/Code/keith-hub-jobs-collector`, a git worktree of this repo detached at `origin/main`.
  `scripts/jobs-collector-run.sh` (the launchd entry, LaunchAgent `com.local.keith-hub-jobs`, daily
  06:15) first moves that checkout to the latest `origin/main`, so a merged collector fix needs no
  step on the Mini. Never point the LaunchAgent at the dev checkout — it sits on arbitrary branches.
- Secret: `~/.config/keith-hub-jobs/env` (`JOBS_INGEST_SECRET`, `JOBS_HUB_URL`; chmod 600, generated
  by the installer, never in a repo, never behind `op`). Logs: `~/Library/Logs/keith-hub-jobs/`.
  State (`~/.local/share/keith-hub-jobs/`): `detail-cache.json` (a posting's pay and description are
  fetched once, then reused for 14 days — it is why day two makes a fraction of day one's requests)
  and `last-run.json` (the last payload sent).
- **`scripts/jobs-collector-install.sh`** sets all of it up; **`… --check` is the fail-loud check**
  (LaunchAgent loaded, secret present and private, the hub accepts this Mini's signature, a log
  newer than two days). `… --uninstall` removes the LaunchAgent only.
- **What does the hub hold?** From the collector checkout, with the env file loaded:
  `node scripts/jobs-collect.ts --report` prints the last run, failing and empty boards, and the
  open roles by fit with the scorer's sentence (`--fits likely,possible,below,filtered`, `--json`).
  No browser, no hub password; exits 1 if the hub has no healthy run. It reads
  `GET /api/jobs/collector/report`, signed like the other machine routes and read-only.
- **Does a push actually arrive?** `node scripts/jobs-collect.ts --test-push` (same checkout, env
  loaded) has the hub send one real notification and says which link failed if it didn't: no
  device subscribed, the subscription rejected for good, or a passing error. 🔴 It makes a sound
  on the phone — only when asked. Don't fake a failed run to test pushes; that leaves a failed run
  in the status block until the next collection.
- By hand: `npm run jobs:collect -- --dry-run --local-config [--only key,key] [--platform Workday]`
  prints what it would send and posts nothing. `--only`/`--platform` make a **partial** run.

**Collectors** (`lib/jobs/collectors/`, one function per platform, registry in `index.ts`):
`greenhouse` `lever` `ashby` `smartrecruiters` `workable` (public APIs, `public.ts`) · `workday`
(`workday.ts`) · `oracle` `eightfold` `avature` (`enterprise.ts`) · `teamtailor` `jobvite` `ukg`
`rippling` `wordpress` `pinpoint` `kula` `radancy` `successfactors` `dassault` and the generic
`page` watch (`others.ts`). Things that are not obvious and were each learned from a real board:
- 🔴 **`collectBoard` never throws.** A 404, a changed page, a hang (12-minute cap) or a bug comes
  back as `ok:false` with a reason and the run continues. One broken board never kills a run.
- 🔴 **Politeness is in the HTTP client, not the collectors** (`runtime.ts` `Http`): one serial
  queue per host with a minimum gap, bounded retries with backoff on 429/5xx (Retry-After
  honoured). **All Workday tenants share ONE queue** — they are one service behind many hostnames —
  spaced by `collect.workday.delay_ms`. If Workday boards start failing with 429, raise that number.
- **Workday / Radancy / Avature are searched, not listed.** A tenant can hold thousands of postings
  at 20 a page, so those collectors run `collect.search_terms` ("director", "head of", …) and
  filter the results. Workday's `total` is only right on the first page. 🔴 Workday paging is
  adaptive: results are relevance-ranked with title matches first, but Medtronic's sixth page of
  "director" is still 19 directors of 20, so a search is read for as long as pages still name a
  senior level and stops after two that don't (`max_pages_per_term` is only the ceiling; the log
  says so if a search hits it). A fixed five pages silently missed most of the big tenants' roles.
- **Oracle** returns 200 with NO jobs unless the request carries
  `expand=requisitionList.secondaryLocations`, and silently caps `limit` at 200. Its flex-field
  salaries are the tenant's internal structure and can disagree with the posted sentence (Quest's
  do): the sentence wins, flex fields are the fallback only when they include a maximum.
- **Eightfold's documented list endpoint is switched off** (403). `/api/pcsx/search` works but is
  10 a page and full-text ("director" matches 3,348 of Northrop's 3,497), so the list comes from
  the board's **sitemap** (every id and title slug in one request) plus the newest search pages to
  cover the sitemap's day of lag. A slug is lossy, so the real title is re-checked after the detail call.
- **Workable** answers for other people's slugs: the account `name` is compared with the row's
  (`account_name:` to override). **Node's default User-Agent is refused** by UKG and others, so
  every request sends a browser one.
- **Structured pay beats parsed pay** (Greenhouse `pay_input_ranges`, Ashby, Lever, Kula, Rippling).
  Otherwise `lib/jobs/pay.ts` reads the range out of the description; its rules (second figure
  without a `$`, "$180-220K", hourly rates, never "$6.6 billion" or a sign-on bonus, the
  highest-topping range when a posting lists several) are pinned in `check:jobs`.
- **`page`** is the fallback for anything else: the careers page's job links and titles, with
  optional `link_pattern` / `rows_pattern` / `scope_pattern` / `title_from: slug` on the row, or
  `render: chrome` for a JS-only page (headless Chrome, 🔴 always `--mute-audio`, pinned). None of
  the current boards needs Chrome.
- What moved since the watchlist Sheet was written (2026-12-08): 10x Genomics → Kula; bioMérieux →
  Jobvite (US feed; careers.biomerieux.com bot-checks scripts); Synthace → Pinpoint; Siemens →
  Avature; L3Harris → Radancy; Catalent is Workday behind Phenom; MachineMetrics, HighByte and
  LabWare have no ATS (page watch).

**Auth for the machine routes** (`lib/jobs/sign.ts`): `POST /api/jobs/ingest` and everything under
`/api/jobs/collector/` (`config`, `report`, `test-push`) are exempt from `middleware.ts` and verify an HMAC-SHA256 request
signature themselves — `x-jobs-timestamp` + `x-jobs-signature: v1=HMAC(secret,
"<ts>.<METHOD>.<path>.<sha256(body)>")`, five-minute window, timing-safe compare. Same family as
`lib/auth.ts` (an HMAC over a shared secret, the secret never sent), per request rather than per
cookie. 🔴 **Fails CLOSED when `JOBS_INGEST_SECRET` is unset** — the `HOOPS_IMPORT_TOKEN`
convention, not `FEED_PASSWORD`'s. Everything else under `/api/jobs` is behind the hub cookie.

**Storage** (`lib/jobs/store.ts`; tables `jobs`, `jobs_runs`, `jobs_boards`), each rule pinned:
- 🔴 **Fit is not a column.** It is computed on read (`lib/jobs/fit.ts`) from the stored posted
  range, the stored score and the current config: tops out ≥ `fit.likely_min` = Likely, ≥
  `fit.possible_min` = Possible, lower = Below target, no posted range (or not dollars) = Unknown;
  a score under `scoring.min_score` = Not a match whatever it pays. Editing a threshold re-buckets
  every role on the next page load. Never "fix" this by storing the label.
- 🔴 **A board's first successful read is its baseline**: its roles are stored and scored but can
  never notify. That is what makes the first run a silent seed, and what stops adding a company
  (or a board recovering after being broken on day one) from pushing its whole back catalogue.
- 🔴 **A failed board changes nothing about its roles.** Only a successful read can add, refresh or
  count a role as missing. A role is "removed" (`gone_at`) after it is missing from **two**
  consecutive successful reads, and is the same row again if it reappears. A refresh never blanks
  a pay range or description an earlier run found.
- A full run names every board; one no longer named has left the watchlist (its roles are removed,
  its board row deleted). A partial run leaves unvisited boards alone and never pushes.

**Scoring** (`lib/jobs/score.ts`): `claude-haiku-5-5` (config `scoring.model`), batches of 8, the
reply constrained to a JSON schema (`output_config.format`): score 0–100, an exclusion flag, one
sentence. 🔴 **Dismissals feed back as examples**: the newest `scoring.examples` "not for me" roles
and saved/applied roles are listed in the prompt, so they shape the next roles that arrive (nothing
is re-scored retroactively). Posting text is untrusted and is passed as data. A failed call leaves
roles "Not scored yet" and is retried each tick, five times at most. No `ANTHROPIC_API_KEY` =
nothing is scored and nothing breaks.

**Notifications** (`lib/jobs/notify.ts`; `push` is injected everywhere so `check:jobs` can never
reach a device). Two switches in the config:
- `notify.roles` — one push per settle, never per role: "3 new roles — Head of Software Product at
  Lila Sciences; …", Likely before Possible, opening `/jobs`. Only new (non-baseline), scored,
  still-open, un-acted-on roles whose fit is in `notify.fits`. Nothing new = no push. **On since
  2026-12-09** (the owner turned it on after reviewing the first run). Set it to `false` to tune
  quietly: while it is off the same roles are marked `held` and the status section shows what the
  push would have said. Turning it on never pushes the backlog — held and baseline roles are settled.
- `notify.health` — a run that failed outright, a run where `failing_fraction` of boards failed,
  or nothing received for `stale_hours` (once a local day; never before the first run).
`lib/jobs/tick.ts` does score → settle → stale check, after each ingest and on every poll cycle
(`lib/fetcher.ts`), so a restart mid-scoring just finishes on the next cycle.

**The page** (`app/jobs/page.tsx`, `components/jobs/JobsClient.tsx`, read model
`lib/jobs/view.ts`): Open roles grouped Likely / Possible / Unknown, new ones first; Below target,
Not a match and Recently removed collapsed underneath; views for Saved, Applied, Dismissed (`1`–`4`).
Each card: company, title, fit, the scorer's sentence, posted range, location, a remote / hybrid /
onsite chip (onsite flagged in the accent), `s` save · `x` not for me · `a` applied on the focused
card. The status block at the bottom is the collector's health: last run, companies per platform,
failing boards with their errors, unscored roles, what the last alert said or would have said.

**Adding a company:** add an entry under `companies:` (name, group, platform, collector, url — the
file's own header lists what each collector needs), merge. Its first read is a silent baseline.
**Adjusting fit:** `fit.likely_min` / `fit.possible_min` (instant), `scoring.min_score` (instant),
`title_filter` (takes effect on the next run, since it decides what is collected at all).

**The gate: `npm run check:jobs`** (in `prebuild`, no network). Its external anchor is
`jobs-fixture/expected.json` — the ten roles the owner checked by hand on 2026-12-08 — against real
board responses recorded that day (`jobs-fixture/http.json`): the collectors must reproduce the
same ranges, fits and remote flags. Stated limit: the recorded boards are Greenhouse, Ashby, Lever,
Workable, Workday, Oracle and Teamtailor; the other collectors were verified live on 2026-12-08 and
are watched by the status block and the health push, not by the build.

## PWA setup (read this before touching app/layout.tsx)

The Feed is installable as an iOS PWA. There are TWO non-obvious gotchas baked into the code that are easy to undo by accident:

### 1. Manifest link is hand-rolled, not via metadata.manifest

Next.js 14.2.3 hardcodes `crossOrigin="use-credentials"` on the metadata-generated `<link rel="manifest">` tag (see `node_modules/next/dist/lib/metadata/generate/basic.js`). iOS Safari **silently fails** to fetch a manifest with that attribute, so "Add to Home Screen" produces a regular bookmark instead of a real PWA install. There's no way to disable the attribute through the metadata API.

The workaround:
- Serve the manifest as a static file at `public/manifest.webmanifest` (NOT `app/manifest.ts` — Next.js auto-discovers `app/manifest.*` and injects the same broken link tag)
- Emit `<link rel="manifest" href="/manifest.webmanifest" />` directly inside `<head>` in `app/layout.tsx`
- Do NOT set `metadata.manifest`

Verify with: `node scripts/inspect.mjs html` — should show exactly one manifest link tag with no `crossorigin` attribute.

### 2. Opening external links uses an anchor click, not window.open

iOS standalone PWAs have a long-standing quirk: `window.open(url, "_blank")` opens the URL in BOTH Safari AND an in-PWA SFSafariViewController-style overlay. The fix is to programmatically click an `<a target="_blank">` element instead — iOS treats that as a clean handoff. The pattern is duplicated in `FeedClient.handleOpen`, `SavedClient.handleOpen`, and `ReadClient.handleOpen`. If you add another view that opens links, copy the pattern.

(Note: even after this fix, links still open in iOS's in-app SFSafariViewController-style browser, not Safari proper. That's the iOS 16.4+ standard for PWAs and there's no clean API to override it.)

### Service worker
- `app/sw.ts` is the Serwist source, compiled to `public/sw.js` at build time by `@serwist/next` (configured in `next.config.mjs`). The generated files are gitignored.
- `components/ServiceWorkerRegister.tsx` registers the SW on the client.
- `skipWaiting: true` and `clientsClaim: true` mean a fresh build replaces the previous SW on next launch — but iOS PWAs may need a force-quit (not just close) to actually pick up the new bundle.

### Christmas — the shared gift list (`/christmas`, `/christmas/helper`)

Started life as a Claude artifact; ported (2026-11-19) so Kim can use it from her phone with no Claude
account. Hub type and tokens, with a Christmas palette: `cat-xmas` (pine) and `cat-xmas-gold` beside
the hub's red accent (all three theme blocks in `app/globals.css`), a little CSS snow over the header
(`.xmas-snow`, off under reduced motion) and a candy-cane stripe for money spent against a budget
(`.xmas-candy`; solid red once over). Two tabs, `ChristmasHeader` (`1` / `2`): **List** and **Helper**.

- 🔴 **Its own passcode, separate from the hub password** (`lib/christmas/auth.ts`, checked in
  `middleware.ts` BEFORE the `FEED_PASSWORD` bypass). `CHRISTMAS_PASSCODE` → `xmas-auth` cookie
  (HMAC of the passcode, ~400 days); the passcode cookie opens `/christmas*` and `/api/christmas/*`
  ONLY. The hub cookie opens it too. **Fails CLOSED**: unset passcode = no passcode cookie is valid,
  and an unset `FEED_PASSWORD` does NOT open this section (it holds the kids' names and an endpoint
  that spends the API key). `/christmas/login` + `POST /api/christmas/auth` (303, attempts
  rate-limited per address) are the only public paths. A passcode-only visitor gets the pages without
  the masthead and rail (`GuestChrome`, rendered when the hub cookie is absent; needs the
  `hub-masthead` class on the Masthead header).
- **Storage**: `xmas_people` + `xmas_gifts`; total budget, revision counter and the one-time seed
  flag in `kv` (`christmas_total`, `christmas_rev`, `christmas_seeded`). `lib/christmas/store.ts`
  validates every write (status one of five, money finite cents, ids `ID_RE`, strings capped) and
  bumps the rev in the same transaction. The seed runs once ever, keyed on the flag — an emptied list
  is never re-filled.
- 🔴 **The six and the Family split** (`lib/christmas/shared.ts`: `CORE_PEOPLE`, `familySplit`,
  `personTotals` — the ONE place a person's numbers are worked out; the page and the helper's list
  JSON both read it). Keith, Kim, Addie, Lydia, Scarlett and Hudson are core members with fixed ids:
  they can't be removed or renamed (`store.ts` refuses; the page offers no remove button), and one
  missing from an older volume is put back on the next read. Gifts for **Family** are shared by the
  six: each core member's spent / estimate / left includes an equal sixth of every Family gift (the
  section says so on screen). Family is never a budget line (the store refuses the name); a "Family" line typed in before the
  split is kept in the database but left out (`budgetPeople`), so its budget isn't counted on top of
  the six. A core member re-added by hand under another id is re-keyed to the core id, never
  doubled. Anyone
  added by hand sits after Family and is outside the split. Page order: the six, Family, everyone
  else.
- **API**: `GET /api/christmas[?since=rev]` (`{unchanged:true}` when nothing moved), `PUT|PATCH|DELETE
  /api/christmas/gifts/[id]` and `/people/[id]`, `PUT|DELETE /api/christmas/config`. PUT is
  create-or-replace. Ids are made by the client so a write shows before the server answers.
- **Live updates** (`components/christmas/ChristmasClient.tsx`): poll every 3 s while visible.
  Writes apply locally first, queue one at a time per document, and a poll that started before or
  during a write is discarded; once writes settle the page re-reads the full list. 🔴 `Field` keeps a
  local draft while focused, so an incoming edit never replaces what someone is typing.
- **The helper** (`lib/christmas/helper.ts`, `app/api/christmas/helper/route.ts`,
  `components/christmas/HelperClient.tsx`) — the books "Ask" chat adapted: ONE shared thread
  (`xmas_helper_turns`, `helperStore.ts`), NDJSON streaming, finished and saved even if the browser
  goes away, orphaned questions dropped. The page re-reads the thread every 3 s while on screen, so
  the other person's questions, answers and undos appear on their own (new turns never move the page). Claude (`claude-opus-5-5`, effort medium, server-side refusal
  fallback, top-level `cache_control`) runs in the SDK's **tool runner** with six `strict` tools —
  `add_gift`, `update_gift`, `delete_gift`, `set_budget`, `remove_person`, `set_total_budget` — which
  are the whole of what it can change. 🔴 Each tool writes through the same validating store as a
  hand edit; a store refusal goes back to the model as a `ToolError`. Each change records a line
  (streamed as `{t:"change"}`, shown under the answer) and an undo step; `POST
  /api/christmas/helper/undo {turnId}` puts one answer's changes back in one transaction. The list
  JSON is read from the database on the server, never from the request. 🔴 **Who asked** (`lib/christmas/identity.ts`):
  a valid hub cookie means **Keith** (even with the passcode cookie too); anyone else past the
  middleware came in by passcode and is **Kim**. Decided on the server per request, stored on the
  question (`xmas_helper_turns.author`), shown above it ("Kim asked"), and given to the model ("Kim
  asks: …") so it knows who it is talking to. 🔴 Strict schemas share a
  per-request budget (20 strict tools, 24 optional params, 16 union/nullable params); the tools use
  6/13/3 and `check:christmas` pins it. Limits: 6/min and 40/hour per device, a durable
  `CHRISTMAS_HELPER_DAILY_CAP` (default 150) per UTC day in `kv`, questions ≤1000 chars.

### Fretboard notes (`/practice/notes`, `g f`)

A note memorizer under Guitar. Two questions about one (string, note) cell: **Find it** ("Find G on
the A string": tap the fret, or play it into the mic) and **Name it** (a dot on the neck, pick its
name from twelve); **Mix** alternates. Settings: strings, a fret window, naturals only.
- **Engine** `lib/practice/noteQuiz.ts` (**pure**, imports NOTHING). Each cell keeps `n`, right
  first time, streak, a recent-accuracy average and a time-to-right average; `mastery` is accuracy
  × a speed factor (full at ≤2.5 s, half at ≥8 s), shrunk until three answers. The next question is
  drawn with weight `(1 − mastery)² × 4 + 0.15` (unseen = 3), never the same cell twice running.
  A miss followed by the right answer is still a miss.
- 🔴 **The mic can't tell strings apart** — G3 is the open G AND the A string's 10th fret. "Right"
  means the exact pitch the asked string makes at an answer fret inside the window; the right name
  in another octave is a hint ("not one the A string plays here"), not a miss. Notes that began
  before the question are ignored (the last answer still ringing). Three wrong notes reveal it.
- **Mic is Scale Hero's** (`components/scale-hero/useMic.ts` + its calibrated noise floor), reused
  untouched. Tap mode needs no mic; on a phone a row of fret buttons sits under the (small) neck.
- **Storage**: localStorage `fretboard-notes:v1` first, mirrored to kv `fretboard_notes` via
  `GET/PUT/DELETE /api/practice/notes` (`lib/practice/noteQuizStore.ts`); stats merge per cell
  toward the copy with more answers.
- **Explore** (`NoteExplorer.tsx`, the Quiz / Explore switch in `NotesClient.tsx`): the whole neck
  labelled (vertical below `sm` so labels are readable). Tap a fret to hear it (Scale Hero's
  `schedulePluck`) and see its pitch, unisons and octave shapes; a note button lights every place it
  lives. Toggles (sharps & flats, octave numbers, octave shapes, sound, 0–12/0–15) are per device in
  localStorage `fretboard-notes:explore:v1`. Positions come from `noteName` / `positionsOf` /
  `unisonsOf` / `octaveShapes` in the engine; the B-string fret shift is computed from the tuning,
  never special-cased.
- **Gate: `npm run check:note-quiz`** (in `prebuild`): the first twelve frets of every string
  against a hand-written neck, the mic verdicts, the record, a seeded learner who always misses one
  cell (it must come back >4× a fair share and head the weak spots), storage. Falsified 6/6 at
  writing (flat weights, octave-blind mic, repeats allowed, a mistuned string, naturals ignored,
  merge reversed).

### Charts (the chord-chart library + setlists)
The **Charts** section (`/charts`) is a personal library of guitar chord charts plus named **setlists** built from that library. It's the one section explicitly built to work offline — the use case is playing a gig with no signal.

**Data model — library + many-to-many setlists.** The flat `charts` table (`lib/charts.ts`) is the full library: every uploaded/pasted chart. A **setlist** (`setlists` table) is a named, ordered selection that *references* library charts through the `setlist_charts` join (`lib/setlists.ts`), so the same chart can live in multiple setlists and editing a chart updates it everywhere. Both join FKs are `ON DELETE CASCADE` (`foreign_keys = ON`): deleting a library chart drops it from every setlist; deleting a setlist drops its membership rows. There is no "default setlist" — the library stands on its own.

**Routes / pages** (all under `app/charts/`):
- `/charts` — the library (`ChartsClient`): list with a client-side, localStorage-persisted **sort** (Recently added / updated / Title / Artist), `+ Add` / `Bulk .txt` create flows, per-row delete, and a link to Setlists. **Editing an existing chart does NOT live here** — it moved to the chart's own page. Add/Bulk/Delete are disabled while offline (writes need the network).
- `/charts/[chartId]` — the autoscroll viewer (`ChartViewerClient`): the configurable-speed autoscroll, font zoom, wake-lock, progress bar — all client-side. Hosts the **Edit** button (opens the shared `ChartForm`), disabled while offline. An optional `?setlist=<id>` query puts the viewer in **setlist mode**: named back link, a "Next ▸" shortcut to the following song (which carries the `?setlist=` chain forward), and the auto-start countdown. **The setlist context is resolved client-side, not from `searchParams`**: the server bakes ALL of the chart's setlist memberships into the render (`getChartSetlistContexts` in `lib/setlists.ts` — setlist id/name + next song each), and the client picks the active one from `location.search` after mount. This is load-bearing for offline: the SW's `charts-pages` cache holds ONE query-less render per chart (warming fetches `/charts/<id>`; matching uses `ignoreSearch`), so anything derived server-side from the query would be missing when a cached page is opened offline from a setlist — which is exactly how the Next button used to disappear at a gig. Because setlist names and next-pointers are baked into chart pages, all three warm keys (OfflineWarm, ChartsClient, SetlistDetailClient) fold in the setlist's `updatedAt`/name and member order, so renames and reorders re-warm member chart pages, not just the detail page.
- `/charts/setlists` — setlists index (`SetlistsClient`): list/create/delete setlists.
- `/charts/setlists/[id]` — setlist detail (`SetlistDetailClient`): the setlist's ordered charts with **drag-to-reorder** (the dependency-free pointer drag — transforms-to-DOM during drag, commit-once on drop), an **Add from library** picker (charts not yet in the setlist), remove-from-setlist, rename, delete, and the **Available offline** toggle.
- `ChartForm` (`app/charts/ChartForm.tsx`) is the shared create/edit form used by both the library (`mode: "new"`) and the viewer (`mode: "edit"`).

**Chords, key and practice links (2026-12-12).** Above every chart, `components/charts/ChartInsights.tsx`: the key, capo, tempo and feel, the main loop with Roman numerals, a diagram for every chord the chart uses (`ChordDiagram.tsx`, drawn in the practice pages' fretboard style; tap for another shape) and links that open Triads, Scale Hero's jam and (when it suits) Ska on the song's progression (`?p=<numerals>&key=` — the Triad and Ska pages read those on load). 🔴 Fingerings are NEVER from the AI: `lib/music/chords.ts` parses the chord names and builds open + movable shapes, each checked note for note (`check:chords`); a fingering the chart writes out itself ("Cadd9  x32033") wins. Links use numerals against the RELATIVE MAJOR, because every tool's key menu and scale boxes are major-key based. The AI reading (`lib/chart-analysis.ts`, `claude-opus-5-5` effort low, JSON schema, `chart_analysis` table keyed by a hash of title+artist+content) supplies the key, the loop, sections with a strum guess, feel, BPM and `skaFit`; without it the key is estimated from the chords and says so. It runs after a create/edit (`analyzeSoon`), on each poll cycle for any chart without a fresh reading (`backfillChartAnalyses`, a few per cycle — this read the existing library), and on demand ("Read again", `POST /api/charts/[id]/analyze`, rate-limited per device). Every model call counts against `CHARTS_AI_DAILY_CAP` (default 80) in kv.

**The house layout.** The same call returns the chart rewritten to one standard (`lib/music/chartFormat.ts`: `[Section]` headers, chords above lyrics, no title/credit junk, spaces only). 🔴 It is applied only when `guardStandardized` passes: the chord sequence is identical, repeats included, and the lyric words are the original's in order with only junk lines dropped (≤12%). The previous text goes to `chart_versions` first; "Earlier versions" → Restore puts it back (and marks the reading fresh, so the next tick doesn't rewrite it again). An edit is read and laid out again.

**Playing it: key, capo, tempo, strum, play-along.** All per device, none of it changes the stored chart. Key −/+ and a capo menu in the panel (`chart-key:<id>` = `{t, c}`; `c` null = the chart's own capo): the page shows the chart moved by `transpose + chartCapo − playerCapo` (`transposeChart` in `chartFormat.ts` keeps each chord's column and leaves headers and definition lines alone), and the diagrams, numerals, loop and practice links follow. `capoOptions` scores each capo 0–7 by how many shapes are open chords and offers the easiest. The speed row gains a `♩BPM` notch when the reading has a tempo (stored as `"tempo"`): the chart takes `songSeconds` (one bar a chord at that tempo, 1–15 min) end to end. 🔴 **A clean tap on the chart pauses Timer autoscroll** with a portaled "Paused · tap to play" button; a drag still never pauses it (a scroll never fires a click). The reading's per-section strum (`D-DU-UDU`) is drawn by `StrumGrid` in the panel and beside the matching `[Section]` header in the chart (number ignored). **Play along** (`components/charts/PlayAlong.tsx`) loops the main loop or one section through Scale Hero's backing (`makeBacking` + `BackingPlayer`), one bar a chord, 50–100% of the read tempo, at the pitch that SOUNDS (written + chart capo + transpose); browser audio only.

**Voice follow — the viewer's second scroll mode.** The control bar has a Timer/Voice segmented switch (persisted globally under `setlist-scrollmode`; the Voice segment renders disabled when SpeechRecognition is unavailable — notably some iOS PWA contexts). In Voice mode the play button becomes a mic: SpeechRecognition (continuous + interim, webkit-prefixed on Safari) listens to the words being **sung**, and `lib/lyric-follow.ts` aligns the transcript against the chart's lyrics to find the current line, which gets an accent highlight and is eased to ~35% viewport height (`VOICE_ANCHOR`). Matching design (all in `lib/lyric-follow.ts`, pure/DOM-free so it's testable without a browser): lyric words are extracted from `parseChart` blocks skipping chord-only lines and section headers (so singing the word "chorus" never matches a `[Chorus]` label); `LyricMatcher.feed` greedily aligns the last 8 recognized words (fuzzy: exact / shared-prefix ≥4 / edit-distance-1 for ≥5 chars) inside a local window around the last position, is **forward-only** — a stray match can't yank the chart backwards — only considers words heard **since the last accepted match** (the matcher tracks a consumed-count into the recognized stream; `sessionRestarted()` resets it when the viewer attaches a fresh recognizer). This fresh-words rule is load-bearing for repetitious songs: interim results re-deliver the same tail constantly, and already-consumed words' only *forward* occurrence is the next similar line, so without it a pure re-feed hopped the highlight off a line before the singer finished it (and dragged tap-back repositioning forward again). The matcher also scales the evidence bar with jump distance measured in **lyric lines**: staying on the current line or advancing to the following line needs ≥2 word hits (1 for a lone word ≥4 chars), but landing anywhere farther — skipping a line, hopping to a later chorus — is a leap needing ≥ `FAR_NEED` = 5 hits, and among qualifying candidates the **nearest wins outright** so repeated lines resolve to their closest occurrence ahead instead of a later section; repositioning is manual by **tapping any lyric line** (voice mode only → `seekToBlock`). Recognition sessions end on their own (silence, engine whims), so `onend` restarts with a **fresh recognizer instance** while following (re-`start()`ing a used one throws on Safari); fatal errors (`not-allowed`, `audio-capture`) stop the follow and surface in the status slot; `network` errors count consecutively (reset on any result) and stop with a "needs a connection — switch to Timer" message when offline or after 3 in a row, because most engines recognize server-side (iOS/Chrome) and the restart loop would otherwise spin forever at an offline gig — `service-not-allowed` while offline gets the same message instead of the misleading mic-denied one. The setlist auto-start countdown fires whichever mode is active (via `startEngineRef`), wake lock is held while listening, and the active-line highlight uses negative-margin+padding so text never shifts. Rendered rows carry `data-block={parseChart block index}` — that attribute is the matcher→DOM contract for both highlight and follow-scroll. Touch/scroll does **not** pause voice follow (peeking ahead is fine; the next match re-anchors) — and as of the nudge-friendly timer change, touch doesn't pause timer autoscroll either (see below).

**Timer mode is nudge-friendly.** A manual touch/wheel while autoscrolling does NOT pause playback — on stage a stray brush of the screen must never silently stop the chart; pausing is the play button's job. While a finger is down, the rAF loop emits no travel (`touchActiveRef`) so it doesn't fight the drag, then resumes from wherever the nudge left the page. Speed is **seven discrete notches** (`SPEED_NOTCHES`, 8–38 px/sec — the usable bottom fifth of the old free 8–160 slider), persisted per-song as px/sec (`setlist-speed:<id>`, old free-slider values snap to the nearest notch); a song with no stored speed starts at the LOWEST notch — deliberately not "last used". The setlist pre-roll countdown is 15s and its pill is anchored at the top of the viewport: any scroll cancels the countdown, so while it's visible the page is at scroll top, where the pill covers the title header rather than lyrics. 🔴 **The pill is portaled to `<body>`**: `<main>` is its own stacking context (`relative z-10`) under the sticky masthead (`z-40`), so a fixed pill inside the page rendered BEHIND the masthead and the countdown ran invisibly (found 2026-10-25; no z-index inside the page can fix it).

**Gig ergonomics (2026-10-25).** In setlist mode the viewer knows the previous song, the next song and its position (`getChartSetlistContexts` returns `prev`/`next`/`position`/`total`), shown as "◂ Prev" / "Next ▸" and "Song N of M" in the header, `p`/`n` on a keyboard, and a deliberately modest "Up next · Title ▸" line (or "End of <setlist>") in the page flow after the chart — never an overlay, so it can't cover the last lines. **Swipe left/right changes song**: the stroke must lock sideways (`SWIPE_LOCK_PX`, `|dx| ≥ SWIPE_FLATNESS × |dy|`) and travel `SWIPE_COMMIT_PX`; the chart follows the finger with the target title peeking from that edge, and anything short or steep snaps back to the page. Its window listeners are keyed on the prev/next HREF strings, not the objects — those are rebuilt every render and the peek's setState re-renders mid-gesture, which re-subscribed and dropped the stroke. The swipe layer wraps only header + chart + end line: a transform on an ancestor would break the fixed control bar. **Dragging back to the top while autoscrolling pauses it** and, in a setlist, re-arms the same countdown as a fresh landing ("start this one over"). Only the user's own scroll counts — a touchmove/wheel within `USER_SCROLL_GRACE_MS` (a fling coasts after the finger lifts); autoscroll never moves up and Play-at-the-bottom's jump to the top clears the marker. **The wake lock is held for as long as a chart page is open and visible**, not just while scrolling — paused, counting down and sitting at the bottom between songs are exactly when a phone on a stand would lock. `requestWake` is idempotent (one sentinel; a second request used to orphan the first past unmount).

**API** (`app/api/charts/*` for the library — unchanged; `app/api/setlists/*` for setlists): `GET/POST /api/setlists`, `GET/PUT/DELETE /api/setlists/[id]` (PUT takes `name?` and/or `offline?`), `POST /api/setlists/[id]/charts` (`{ chartId }`, appends), `DELETE /api/setlists/[id]/charts/[chartId]`, `POST /api/setlists/[id]/reorder` (`{ ids }`). `POST /api/setlists/[id]/duplicate` (`{ name? }`, default `<name> (copy)`) makes a new setlist with the same charts in the same order (`duplicateSetlist`, one transaction; members are references, so the copy shares the library charts) and the detail page's **Duplicate** button opens it. The copy starts with `offline` OFF — warming is a per-setlist opt-in, and a scratch copy shouldn't silently start caching. Not to be confused with the detail page's **Copy** button, which puts the song list on the clipboard as a numbered list (plain "1. …" lines plus an HTML `<ol>`, so Slack keeps the numbering).

**Offline support — opt-in per setlist, reachable from the homepage.** The guarantee is the whole path: cold-start the PWA at `/` with no signal → Charts → Setlists → an offline setlist → its charts. Pieces:
- **Dedicated SW caches** (`app/sw.ts`): a `NetworkFirst` rule for `/charts` and `/charts/*` writes to the `charts-pages` cache, and a sibling rule for `/` (the PWA start_url) writes to `app-shell` — both ordered **before** `...defaultCache` so they win those routes (defaultCache's own page cache expires after 24h/32 entries, too fragile for the gig flow; the offline homepage serves a stale feed but its masthead/Contents navigation is what matters). Online (or within the 4s timeout) the network wins, so edits show immediately; offline they serve the last-cached render. The chart text is baked into the SSR'd HTML and all viewer interactivity is client-side, so a cached page is fully functional offline with zero network. The charts rule still caches any chart page fetched online (so a chart you open is cached on demand — full document loads via the rule itself, in-app navs via the viewer's self-warm below). **Both rules exclude RSC requests** (`RSC: 1` header) so these caches only ever hold HTML documents — flight payloads used to get cached under `?_rsc=` URLs and could be served as the "HTML" of an offline document load (blank page). Offline client-side navs instead miss/fail the flight fetch and Next falls back to a full browser navigation, which lands on the cached HTML. **Cache keys are normalized to the query-less URL** (`cacheKeyWillBeUsed` strips the search on both reads and writes): Cache API matching is insertion-ordered, so without this a query-full document load (`/charts/<id>?setlist=<id>`, `/?category=music`) stranded a second entry that permanently shadowed later re-warms — and the offline homepage cold start at bare `/` could miss entirely because the only cached entry was query-full. An activate-time sweep purges any legacy query-full entries (including the old `?_rsc=` flight payloads) from both caches.
- **App-shell warming from any page.** `OfflineWarm` (`components/OfflineWarm.tsx`, mounted in `app/layout.tsx`, renders nothing) runs on app open, `online` events, and PWA resume (`visibilitychange`): it pulls `GET /api/setlists/offline` (`getOfflineSetlists()`) and warms `/charts`, `/charts/setlists`, and every offline-flagged setlist's detail + member chart pages, keyed on `id@updatedAt` like the per-page warmers. This is what makes the homepage → charts path survive when the user hasn't visited the Charts section in weeks — the per-page warmers below never ran in that case. It bails when the page isn't SW-controlled yet (first install; ServiceWorkerRegister's controllerchange reload re-mounts it). It also requests `navigator.storage.persist()` (best effort — stops iOS reclaiming the caches from a PWA that sat unopened for weeks) and listens for `controllerchange`: when a deploy's SW takes over mid-session it resets the warm key and re-fetches every page, so cached HTML always references the NEW build's precached chunks (an epoch counter keeps an in-flight warm from recording a pre-update run as complete).
- **Per-setlist cache warming.** The library no longer warms every chart (that was the old single-setlist behavior). Only setlists with `offline = 1` warm their member chart pages: `SetlistDetailClient` warms a setlist's charts when its toggle is on, and `ChartsClient` warms all offline-flagged setlists' pages on load (`getOfflineSetlists()` feeds it the chart ids). Each warms by `fetch()`ing the page (covers cold relaunch / shared link) and `router.prefetch()`ing the RSC payload (covers in-app `<Link>` nav); page fetches land in `charts-pages` (whose `NetworkFirst` rule uses `matchOptions: { ignoreSearch: true }` so a chart opened from a setlist via `/charts/<id>?setlist=<id>` hits the same cached entry as the query-less warmed page). Warming is keyed on each member chart's `id@updatedAt` (not just the member set) so editing a chart re-warms its page instead of serving a stale render offline, and is guarded by a ref so it runs at most once per unchanged set per session. Status line: "Saving for offline…" → "✓ Saved for offline", or "● Offline · charts available" when disconnected. Writes (add/edit/delete/reorder/rename/toggle) still require the network — offline is read/play only.
- **Self-warming on visit and mutation.** In-app `<Link>` navigations never issue a document request (only an RSC flight fetch, which the charts rules ignore), so the NetworkFirst rule alone can't cache a page you browsed to in-app. Each charts surface therefore keeps its own cached render fresh with a small `fetch()` of its query-less document URL: `ChartViewerClient` on mount and after an in-page edit (keyed `chart.id`/`updatedAt` — covers charts outside any offline setlist), `SetlistDetailClient` when NOT offline-flagged (the flagged warm covers itself), and `ChartsClient`/`SetlistsClient` whenever their list state changes (so a chart or setlist added/deleted this session doesn't ghost in the offline copy until the next app open).
- **Offline fallback page** (`public/offline.html` + the `fallbacks` option in `app/sw.ts`): a document navigation that misses network AND every cache (a chart never warmed, opened with no signal) gets a branded static page with links to `/charts`, `/charts/setlists`, and `/` (all always warmed) plus a retry button, instead of the browser's network-error page. It's a static file in `public/` on purpose: the public/ scan precaches it with a content-hash revision, and it's fully self-contained (inline styles, no build chunks) so it renders even when a newer deploy purged the old build's assets. It auto-reloads on the `online` event — the fallback is served UNDER the original URL, so the reload retries the navigation the user actually wanted. The middleware matcher excludes it (like sw.js/manifest) so the SW's install-time precache can't cache a login redirect as the fallback.
- **No reload out from under a live chart.** `reloadOnOnline: false` in `next.config.mjs` — @serwist/next's default reloads the window on every `online` event, which on a flapping gig network would yank a mid-song chart (scroll position, autoscroll, wake lock all die). Same idea in `ServiceWorkerRegister`: the controllerchange reload only fires on FIRST install (needed so warm fetches populate the caches) or off the `/charts*` routes — a deploy landing mid-song updates caches via OfflineWarm's re-warm instead, and the page picks up the new build on its next natural navigation.

## Deployment

**Hosted on Railway** at `hub.keithadair.com`. Auto-deploys on push to `main`.

- Railway builds with Nixpacks (auto-detects Next.js). No Dockerfile needed.
- Railway sets `PORT` dynamically — Next.js respects it automatically.
- Persistent volume mounted at `/app/data` holds the SQLite database (all persistent state — items, push subscription, release-notify date — lives in the DB's `kv` table).
- The background poller starts on process boot via `instrumentation.ts` (Next.js instrumentation hook with `experimental.instrumentationHook: true` in `next.config.mjs`).
- Git version metadata: `next.config.mjs` tries `git rev-parse` first, falls back to Railway's `RAILWAY_GIT_COMMIT_SHA` env var.
- DNS: CNAME record `hub` → Railway's provided CNAME target, managed in DigitalOcean DNS. Domain registered at Squarespace.

### Auth
`middleware.ts` also carries one non-auth rule, first in the handler: the hidden Tracking section's 404 (see "Tracker data").

Password-protected via Next.js middleware (`middleware.ts`). A `hub-auth` httpOnly cookie gates all routes except `/login`, `/api/auth/*`, static assets, the manifest, the service worker, and `offline.html` (the SW precaches the offline fallback at install time — gating it would cache the login redirect as the fallback). The cookie value is **not** the password itself — `lib/auth.ts` derives a stable HMAC-SHA256 token from `FEED_PASSWORD` (via Web Crypto so it works in both Edge middleware and Node API routes) and compares tokens, so the plaintext password never leaves env. The one other credential the middleware accepts is the **Books app token**: `Authorization: Bearer <BOOKS_APP_TOKEN>`, on `/api/books/*` only, checked after the cookie (see "Books app API"). If `FEED_PASSWORD` is unset the middleware waves everything through (local dev). API routes that fail auth return 401; everything else 302-redirects to `/login`. Log out via the gear menu.

The login/logout `POST` handlers (`app/api/auth/{login,logout}/route.ts`) must return **303** redirects, not the default 307. iOS Safari preserves the POST method on 307 and tries to POST to `/`, which fails with "Safari can't open the page because the address is invalid" until manual refresh. Redirects also go through `publicUrl()` in `lib/auth.ts` so Railway's forwarded `host`/`proto` headers win over the localhost `request.url` on the internal network.

### Local dev
`npm run dev` on port 3000. Copy `.env.example` to `.env` and fill in the same vars Railway has set. If `FEED_PASSWORD` is unset, auth is bypassed (so local dev works without logging in).

### Files never committed
`.env`, `data/the-feed.db`

## Environment variables
- `FEED_PASSWORD` — password for the login gate (unset = auth bypassed, for local dev)
- `JOBS_INGEST_SECRET` — shared secret the Mac Mini job collector signs its requests with (see "Jobs";
  the Mini's copy is `~/.config/keith-hub-jobs/env`). Generate with `openssl rand -hex 32`.
  **Unset = `/api/jobs/ingest` and `/api/jobs/collector/config` refuse every request** (fail CLOSED).
- `MONEY_IMPORT_TOKEN` — bearer token the Mac Mini uses to `POST /api/money/import` (gzipped, sanitized `dashboard.json` with raw Monarch account IDs replaced by SHA-256 `id_hash`). Generate with `openssl rand -hex 32`. **Unset = the route refuses every request** (fail CLOSED, same convention as `HOOPS_IMPORT_TOKEN`). Never behind `op` on the Mini side.
- `HOOPS_IMPORT_TOKEN` — bearer token the Mac Mini uses to `POST /api/hoops/import` (kad-air/keith-hub#73). Generate with `openssl rand -hex 32`. **Unset = the route refuses every request** — the opposite of `FEED_PASSWORD`'s unset behavior, deliberately (see "Hoops" above). Never behind `op` on the Mini side.
- `BOOKS_API_KEY` — device credential for `/opds/{key}/…` and `/kosync/{key}/…` (Books section).
  Generate with `openssl rand -hex 32`. **Unset = both endpoint families refuse every request**
  (fail CLOSED, same convention as `HOOPS_IMPORT_TOKEN`, opposite of `FEED_PASSWORD`).
- `BOOKS_APP_TOKEN` — bearer token for the Books app API (a private Sheafs build;
  `docs/books-app-api.md`). Opens `/api/books/*` as if logged in and nothing else. Generate with
  `openssl rand -hex 32`. **Unset = every bearer request is refused** (fail CLOSED, like
  `HOOPS_IMPORT_TOKEN`); the cookie is unaffected either way.
- `CHRISTMAS_PASSCODE` — shared passcode for the Christmas list (`/christmas`); opens that page and
  `/api/christmas/*` only. **Unset = only a hub login opens it** (fail CLOSED). Changing it signs
  every device out. `CHRISTMAS_HELPER_DAILY_CAP` (optional, default 150) caps helper calls per day.
- `CHARTS_AI_DAILY_CAP` (optional, default 80) — chord-chart AI readings per UTC day (see Charts).
- `ANTHROPIC_API_KEY` — Anthropic API key for "Ask about what you've read" on a book's page (see
  the Books section), for the Christmas list helper, for the Jobs scoring pass, and for Scale Hero's
  coach (`/api/scale-hero/coach`, note log only, never audio; `docs/scale-hero.md`). **Unset = the
  first two and the coach are refused with a reason and Jobs roles stay "Not scored yet"**; nothing
  else is affected. `SCALE_HERO_COACH_DAILY_CAP` (optional, default 30) caps coach calls per day.
- `ADOBE_ADEPT_KEY` — Adobe account RSA private key (PKCS#8 DER, base64) used to strip ADEPT DRM
  from an uploaded epub (see the Books "DRM" section). **Unset = DRM'ed uploads are refused with a
  reason, never ingested broken** (fail CLOSED); a DRM-free library needs nothing here. Optional
  today, and slated to become mostly vestigial once `.acsm` fulfilment lands (anonymous activation
  stored in the `kv` table).
- `ADOBE_ADEPT_ACTIVATION` — base64 JSON of an anonymous Adobe ADEPT activation; lets the hub
  fulfil an uploaded `.acsm` (see the Books "ACSM fulfilment" section). **Unset = `.acsm` uploads
  are refused with a reason**; `.epub` uploads are unaffected. 🔴 Carries the licence key that
  decrypts books fulfilled by this activation and therefore **wins over `ADOBE_ADEPT_KEY`**.
- `BLUESKY_IDENTIFIER` — Bluesky handle (e.g. `keithadair.com`)
- `BLUESKY_APP_PASSWORD` — Bluesky app password (not account password)
- `CRAFT_API_KEY` — Craft Connect API key for tracker collections
- `VAPID_PUBLIC_KEY` — Web Push VAPID public key (also exposed client-side as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`)
- `VAPID_PRIVATE_KEY` — Web Push VAPID private key
- `VAPID_SUBJECT` — `mailto:` URI for VAPID identification

## Money section (`/money/*`)

Native Next.js port of the `~/Code/money` household debt-paydown dashboard (6 primary tabs: Overview, Calendar, Days, Plan, Scenarios, College — plus compact Status tab; legacy routes `/money/stock`, `/money/cushion`, `/money/ahead`, `/money/how` redirect cleanly).

- **Information design:** Overview is strictly the near-term check-in (balances, health light, next vest split, current month spending, next up). The 2026–2034 `Debt & Cash` chart, payoff order, card strategy (with collapsible comparison table), and Timeline (`#timeline`) live on `/money/plan`. What-if tools (`NTRA price | Cushion runway`) live under `/money/scenarios`. Monarch live connection, data check, and concise model specs live on `/money/status`.

- **Storage & auth:** Single row (`id = 1`) in SQLite table `money_model`. `POST /api/money/import` is exempted from cookie auth in `middleware.ts` and protected by fail-closed timing-safe `MONEY_IMPORT_TOKEN`. All other `/api/money/*` routes sit behind `FEED_PASSWORD` (`hub-auth`).
- **Privacy boundary:** Only derived nicknames and dollar figures are stored on Railway; raw transactions, statements, account numbers, and raw Monarch account IDs stay on the Mac. `scripts/push_hub.py` hashes Monarch IDs to SHA-256 `id_hash` before upload, and `lib/money/validate.ts` rejects payloads containing account-number patterns or raw ID keys.
- **Live Monarch balances:** Server-side OAuth 2.0 DCR + PKCE (`S256`) + `mcp:read` only against `https://api.monarch.com/mcp`, stored in the `kv` table. `lib/money/monarchPure.ts` enforces a 2-tool allowlist (`GetAccounts`, `GetConnectionHealth`). `lib/money/liveMerge.ts` hashes live account IDs on the fly to join by `id_hash` and caches responses for 5 minutes.
- **Smart Web Push alerts (`lib/money/alerts.ts`, `lib/money/tick.ts`, `/api/money/alerts*`):** Exception-only push notifications triggered from `lib/fetcher.ts` and `POST /api/money/import` (single in-flight guard, `America/Denver` quiet hours default before 8 AM). Covers 5 rules: Fidelity dip, vest Day 3 & 4, promo expiry (90/30/7d), stale Monarch sync, and data check / refresh health (+ recovery). Multi-alert batches collapse into one digest push. Configurable on `/money/status`.
- **Forecast vs. Actuals:** `money/accuracy.py` (in `~/Code/money`) scores immutable ledger snapshots against completed month-end actuals at `+1`, `+3`, and `+6` month horizons and ships as `accuracy` in `dashboard.json`. Validated in `lib/money/validate.ts` and displayed on `/money/status`.
- **Kids' College & Kim's MSW (`/money/college`):** Combines Kim's MSW (2026–2028 loans + post-grad income ramp) and 4 kids' college (generic labels `Kid 1`–`Kid 4`, 2030–2044) with a shared 2026–2044 overlap timeline, stacked annual Fidelity outflow & my529 balance chart, and interactive cost-tier switcher (`Utah in-state | WUE | Private`). `/money/plan` shows a dashed `"without college"` cash reference line (2029–2034) and links directly to `/money/college`.
- **RSU Vest Schedule (`/money/plan#vests`):** Displays every future vest through the horizon (awarded vs. projected filterable), grouped with per-grant summary and labeled by use (`Debt paydown`, `Fidelity cushion`, or `Cash & college`).
- **NTRA quote:** `GET /api/money/quote` (`lib/money/quote.ts`) fetches Yahoo Finance (fallback Stooq) with a 60s cache for the Stock page Reset button.
- **Purity & gates:** `lib/money/view.ts` imports only `./types.ts` (client-safe). `npm run check:money` (in `prebuild`) checks schema, leak guards, live merge, pure Monarch allowlist, and synthetic `money-fixture/dashboard.json`.

## Git auth
The repo pushes via HTTPS with a PAT stored in `~/.git-credentials`. Check the `<old>..<new>  main -> main` line to confirm the push actually happened — macOS Keychain helpers may print a benign `failed to store: -25308` warning that is NOT a push failure.
