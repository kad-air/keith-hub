// Scale Hero in a real browser, with a recorded guitar as the microphone.
//
//   npm run scale-hero:fixtures -- --out /tmp/shw
//   npm run check:scale-hero:browser          # FEED_BASE defaults to http://localhost:3000
//
// Chrome's fake media device plays a WAV file into getUserMedia, so the whole
// pipeline runs: the tap, the AudioContext, the capture worklet, the pitch
// worker, React. Audio OUTPUT is muted (--mute-audio): nothing plays through
// the machine's speakers. Needs a running server (not in prebuild), like
// check:hoops:mobile. CHROME_PATH names a Chromium binary where Google Chrome
// isn't installed.
//
// 🔴 The first visit installs the service worker, which reloads the page once;
// the script waits for that before tapping Start, or the reload would kill the
// mic mid-test.
import { chromium } from "playwright-core";

const BASE = process.env.FEED_BASE ?? "http://localhost:3000";
const WAV = process.env.SCALE_HERO_WAV ?? "/tmp/shw/open-strings-detuned.wav";
// What open-strings-detuned.wav holds (scripts/scale-hero-fixtures.ts).
const EXPECT = { E: -12, A: 3, D: 0, G: 8, B: -5, e: 15 };

const args = [
  "--use-fake-device-for-media-stream",
  "--use-fake-ui-for-media-stream",
  `--use-file-for-fake-audio-capture=${WAV}`,
  "--mute-audio",
];
const browser = process.env.CHROME_PATH
  ? await chromium.launch({ executablePath: process.env.CHROME_PATH, args })
  : await chromium.launch({ channel: "chrome", args });
let failed = 0;
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => {
    console.error("page error:", e.message);
    failed++;
  });
  const url = `${BASE}/practice/scale-hero/tuner`;
  await page.goto(url);
  await page
    .waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 })
    .catch(() => {});
  await page.waitForTimeout(1500);
  await page.goto(url);
  await page.getByRole("button", { name: "Start listening", exact: true }).click();
  await page.waitForTimeout(10500);
  const cells = await page.locator("section[aria-live] ul li").allInnerTexts();
  for (const cell of cells) {
    const [name, reading] = cell.split("\n");
    const cents = Number(reading.replace("¢", "").replace("+", "").replace("−", "-"));
    const want = EXPECT[name];
    const good = Number.isFinite(cents) && Math.abs(cents - want) <= 2;
    console.log(`${good ? "✓" : "✗"} ${name}: read ${reading}, expected ${want}¢`);
    if (!good) failed++;
  }
  if (cells.length !== 6) failed++;
} finally {
  await browser.close();
}
if (failed) {
  console.error(`check:scale-hero:browser: ${failed} problem(s)`);
  process.exit(1);
}
console.log("check:scale-hero:browser: the tuner heard every string");
