// Shapes for the REAL scores section (/hoops/scores, /hoops/scores/standings).
//
// 🔴 Deliberately separate from everything else in lib/hoops/: these come
// from a live upstream (ESPN's public JSON), not from the hoops-sim bundle,
// the read-model tables or the engine. Nothing in this directory imports
// from them, and nothing there imports from here — the only shared piece is
// nba-franchises.ts, for display names and the tri codes.

export type GameState = "pre" | "in" | "post";
export type SeasonKind = "preseason" | "regular" | "postseason" | "other";

export interface TeamLine {
  /** Canonical tri (GSW, NOP, UTA…) — ESPN's own short codes (GS, NO,
   *  UTAH) are mapped onto nba-franchises.ts; an unknown club (a preseason
   *  international opponent) keeps ESPN's abbreviation. */
  tri: string;
  espnId: string;
  name: string;
  /** "Nuggets" — the short label a dense line wants. */
  nickname: string;
  /** null before tip. */
  score: number | null;
  /** Points per period: 4 quarters, then one entry per overtime. */
  linescore: number[];
  /** Overall W-L as of this game ("22-8"), when the source carries it. */
  record: string | null;
  winner: boolean;
}

export interface Broadcasts {
  national: string[];
  home: string[];
  away: string[];
}

export interface Game {
  id: string;
  /** Tip time, ISO 8601 UTC, as the source gives it. */
  startUtc: string;
  state: GameState;
  /** The source's own short status: "Final/OT", "9:08 - 4th", "End of 3rd",
   *  "Postponed". Rendered as-is for anything that isn't pre/post. */
  statusDetail: string;
  period: number;
  clock: string | null;
  postponed: boolean;
  away: TeamLine;
  home: TeamLine;
  tv: Broadcasts;
  seasonKind: SeasonKind;
  /** A competition note: "NBA Finals - Game 4", "NBA Canada Games 2026". */
  note: string | null;
  /** Postseason series state ("NY leads series 3-1"); null in the regular
   *  season, where ESPN's field is the season series and would mislead. */
  series: string | null;
}

export interface Scoreboard {
  /** YYYY-MM-DD — the US date the games are listed under. */
  date: string;
  games: Game[];
}

export interface PlayerBoxLine {
  id: string;
  name: string;
  starter: boolean;
  /** Did not play: no stat line at all. `dnpReason` says why when given. */
  dnp: boolean;
  dnpReason: string | null;
  ejected: boolean;
  min: number;
  pts: number;
  reb: number;
  oreb: number;
  dreb: number;
  ast: number;
  stl: number;
  blk: number;
  to: number;
  pf: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
  plusMinus: number | null;
}

export interface TeamTotals {
  pts: number;
  reb: number;
  oreb: number;
  dreb: number;
  ast: number;
  stl: number;
  blk: number;
  to: number;
  pf: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
}

export interface TeamBoxScore {
  tri: string;
  name: string;
  homeAway: "home" | "away";
  /** Starters first (in the source's order), then the bench, then DNPs. */
  players: PlayerBoxLine[];
  totals: TeamTotals;
}

export interface GameBox {
  game: Game;
  /** [away, home]. Empty before tip. */
  teams: TeamBoxScore[];
  /** The play-by-play, in the source's order (spoiler mode reads it; see
   *  `Play`). Absent on rows cached before it was parsed, and stripped from
   *  anything sent to the client. */
  plays?: Play[];
}

export interface StandingRow {
  tri: string;
  name: string;
  seed: number | null;
  wins: number;
  losses: number;
  /** ".667" — the source's own string, so a 0-0 team reads ".000". */
  pct: string;
  /** "-" for the leader, else "1.5". */
  gb: string;
  l10: string;
  streak: string;
  home: string;
  road: string;
}

export interface Standings {
  season: string | null;
  conferences: { name: string; rows: StandingRow[] }[];
}

/** One standout line, as the notable detector emits it. */
export interface NotableLine {
  gameId: string;
  date: string;
  /** "/hoops/scores/2026-10-21/atl-orl" — the box score it came from. */
  href: string;
  tri: string;
  opp: string;
  home: boolean;
  playerId: string;
  name: string;
  line: PlayerBoxLine;
  /** Why it is here, most impressive first: ["Triple-double", "40+ points"]. */
  reasons: string[];
  /** Sort key — bigger is more notable. */
  score: number;
}

// ── Live overlay (the fast path) ────────────────────────────────────────────
//
// 🔴 ESPN's per-game CORE resources (sports.core.api.espn.com …/competitions/
// <id>/status, …/competitors/<teamId>/score, …/situation → lastPlay) lead its
// scoreboard by 3–15s and its summary header by 15–20s — measured side by
// side on live games, 2026-10-25 (see lib/hoops/scores/live.ts). They carry
// only the clock, the period, the state, the two totals and the last play,
// so they are an OVERLAY on a scoreboard Game, never a replacement for it.

export interface LivePlay {
  text: string;
  clock: string | null;
  period: number;
  scoring: boolean;
  /** ESPN team id of the team the play is credited to; null for neutral
   *  plays (end of period, timeouts the source doesn't attribute). */
  teamId: string | null;
}

/** What the core resources say about one game, as cached server-side. */
export interface CoreLive {
  id: string;
  state: GameState;
  statusDetail: string;
  period: number;
  clock: string | null;
  postponed: boolean;
  /** null when the score resource was unreadable — the scoreboard's stands. */
  awayScore: number | null;
  homeScore: number | null;
  lastPlay: LivePlay | null;
  /** Epoch ms the core resources were read. */
  fetchedAt: number;
}

/** One game as the live endpoint ships it: the scoreboard Game with the core
 *  overlay applied (`applyLive`), plus the last play. */
export interface LiveGame {
  game: Game;
  lastPlay: LivePlay | null;
  /** Spoiler mode: the game is veiled (today's page, not revealed, not
   *  synced) — `game` carries no scores, quarters, records or winner. */
  veiled?: boolean;
  /** Spoiler mode: the game as of now − the viewer's offset, off the
   *  play-by-play. null when the offset reaches before the first play. */
  moment?: MomentSnapshot | null;
}

/** `GET /api/hoops/scores/live?date=&game=` */
export interface LiveResponse {
  date: string;
  games: LiveGame[];
  /** Only when a single game was asked for and it has tipped — and, under
   *  spoiler mode, isn't veiled. */
  box: GameBox | null;
  /** The box is a SYNCED game's, rebuilt from the plays up to its moment
   *  (lib/hoops/scores/boxAt.ts): counting stats only, no minutes or +/-. */
  held?: boolean;
  fetchedAt: number;
  /** Only when `?at=P:SS` was asked. */
  resolution?: SyncResolution | null;
  /** Only when `?plays=1` was asked with one game (the play-by-play tab): the
   *  plays in game order — all of them for an open game, only those up to the
   *  moment for a synced one, null for a veiled one or before tip. */
  plays?: WirePlay[] | null;
}

/** The part of a Fetched<T> a page footer needs — never the data. */
export interface SourceMeta {
  fetchedAt: number | null;
  stale: boolean;
  error: string | null;
}

// ── Spoiler mode (today's page) ────────────────────────────────────────────
//
// One play of ESPN's play-by-play, as the summary ships it. 🔴 `wallclockMs`
// is what makes "I'm at 7:32 in the 3rd" resolvable: every play carries the
// real time it happened, so a game moment maps to a real-time offset and the
// card can follow the play-by-play from there — no recorded history needed.
export interface Play {
  id: string;
  sequence: number;
  period: number;
  /** "7:32", "24.7" — the source's text. */
  clock: string | null;
  /** Seconds left in the period, parsed from `clock`; null when unparseable. */
  clockSec: number | null;
  wallclockMs: number;
  awayScore: number;
  homeScore: number;
  text: string;
  scoring: boolean;
  /** What the attempt was worth (3 for a three, 1 for a free throw); null on
   *  a play that isn't a shot. The held box score reads threes off it — the
   *  text says "three point" on most threes, not all ("25-foot jump bank
   *  shot"). Absent on rows cached before it was parsed. */
  pointsAttempted?: number | null;
  teamId: string | null;
}

/** One row of the game page's play-by-play tab, as it goes over the wire. */
export interface WirePlay {
  id: string;
  period: number;
  clock: string | null;
  text: string;
  awayScore: number;
  homeScore: number;
  scoring: boolean;
  teamId: string | null;
}

/** The game as of one real-time instant, read off the play-by-play. */
export interface MomentSnapshot {
  period: number;
  clock: string | null;
  awayScore: number;
  homeScore: number;
  /** Points per period up to and including `period`, derived from the
   *  cumulative score at each period's last play — never inferred. */
  awayLinescore: number[];
  homeLinescore: number[];
  lastPlay: LivePlay | null;
  /** The moment is the end of the game. */
  final: boolean;
  /** Effective real time of the play this snapshot stands on. */
  atMs: number;
}

/** What `?at=P:SS` resolved to. */
export type SyncResolution =
  | { ok: true; offsetMs: number; period: number; clock: string | null }
  | { ok: false; reason: "ahead" | "no-plays" };

/** The per-device choice for one protected game (localStorage). */
export type SpoilerEntry = { mode: "revealed" } | { mode: "synced"; offsetMs: number };

// ── Teams, players, schedules (/hoops/scores/teams, /hoops/scores/players) ──
//
// Off the same upstream as the scores pages (ESPN's site API: a team's
// roster and schedule, an athlete and their game log). Results in these are
// guarded exactly like the scores pages' — see lib/hoops/scores/guard.ts.

export interface RosterInjury {
  /** "Out", "Day-To-Day" — the source's own word. */
  status: string;
  /** When the source last stamped it, ISO UTC; null when not given. */
  dateUtc: string | null;
}

export interface RosterPlayer {
  id: string;
  name: string;
  jersey: string | null;
  /** "G", "F", "C" — the source's abbreviation. */
  pos: string | null;
  height: string | null;
  weight: string | null;
  age: number | null;
  /** Seasons in the league before this one (0 = rookie). */
  experience: number | null;
  college: string | null;
  injury: RosterInjury | null;
}

export interface Roster {
  tri: string;
  espnId: string;
  /** "2026-27". */
  season: string | null;
  players: RosterPlayer[];
  coach: string | null;
}

/** A team's games for one season type, each a scoreboard-shaped Game (so the
 *  game page's URL, the veil and the status line all apply unchanged). */
export interface TeamSchedule {
  tri: string;
  espnId: string;
  season: string | null;
  games: Game[];
}

export interface PlayerBio {
  id: string;
  name: string;
  /** "15". */
  jersey: string | null;
  /** "C". */
  pos: string | null;
  /** "Center". */
  posName: string | null;
  team: { tri: string; espnId: string; name: string } | null;
  height: string | null;
  weight: string | null;
  age: number | null;
  /** "12th Season". */
  experience: string | null;
  /** "2014: Rd 2, Pk 41 (DEN)". */
  draft: string | null;
  birthPlace: string | null;
  active: boolean;
}

export interface PlayerGameLine {
  gameId: string;
  startUtc: string;
  /** The Mountain date the game is listed under (the scores URL's date). */
  date: string;
  seasonKind: SeasonKind;
  /** The player's team for this game (they may have been traded since). */
  tri: string;
  home: boolean;
  opp: string;
  /** "W" / "L" from the player's side; null when the source has none. */
  result: "W" | "L" | null;
  teamScore: number | null;
  oppScore: number | null;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  to: number;
  pf: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
}

export interface PlayerLog {
  /** Newest first, every season type the source returns for the season. */
  games: PlayerGameLine[];
}
