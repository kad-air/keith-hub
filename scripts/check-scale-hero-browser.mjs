// Scale Hero in a real browser, with a recorded guitar as the microphone.
//
//   npm run scale-hero:fixtures -- --out /tmp/shw
//   npm run check:scale-hero:browser          # FEED_BASE defaults to http://localhost:3000
//
// Two takes: the detuned open strings through the Tuner (each string's cents
// within 2 of the truth), and the A minor pentatonic run through the Note log
// (the twelve notes, in order, each once).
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
const DIR = process.env.SCALE_HERO_WAVS ?? "/tmp/shw";
// What the fixtures hold (scripts/scale-hero-fixtures.ts).
const EXPECT_STRINGS = { E: -12, A: 3, D: 0, G: 8, B: -5, e: 15 };
const EXPECT_RUN = ["A2", "C3", "D3", "E3", "G3", "A3", "C4", "D4", "E4", "G4", "A4", "C5"];

let failed = 0;

async function withMic(wav, path, fn) {
  const args = [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    `--use-file-for-fake-audio-capture=${wav}`,
    "--mute-audio",
  ];
  const browser = process.env.CHROME_PATH
    ? await chromium.launch({ executablePath: process.env.CHROME_PATH, args })
    : await chromium.launch({ channel: "chrome", args });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => {
      console.error("page error:", e.message);
      failed++;
    });
    const url = `${BASE}${path}`;
    await page.goto(url);
    await page
      .waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 })
      .catch(() => {});
    await page.waitForTimeout(1500);
    await page.goto(url);
    await fn(page);
  } finally {
    await browser.close();
  }
}

await withMic(`${DIR}/open-strings-detuned.wav`, "/practice/scale-hero/tuner", async (page) => {
  await page.getByRole("button", { name: "Start listening", exact: true }).click();
  await page.waitForTimeout(10500);
  const cells = await page.locator("section[aria-live] ul li").allInnerTexts();
  for (const cell of cells) {
    const [name, reading] = cell.split("\n");
    const cents = Number(reading.replace("¢", "").replace("+", "").replace("−", "-"));
    const want = EXPECT_STRINGS[name];
    const good = Number.isFinite(cents) && Math.abs(cents - want) <= 2;
    console.log(`${good ? "✓" : "✗"} tuner ${name}: read ${reading}, expected ${want}¢`);
    if (!good) failed++;
  }
  if (cells.length !== 6) failed++;
});

await withMic(`${DIR}/a-minor-pentatonic-box1.wav`, "/practice/scale-hero/notes", async (page) => {
  await page.getByRole("button", { name: "Start listening", exact: true }).click();
  // The file is 13 s and Chrome loops it; 14 s holds one whole pass.
  await page.waitForTimeout(14000);
  const names = (await page.locator("tbody tr td:first-child").allInnerTexts()).reverse();
  const joined = names.join(" ");
  const good = joined.includes(EXPECT_RUN.join(" "));
  console.log(`${good ? "✓" : "✗"} note log heard: ${joined}`);
  if (!good) failed++;
});

if (failed) {
  console.error(`check:scale-hero:browser: ${failed} problem(s)`);
  process.exit(1);
}
console.log("check:scale-hero:browser: the tuner heard every string and the note log heard the run");
