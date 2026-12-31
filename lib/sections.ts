import { TRACKER_CONFIGS, TRACKERS_ENABLED } from "@/lib/tracker-config";

export type SectionGroup = "Reading" | "Tracking" | "Library" | "Hoops" | "Finance" | "Guitar" | "Home" | "Work" | "System";

/** The order groups appear in, in both Contents and the desktop SideNav. */
export const GROUP_ORDER: SectionGroup[] = [
  "Reading",
  "Tracking",
  "Library",
  "Hoops",
  "Finance",
  "Guitar",
  "Home",
  "Work",
  "System",
];

export type Section = {
  key: string;
  num: string;
  name: string;
  flavor?: string;
  href: string;
  group: SectionGroup;
  desc?: string;
  /**
   * The letter after `g` that jumps here from anywhere in the hub (`g h` →
   * Feed). One letter per section, unique — `lib/shortcuts.ts` asserts that
   * at module load so two sections can never claim the same chord.
   */
  hotkey: string;
  match: (pathname: string) => boolean;
};

const FEED_SECTION: Section = {
  key: "feed",
  num: "01",
  name: "Feed",
  flavor: "— today",
  href: "/",
  group: "Reading",
  desc: "Today's unread",
  hotkey: "h",
  match: (p) => p === "/",
};

const SAVED_SECTION: Section = {
  key: "saved",
  num: "",
  name: "Saved",
  href: "/saved",
  group: "Reading",
  desc: "Kept for later",
  hotkey: "s",
  match: (p) => p.startsWith("/saved"),
};

const READ_SECTION: Section = {
  key: "read",
  num: "",
  name: "Read",
  href: "/read",
  group: "Reading",
  desc: "Open history",
  hotkey: "r",
  match: (p) => p.startsWith("/read"),
};

const BOOKS_SECTION: Section = {
  key: "books",
  num: "",
  name: "Books",
  href: "/books",
  group: "Library",
  desc: "EPUB library · OPDS · reading sync",
  hotkey: "b",
  match: (p) => p.startsWith("/books"),
};

// 🔴 Must come BEFORE BOOKS_SECTION in the SECTIONS array: getCurrentSection
// returns the FIRST match, and BOOKS_SECTION matches every /books* path — so
// listed after it, the masthead would read "Books" on the map.
const DISCWORLD_SECTION: Section = {
  key: "discworld",
  num: "",
  name: "Discworld",
  href: "/books/discworld",
  group: "Library",
  desc: "Reading order map · synced progress",
  hotkey: "d",
  match: (p) => p.startsWith("/books/discworld"),
};

const COMICS_SECTION: Section = {
  key: "comics",
  num: "",
  name: "Comics",
  href: "/comics",
  group: "Library",
  desc: "Marvel Unlimited",
  hotkey: "m",
  match: (p) => p.startsWith("/comics"),
};

// Hoops is its own group in Contents (2026-10-29, owner), split into two
// areas that never share data: Scores — the real NBA, off ESPN
// (lib/hoops/scores/) — and Sim — the hoops-sim studio (the bundle, the
// engine). Each area is a section of its own, so the masthead switcher reads
// "Scores" or "Sim" and `[` / `]` step between them. /hoops itself redirects
// to Scores (app/hoops/page.tsx); the sim pages' and standings' old URLs
// redirect into their area (next.config.mjs).
const HOOPS_SCORES_SECTION: Section = {
  key: "hoops-scores",
  num: "",
  name: "Scores",
  href: "/hoops/scores",
  group: "Hoops",
  desc: "Games · box scores · standings · teams · players",
  hotkey: "n",
  match: (p) => p === "/hoops" || p.startsWith("/hoops/scores"),
};

const HOOPS_SIM_SECTION: Section = {
  key: "hoops-sim",
  num: "",
  name: "Sim",
  href: "/hoops/sim",
  group: "Hoops",
  desc: "Projections · matchup · sim teams · sim players",
  hotkey: "i",
  match: (p) => p.startsWith("/hoops/sim"),
};

// Scale Hero (docs/scale-hero.md): the mic-scored scale game. It lives under
// /practice/scale-hero, so — like Discworld under Books — it must come BEFORE
// PRACTICE_SECTION in SECTIONS: getCurrentSection returns the first match.
const SCALE_HERO_SECTION: Section = {
  key: "scale-hero",
  num: "",
  name: "Scale Hero",
  href: "/practice/scale-hero",
  group: "Guitar",
  desc: "Mic-scored scales · speed ladder · solo rating",
  hotkey: "e",
  match: (p) => p === "/practice/scale-hero" || p.startsWith("/practice/scale-hero/"),
};

// Triad trainer (docs/reference/triad-trainer.html, ported): three-note
// voicings of a progression on D-G-B or G-B-E. Under /practice/triads, so it
// too must come BEFORE PRACTICE_SECTION in SECTIONS.
const TRIADS_SECTION: Section = {
  key: "triads",
  num: "",
  name: "Triads",
  href: "/practice/triads",
  group: "Guitar",
  desc: "Progressions as triads · voice-leading · playback",
  hotkey: "a",
  match: (p) => p === "/practice/triads" || p.startsWith("/practice/triads/"),
};

// Ska chords (lib/music/ska.ts): the offbeat chop on the top strings, each
// shape shown inside the barre or open chord it is the top of. Under
// /practice/ska, so it too must come BEFORE PRACTICE_SECTION in SECTIONS.
const SKA_SECTION: Section = {
  key: "ska",
  num: "",
  name: "Ska chords",
  href: "/practice/ska",
  group: "Guitar",
  desc: "Offbeat chops · barre shapes · drum-and-bass backing",
  hotkey: "k",
  match: (p) => p === "/practice/ska" || p.startsWith("/practice/ska/"),
};

// Fretboard notes: the note memorizer. Under /practice/notes, so it too must
// come BEFORE PRACTICE_SECTION in SECTIONS.
const NOTES_SECTION: Section = {
  key: "notes",
  num: "",
  name: "Fretboard notes",
  href: "/practice/notes",
  group: "Guitar",
  desc: "Find and name every note · tap or play it",
  hotkey: "f",
  match: (p) => p === "/practice/notes" || p.startsWith("/practice/notes/"),
};

const MONEY_SECTION: Section = {
  key: "money",
  num: "",
  name: "Money",
  href: "/money",
  group: "Finance",
  desc: "Debt forecast · calendar · pay order · NTRA",
  hotkey: "y",
  match: (p) => p.startsWith("/money"),
};

const PRACTICE_SECTION: Section = {
  key: "practice",
  num: "",
  name: "Practice",
  href: "/practice",
  group: "Guitar",
  desc: "Today · Fretboard · CAGED · Licks",
  hotkey: "p",
  match: (p) => p.startsWith("/practice"),
};

const TUNE_SECTION: Section = {
  key: "tune",
  num: "",
  name: "Tune",
  href: "/tune",
  group: "System",
  desc: "Sources · algorithm · config",
  hotkey: "t",
  match: (p) => p.startsWith("/tune"),
};

const CHARTS_SECTION: Section = {
  key: "charts",
  num: "",
  name: "Charts",
  href: "/charts",
  group: "Guitar",
  desc: "Chord charts · setlists · autoscroll",
  hotkey: "c",
  match: (p) => p.startsWith("/charts"),
};

// The shared Christmas gift list (lib/christmas/). The one section someone
// without the hub password can open: it has its own passcode (CHRISTMAS_PASSCODE,
// checked in middleware.ts), and a passcode-only visitor sees it without the
// masthead or rail (components/christmas/GuestChrome.tsx).
const CHRISTMAS_SECTION: Section = {
  key: "christmas",
  num: "",
  name: "Christmas",
  href: "/christmas",
  group: "Home",
  desc: "Shared gift list · budgets · helper",
  hotkey: "x",
  match: (p) => p === "/christmas" || p.startsWith("/christmas/"),
};

// Senior roles at the companies in config/jobs.yml (lib/jobs/). The Mac Mini
// collector pushes a run a day; this is where they are triaged.
const JOBS_SECTION: Section = {
  key: "jobs",
  num: "",
  name: "Jobs",
  href: "/jobs",
  group: "Work",
  desc: "New senior roles · fit · watchlist status",
  hotkey: "j",
  match: (p) => p === "/jobs" || p.startsWith("/jobs/"),
};

export const SECTIONS: Section[] = (() => {
  // Empty while the Tracking section is hidden, which drops the group from the
  // Masthead switcher and Contents (Contents filters out empty groups) and
  // renumbers everything below it.
  const trackerSections: Section[] = (
    TRACKERS_ENABLED ? TRACKER_CONFIGS : []
  ).map((t) => ({
    key: t.slug,
    num: "",
    name: t.label,
    href: `/trackers/${t.slug}`,
    group: "Tracking",
    desc: t.statusOptions.slice(0, 3).join(" · "),
    // Tracking is hidden; if it ever returns, give each tracker a real letter.
    hotkey: "",
    match: (p) =>
      p === `/trackers/${t.slug}` || p.startsWith(`/trackers/${t.slug}/`),
  }));

  const all = [
    FEED_SECTION,
    SAVED_SECTION,
    READ_SECTION,
    ...trackerSections,
    DISCWORLD_SECTION,
    BOOKS_SECTION,
    COMICS_SECTION,
    HOOPS_SCORES_SECTION,
    HOOPS_SIM_SECTION,
    MONEY_SECTION,
    SCALE_HERO_SECTION,
    TRIADS_SECTION,
    SKA_SECTION,
    NOTES_SECTION,
    PRACTICE_SECTION,
    CHARTS_SECTION,
    CHRISTMAS_SECTION,
    JOBS_SECTION,
    TUNE_SECTION,
  ];
  return all.map((s, i) => ({ ...s, num: String(i + 1).padStart(2, "0") }));
})();

export function getCurrentSection(pathname: string): Section {
  return SECTIONS.find((s) => s.match(pathname)) ?? FEED_SECTION;
}
