// The overdue wobble: when Keith hasn't posted on keithadair.com for a while, the Feed comes loose.
// From five days after the last blog post it starts, and from day seven it is as bad as it gets:
// some cards sit askew, and every letter of the titles and post text hangs on its own spring that
// scrolling sets bobbing (components/OverdueWobble.tsx, components/LooseText.tsx).
//
// 🔴 PURE — imports nothing, so the check script and the client bundle both take the real module.
// The blog (kad-air/keithadair-site) runs the same ramp for its own cobwebs; keep the two in step.

export const OVERDUE_START_DAYS = 5;
export const OVERDUE_FULL_DAYS = 7;
const DAY_MS = 86_400_000;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Fractional days since the post, never negative. */
export function daysSincePost(postIso: string, nowMs: number): number {
  const t = Date.parse(postIso);
  return Number.isFinite(t) ? Math.max(0, (nowMs - t) / DAY_MS) : NaN;
}

/** 0 = behave, 1 = at its worst. Linear from day 5 to day 7, in fractional days, so it creeps in
 *  over those two days rather than jumping at midnight. An unknown or unreadable date is 0. */
export function rampFromDays(days: number): number {
  if (!Number.isFinite(days)) return 0;
  return clamp01((days - OVERDUE_START_DAYS) / (OVERDUE_FULL_DAYS - OVERDUE_START_DAYS));
}

export function overdueIntensity(postIso: string | null | undefined, nowMs: number): number {
  return postIso ? rampFromDays(daysSincePost(postIso, nowMs)) : 0;
}

/** The `?overdue=` preview on the Feed: `1` / `0.4` (an intensity), `6d` / `5.5d` (as if the last
 *  post were that many days old), `0` or `off` (switched off). null = no preview, use the real date.
 *  Anything unreadable is also null, so a typo falls back to the truth rather than to "off". */
export function previewIntensity(raw: string | null | undefined): number | null {
  if (raw == null || raw === "") return null;
  if (raw === "off") return 0;
  const days = /^(\d+(?:\.\d+)?)d$/.exec(raw);
  if (days) return rampFromDays(Number(days[1]));
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  return clamp01(Number(raw));
}

// ── Seeded randomness ─────────────────────────────────────────
// Which cards are askew, and how, is decided by (item id, whole days overdue): the same card keeps
// the same tilt all day and on every reload, and the crooked set reshuffles daily.

export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// At intensity 1. Tuned to be annoying, not unreadable.
export const ASKEW_SHARE = { start: 0.15, full: 0.4 }; // share of cards askew at the start / full ramp
export const ASKEW_DEG = { min: 0.4, max: 1.3 }; // tilt of an askew card at intensity 1
export const ASKEW_SHIFT_PX = 6; // sideways offset of an askew card at intensity 1

export type Askew = { rotateDeg: number; shiftPx: number };

/** How crooked one card sits. {0, 0} for most cards, and for every card at intensity 0. */
export function askewFor(itemId: string, day: number, intensity: number): Askew {
  if (intensity <= 0) return { rotateDeg: 0, shiftPx: 0 };
  const r = seededRandom(`${itemId}|${day}`);
  const share = ASKEW_SHARE.start + (ASKEW_SHARE.full - ASKEW_SHARE.start) * intensity;
  if (r() >= share) return { rotateDeg: 0, shiftPx: 0 };
  const sign = r() < 0.5 ? -1 : 1;
  const deg = ASKEW_DEG.min + (ASKEW_DEG.max - ASKEW_DEG.min) * r();
  return { rotateDeg: sign * deg * intensity, shiftPx: (r() * 2 - 1) * ASKEW_SHIFT_PX * intensity };
}

// ── The letter springs ────────────────────────────────────────
// One damped spring per character, per axis: x'' = -k (x - target) - c x'. The target is
// proportional to the smoothed scroll velocity, so the letters trail the page while it moves and
// overshoot when it stops; at rest every target is 0 and the text settles exactly where it belongs.
// Stiffness, damping and how strongly each letter responds vary per character — that variation is
// what reads as "loose" rather than as one block sliding.

export const MAX_LIFT_PX = 3.5; // how far a letter can trail the scroll
export const MAX_DRIFT_PX = 1.2; // sideways
export const MAX_SPIN_DEG = 9; // how far a letter can tip
export const MAX_SWAY_DEG = 0.6; // how far a whole card rocks while scrolling
export const FULL_SPEED_PX_S = 1500; // scroll speed that pulls everything to its maximum

export type Spring = { k: number; c: number };

export function springFor(r: () => number): Spring {
  const k = 110 + 150 * r(); // ω ≈ 10.5..16 rad/s
  const zeta = 0.22 + 0.16 * r(); // underdamped, so it bobs; damped enough to stop within ~2s
  return { k, c: 2 * zeta * Math.sqrt(k) };
}

/** One semi-implicit Euler step. Returns the new [position, velocity]. Stable for k ≤ 260 at
 *  dt ≤ 1/29 s (ω·dt ≈ 0.55); callers clamp dt. */
export function stepSpring(pos: number, vel: number, target: number, s: Spring, dt: number): [number, number] {
  const v = vel + (-s.k * (pos - target) - s.c * vel) * dt;
  return [pos + v * dt, v];
}

/** Scroll speed (px/s, signed) → the pull on every spring, in -1..1. */
export function pullFromSpeed(speed: number): number {
  return Math.max(-1, Math.min(1, speed / FULL_SPEED_PX_S));
}
