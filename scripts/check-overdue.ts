// Overdue wobble gate (lib/overdue.ts; the Feed comes loose when the blog hasn't had a post for
// five days, and is at its worst from day seven).
//
// What it holds the module to: the ramp's ends and middle as the owner stated them (nothing before
// day 5, the full effect from day 7 on, linear between, in fractional days); the ?overdue= preview
// grammar (and that a typo falls back to the real date rather than switching it off); askew cards
// being "occasional" — none at intensity 0, a minority at full, bounded tilt, stable for a day —
// and the letter springs staying inside "annoying, not unreadable": under the hardest scroll the
// worst letter never strays far past its stated maximum, and once the scroll stops every letter is
// back at rest within two seconds. Plus static pins on the two components: reduced motion stops
// every moving part, and split text keeps a readable copy for screen readers.

import { readFileSync } from "node:fs";
import {
  OVERDUE_START_DAYS,
  OVERDUE_FULL_DAYS,
  overdueIntensity,
  rampFromDays,
  previewIntensity,
  askewFor,
  seededRandom,
  springFor,
  stepSpring,
  pullFromSpeed,
  ASKEW_SHARE,
  ASKEW_DEG,
  ASKEW_SHIFT_PX,
  MAX_LIFT_PX,
  FULL_SPEED_PX_S,
} from "../lib/overdue.ts";

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.error(`✗ ${msg}`);
  }
};
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

// ── The ramp ──
check(OVERDUE_START_DAYS === 5 && OVERDUE_FULL_DAYS === 7, "the ramp runs from day 5 to day 7 (owner, 2026-12-13)");
const DAY = 86_400_000;
const post = "2026-12-01T12:00:00.000Z";
const at = (days: number) => overdueIntensity(post, Date.parse(post) + days * DAY);
check(at(0) === 0 && at(4.99) === 0 && at(5) === 0, "nothing at all before the fifth day");
check(near(at(5.5), 0.25) && near(at(6), 0.5) && near(at(6.5), 0.75), "linear in fractional days between 5 and 7");
check(at(7) === 1 && at(30) === 1 && at(314) === 1, "full from day 7 on, and never more");
check(overdueIntensity(null, Date.now()) === 0 && overdueIntensity("not a date", Date.now()) === 0, "an unknown date leaves the Feed alone");
check(overdueIntensity(post, Date.parse(post) - 3 * DAY) === 0, "a post dated in the future is not overdue");
check(rampFromDays(NaN) === 0, "NaN days is 0");

// ── The preview ──
check(previewIntensity(null) === null && previewIntensity("") === null, "no ?overdue= means the real date");
check(previewIntensity("1") === 1 && previewIntensity("0.4") === 0.4 && previewIntensity("0") === 0, "?overdue=<0..1> is an intensity");
check(previewIntensity("3") === 1, "an intensity over 1 is clamped");
check(previewIntensity("off") === 0, "?overdue=off switches it off");
check(previewIntensity("6d") === 0.5 && previewIntensity("5.5d") === 0.25 && previewIntensity("4d") === 0 && previewIntensity("9d") === 1, "?overdue=<n>d runs the real ramp");
check(previewIntensity("yes") === null && previewIntensity("-1") === null && previewIntensity("1e3") === null, "a typo falls back to the real date");

// ── Askew cards ──
const ids = Array.from({ length: 20000 }, (_, i) => `item-${i}`);
const share = (intensity: number) => ids.filter((id) => askewFor(id, 3, intensity).rotateDeg !== 0).length / ids.length;
check(share(0) === 0, "no card is askew at intensity 0");
const sFull = share(1);
check(Math.abs(sFull - ASKEW_SHARE.full) < 0.02, `at full, about ${ASKEW_SHARE.full * 100}% of cards are askew (measured ${(sFull * 100).toFixed(1)}%)`);
check(sFull < 0.5, "askew stays occasional: a minority of cards even at full");
check(Math.abs(share(0.01) - ASKEW_SHARE.start) < 0.02, "at the very start of the ramp, about the starting share");
let worstDeg = 0, worstShift = 0;
for (const id of ids) {
  const a = askewFor(id, 3, 1);
  worstDeg = Math.max(worstDeg, Math.abs(a.rotateDeg));
  worstShift = Math.max(worstShift, Math.abs(a.shiftPx));
  if (a.rotateDeg) check(Math.abs(a.rotateDeg) >= ASKEW_DEG.min - 1e-9, `an askew card tilts at least ${ASKEW_DEG.min}° (${id})`);
}
check(worstDeg <= ASKEW_DEG.max + 1e-9 && worstShift <= ASKEW_SHIFT_PX + 1e-9, "tilt and shift never exceed their bounds");
const half = askewFor("item-7", 3, 0.5), full = askewFor("item-7", 3, 1);
check(half.rotateDeg === 0 || near(half.rotateDeg * 2, full.rotateDeg, 1e-6) || full.rotateDeg === 0, "tilt scales with intensity");
check(JSON.stringify(askewFor("item-42", 9, 1)) === JSON.stringify(askewFor("item-42", 9, 1)), "the same card is askew the same way all day");
const moved = ids.slice(0, 2000).filter((id) => (askewFor(id, 3, 1).rotateDeg === 0) !== (askewFor(id, 4, 1).rotateDeg === 0)).length;
check(moved > 200, "the crooked set reshuffles from one day to the next");

// ── The springs ──
// Hardest case: a fling at twice full speed for half a second, then a dead stop, on the softest
// and the stiffest spring the generator can produce and a thousand random ones.
const dt = 1 / 60;
const extremes = [springFor(() => 0), springFor(() => 0.999999)];
const rnd = seededRandom("springs");
const all = [...extremes, ...Array.from({ length: 1000 }, () => springFor(rnd))];
let worstLift = 0, worstSettle = 0;
for (const s of all) {
  let y = 0, v = 0, t = 0, lastBig = 0;
  for (; t < 4; t += dt) {
    const pull = pullFromSpeed(t < 0.5 ? 2 * FULL_SPEED_PX_S : 0);
    [y, v] = stepSpring(y, v, pull * MAX_LIFT_PX, s, dt);
    worstLift = Math.max(worstLift, Math.abs(y));
    if (Math.abs(y) > 0.05 || Math.abs(v) > 0.5) lastBig = t;
  }
  worstSettle = Math.max(worstSettle, lastBig - 0.5);
}
check(worstLift <= MAX_LIFT_PX * 1.9, `the worst letter stays near its maximum lift (${worstLift.toFixed(2)}px vs ${MAX_LIFT_PX}px)`);
check(worstSettle < 2, `every letter is back at rest within 2s of the scroll stopping (${worstSettle.toFixed(2)}s)`);
// Same at the slowest frame the engine allows (dt clamped to 34ms): still stable.
for (const s of extremes) {
  let y = 0, v = 0;
  for (let i = 0; i < 200; i++) [y, v] = stepSpring(y, v, i < 15 ? MAX_LIFT_PX : 0, s, 0.034);
  check(Math.abs(y) < 0.05, "stable at the 34ms frame clamp");
}

// ── Static pins ──
const engine = readFileSync("components/OverdueWobble.tsx", "utf8");
const loose = readFileSync("components/LooseText.tsx", "utf8");
const card = readFileSync("components/FeedCard.tsx", "utf8");
check(/prefers-reduced-motion: reduce/.test(engine) && /if \(motion\) stop = runEngine/.test(engine), "under reduced motion the engine never starts");
check(/motion && intensity > 0/.test(loose), "LooseText splits text only when motion is allowed");
check(/className="sr-only"/.test(loose) && /aria-hidden="true"/.test(loose), "split text keeps a screen-reader copy and hides the pieces");
check(/Segmenter/.test(loose), "emoji stay whole (grapheme segmentation)");
check(/overdue\.motion \?/.test(card), "cards don't sway under reduced motion");
check(!/from "react"|from "@\//.test(readFileSync("lib/overdue.ts", "utf8")), "lib/overdue.ts stays pure");

if (failures) {
  console.error(`\ncheck:overdue — ${failures} failure(s)`);
  process.exit(1);
}
console.log(`check:overdue — ok (askew at full ${(sFull * 100).toFixed(1)}%, worst lift ${worstLift.toFixed(2)}px, settles in ${worstSettle.toFixed(2)}s)`);
