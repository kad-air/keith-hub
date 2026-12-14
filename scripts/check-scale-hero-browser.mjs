// Scale Hero in a real browser, with a recorded guitar as the microphone.
//
//   npm run scale-hero:fixtures -- --out /tmp/shw
//   npm run check:scale-hero:browser          # FEED_BASE defaults to http://localhost:3000
//
// Two takes: the detuned open strings through the Tuner (each string's cents
// within 2 of the truth), and the A minor pentatonic run through the Note log
// (the twelve notes, in order, each once). Then the game: the demo of the
// first five notes must score 100% with three stars, and a Play run with the
// recorded run as the mic must reach the results with the notes it heard
// counted (as hits or extras: the recording isn't in time with the game),
// be saved, and show on the ladder. (Writes a run to the server's database.)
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

await withMic(`${DIR}/a-minor-pentatonic-box1.wav`, "/practice/scale-hero/level/1", async (page) => {
  await page.getByRole("button", { name: "Watch demo", exact: true }).click();
  // 0.4 s + one bar count-in + two bars at 60 bpm + the closing window.
  const panel = page.getByRole("region", { name: "Results" });
  await panel.waitFor({ timeout: 20000 });
  const text = await panel.innerText();
  const good = text.includes("100%") && text.includes("5 perfect") && /3 of 3 stars/.test(await panel.locator("[aria-label$='stars']").getAttribute("aria-label"));
  console.log(`${good ? "✓" : "✗"} demo: ${text.split("\n").slice(0, 3).join(" | ")}`);
  if (!good) failed++;

  await page.getByRole("button", { name: "Play again", exact: true }).click();
  await page.getByRole("region", { name: "Results" }).waitFor({ state: "detached", timeout: 5000 });
  await page.getByRole("region", { name: "Results" }).waitFor({ timeout: 20000 });
  const played = await page.getByRole("region", { name: "Results" }).innerText();
  const m = /(\d+) perfect · (\d+) good · (\d+) ok · (\d+) missed(?: · (\d+) extra)?/.exec(played);
  const heard = m ? Number(m[1]) + Number(m[2]) + Number(m[3]) + Number(m[5] ?? 0) : 0;
  const ok2 = m !== null && Number(m[1]) + Number(m[2]) + Number(m[3]) + Number(m[4]) === 5 && heard >= 2;
  console.log(`${ok2 ? "✓" : "✗"} play with the mic: ${m ? m[0] : played}`);
  if (!ok2) failed++;
  const saved = await page.getByText(/^Saved\.|^Saved on this phone/).first().innerText({ timeout: 10000 }).catch(() => "");
  console.log(`${saved ? "✓" : "✗"} the played run was saved: ${saved}`);
  if (!saved) failed++;

  // "Play again" straight after a played run: the mic was stopped when the
  // run ended, so the second run must start it again and hear the notes.
  await page.getByRole("button", { name: "Play again", exact: true }).click();
  await page.getByRole("region", { name: "Results" }).waitFor({ state: "detached", timeout: 5000 });
  await page.getByRole("region", { name: "Results" }).waitFor({ timeout: 20000 });
  const again = await page.getByRole("region", { name: "Results" }).innerText();
  const m2 = /(\d+) perfect · (\d+) good · (\d+) ok · (\d+) missed(?: · (\d+) extra)?/.exec(again);
  const heard2 = m2 ? Number(m2[1]) + Number(m2[2]) + Number(m2[3]) + Number(m2[5] ?? 0) : 0;
  const ok3 = m2 !== null && heard2 >= 2;
  console.log(`${ok3 ? "✓" : "✗"} play again after a played run still hears: ${m2 ? m2[0] : again}`);
  if (!ok3) failed++;

  // Repeat: passes roll on with no stop; each is saved, Stop shows the best.
  await page.getByRole("checkbox", { name: "Repeat" }).check();
  await page.getByRole("button", { name: "Play again", exact: true }).click();
  await page.getByText(/^2 passes · last/).waitFor({ timeout: 40000 });
  const stillRunning = await page.getByRole("button", { name: "Stop", exact: true }).isVisible();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  const bestLine = await page.getByText(/^Your best pass of \d+/).innerText({ timeout: 5000 }).catch(() => "");
  const panel2 = await page.getByRole("region", { name: "Results" }).isVisible().catch(() => false);
  const ok4 = stillRunning && /best pass of [23]/i.test(bestLine) && panel2;
  console.log(`${ok4 ? "✓" : "✗"} repeat: two passes back to back without stopping, then "${bestLine}"`);
  if (!ok4) failed++;
  await page.getByRole("checkbox", { name: "Repeat" }).uncheck();
  await page.goto(`${BASE}/practice/scale-hero`);
  const lvl1 = await page.locator("ol li").first().innerText();
  const plays = /(\d+) plays?/.test(lvl1);
  console.log(`${plays ? "✓" : "✗"} the ladder shows level 1's plays: ${lvl1.replace(/\n/g, " | ")}`);
  if (!plays) failed++;

  await page.goto(`${BASE}/practice/scale-hero/progress`);
  const recent = await page.locator("table").first().innerText({ timeout: 8000 }).catch(() => "");
  const prog = recent.includes("Level 1");
  console.log(`${prog ? "✓" : "✗"} progress lists the run: ${recent.split("\n")[0] ?? ""}`);
  if (!prog) failed++;

  // Free play, a short pattern, demo.
  await page.goto(`${BASE}/practice/scale-hero/free?key=E&scale=minorPentatonic&lo=0&hi=3&order=up&seq=straight&per=2&bpm=120&ok=150&oct=1`);
  await page.getByRole("button", { name: "Watch demo", exact: true }).click();
  const fp = page.getByRole("region", { name: "Results" });
  await fp.waitFor({ timeout: 20000 });
  const ftext = await fp.innerText();
  const fgood = ftext.includes("100%") && ftext.includes("12 perfect");
  console.log(`${fgood ? "✓" : "✗"} free-play demo: ${ftext.split("\n").slice(0, 2).join(" | ")}`);
  if (!fgood) failed++;

  // Jam: a short progression, demo, then a mic run that is saved.
  const jamUrl = `${BASE}/practice/scale-hero/jam?prog=Pop%7C0&key=C&bpm=160&loops=1&bpc=1&tier=changes&box=pent&pos=2`;
  await page.goto(jamUrl);
  await page.getByRole("button", { name: "Watch demo", exact: true }).click();
  const jr = page.getByRole("region", { name: "Results" });
  await jr.waitFor({ timeout: 25000 });
  const jtext = await jr.innerText();
  const jgood = jtext.includes("100%") && jtext.includes("a chord tone on 4 of 4");
  console.log(`${jgood ? "✓" : "✗"} jam demo (target the changes): ${jtext.split("\n").slice(0, 3).join(" | ")}`);
  if (!jgood) failed++;
  await page.getByRole("button", { name: "Play again", exact: true }).click();
  // The run takes ~8 s; the coach is offered on a played run's results.
  const coachBtn = await page
    .getByRole("button", { name: /ask the coach/i })
    .waitFor({ timeout: 30000 })
    .then(() => true)
    .catch(() => false);
  console.log(`${coachBtn ? "✓" : "✗"} a played run offers the coach (not pressed: it would call the API)`);
  if (!coachBtn) failed++;
  const jsaved = await page
    .getByText(/^Saved\.|^Saved on this phone/)
    .waitFor({ timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  console.log(`${jsaved ? "✓" : "✗"} a played jam was saved (scored on the server)`);
  if (!jsaved) failed++;

  // Tier 13 in a jam: the six-part rating.
  await page.goto(`${BASE}/practice/scale-hero/jam?prog=Blues%7C4&key=A&bpm=160&loops=2&bpc=1&tier=solo&box=blues&pos=2`);
  await page.getByRole("button", { name: "Watch demo", exact: true }).click();
  const sr = page.getByRole("region", { name: "Results" });
  await sr.waitFor({ timeout: 25000 });
  const stext = await sr.innerText();
  const sgood = ["In key", "Fits the chords", "Phrasing", "Range and motion", "Rhythm", "Ending"].every((w) => stext.includes(w));
  console.log(`${sgood ? "✓" : "✗"} solo rating shows six parts: ${stext.split("\n")[0]}`);
  if (!sgood) failed++;

  await page.goto(`${BASE}/practice/scale-hero/level/11`);
  const chips = await page.getByRole("list", { name: "The progression" }).innerText({ timeout: 8000 }).catch(() => "");
  const l11 = chips.replace(/\s+/g, " ").includes("Am") && chips.includes("G") && chips.includes("F");
  console.log(`${l11 ? "✓" : "✗"} level 11 shows its progression: ${chips.replace(/\s+/g, " ")}`);
  if (!l11) failed++;

  // The longer ladder: five sections, 36 levels numbered by position.
  await page.goto(`${BASE}/practice/scale-hero`);
  const sections = await page.locator("main section h2").allInnerTexts();
  const levelLinks = await page.locator("main section ol > li").count();
  const lgood = sections.length === 5 && /box 1 in a/i.test(sections[0]) && levelLinks === 36;
  console.log(`${lgood ? "✓" : "✗"} the ladder: ${sections.length} sections, ${levelLinks} levels`);
  if (!lgood) failed++;

  // Endless: two demo rounds in random keys and boxes, fast.
  await page.goto(`${BASE}/practice/scale-hero/endless`);
  await page.evaluate(() => localStorage.setItem("scale-hero:endless:v1", JSON.stringify({ bpm: 180, perBeat: 2, boxes: [1, 2, 3, 4, 5] })));
  await page.reload();
  await page.getByRole("button", { name: /^Watch 2 rounds$/ }).click();
  const first = await page.getByTestId("endless-round").innerText({ timeout: 8000 }).catch(() => "");
  const er = page.getByRole("region", { name: "Endless results" });
  const ergood = await er.waitFor({ timeout: 45000 }).then(() => true).catch(() => false);
  const etext = ergood ? await er.innerText() : "";
  const egood = /box [1-5]/.test(first) && /2 rounds · 100%/.test(etext) && etext.includes("not saved");
  console.log(`${egood ? "✓" : "✗"} endless demo: "${first}" then ${etext.split("\n")[0]}`);
  if (!egood) failed++;
});

// Fits every screen it will meet: a folding phone's narrow cover screen (280),
// phones, the square inner screen, a laptop. Nothing may make the page scroll
// sideways.
await withMic(`${DIR}/a-minor-pentatonic-box1.wav`, "/practice/scale-hero", async (page) => {
  const pages = [
    "/practice/scale-hero",
    "/practice/scale-hero/level/3",
    "/practice/scale-hero/level/12",
    "/practice/scale-hero/level/13",
    "/practice/scale-hero/level/26",
    "/practice/scale-hero/endless",
    "/practice/scale-hero/free",
    "/practice/scale-hero/jam",
    "/practice/scale-hero/speed?level=5",
    "/practice/scale-hero/progress",
    "/practice/scale-hero/tuner",
    "/practice/scale-hero/calibrate",
    "/practice/scale-hero/notes",
  ];
  const sizes = [[280, 653], [375, 812], [430, 932], [884, 1000], [1280, 800]];
  const bad = [];
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    for (const p of pages) {
      await page.goto(`${BASE}${p}`);
      await page.waitForTimeout(250);
      const over = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const sw = document.documentElement.scrollWidth;
        if (sw <= vw + 1) return null;
        // Name the widest offender outside a deliberate sideways scroller.
        let worst = null;
        for (const el of document.querySelectorAll("main *")) {
          const r = el.getBoundingClientRect();
          if (r.right <= vw + 1) continue;
          let a = el.parentElement;
          let scroller = false;
          while (a) {
            const o = getComputedStyle(a).overflowX;
            if (o === "auto" || o === "scroll" || o === "hidden") scroller = true;
            a = a.parentElement;
          }
          if (!scroller && (!worst || r.right > worst.r)) worst = { r: r.right, d: `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}` };
        }
        return `${sw} > ${vw}${worst ? ` (${worst.d})` : ""}`;
      });
      if (over) bad.push(`${p} @${w}: ${over}`);
    }
  }
  console.log(`${bad.length ? "✗" : "✓"} no sideways scroll on ${pages.length} pages × ${sizes.length} screens${bad.length ? `:\n  ${bad.join("\n  ")}` : ""}`);
  failed += bad.length;
});

if (failed) {
  console.error(`check:scale-hero:browser: ${failed} problem(s)`);
  process.exit(1);
}
console.log("check:scale-hero:browser: tuner, note log, demo and a played run all passed");
