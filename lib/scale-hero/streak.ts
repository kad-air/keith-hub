// Practice streak from play times, in the viewer's time zone. Pure.

/** YYYY-MM-DD of an instant in a zone. */
export function localDay(iso: string | Date, tz: string): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function prevDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - 1));
  return t.toISOString().slice(0, 10);
}

export type Streak = { current: number; longest: number; days: string[]; playedToday: boolean };

/**
 * `current` counts back from today, or from yesterday if nothing has been
 * played yet today (the streak isn't broken until the day is over).
 */
export function streakFrom(times: string[], tz: string, now: Date = new Date()): Streak {
  const set = new Set(times.map((t) => localDay(t, tz)));
  const days = [...set].sort();
  const today = localDay(now, tz);
  const playedToday = set.has(today);
  let cur = 0;
  let d = playedToday ? today : prevDay(today);
  while (set.has(d)) {
    cur++;
    d = prevDay(d);
  }
  let longest = 0;
  let run = 0;
  let last: string | null = null;
  for (const day of days) {
    run = last !== null && prevDay(day) === last ? run + 1 : 1;
    longest = Math.max(longest, run);
    last = day;
  }
  return { current: cur, longest, days, playedToday };
}
