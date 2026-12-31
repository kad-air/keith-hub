#!/usr/bin/env node
/**
 * Gate: the Money section still fits on a phone (375px and 430px) in real Chrome.
 *
 *   npm run check:money:mobile                           # localhost:3000
 *   FEED_BASE=http://localhost:3119 npm run check:money:mobile
 *
 * NOT in `prebuild` (needs a running server, same as `check:hoops:mobile`).
 */
import { chromium, devices } from "playwright-core";

const FEED_BASE = (process.env.FEED_BASE || "http://localhost:3000").replace(/\/$/, "");
const PASSWORD = process.env.FEED_PASSWORD || "";

const WIDTHS = [
  { label: "375px", device: devices["iPhone SE (3rd gen)"] },
  { label: "430px", device: devices["iPhone 14 Pro Max"] || { viewport: { width: 430, height: 932 } } },
];

const ROUTES = [
  { path: "/money", landmark: "Debt down, then cash building" },
  { path: "/money/calendar", landmark: "This month" },
  { path: "/money/days", landmark: "Debt and Fidelity, day by day" },
  { path: "/money/plan", landmark: "All in scope" },
  { path: "/money/cushion", landmark: "Months Fidelity alone would last" },
  { path: "/money/stock", landmark: "NTRA at every vest" },
  { path: "/money/ahead", landmark: "The years ahead" },
  { path: "/money/how", landmark: "How this forecast is built" },
];

async function loginIfNeeded(page) {
  if (!PASSWORD) return;
  await page.goto(`${FEED_BASE}/login`, { waitUntil: "networkidle" });
  const pw = await page.$('input[type="password"]');
  if (pw) {
    await pw.fill(PASSWORD);
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle" }),
      page.click('button[type="submit"], input[type="submit"]'),
    ]);
  }
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  const failures = [];
  let checked = 0;

  try {
    for (const { label, device } of WIDTHS) {
      const context = await browser.newContext({ ...device });
      const page = await context.newPage();
      await loginIfNeeded(page);

      for (const route of ROUTES) {
        const errors = [];
        const onPageErr = (err) => errors.push(err.message);
        page.on("pageerror", onPageErr);

        const res = await page.goto(`${FEED_BASE}${route.path}`, { waitUntil: "networkidle" });
        await page.waitForTimeout(250);
        page.off("pageerror", onPageErr);

        checked++;
        if (!res || res.status() >= 400) {
          failures.push(`${label} ${route.path}: HTTP ${res?.status() ?? "none"}`);
          continue;
        }
        if (errors.length > 0) {
          failures.push(`${label} ${route.path}: pageerror: ${errors.join("; ")}`);
        }

        const result = await page.evaluate((landmark) => {
          const text = document.body.innerText || "";
          const hasLandmark = text.includes(landmark);
          const overflow = document.documentElement.scrollWidth - window.innerWidth;
          const main = document.querySelector("main") || document.body;
          const clipped = [];
          for (const el of main.querySelectorAll("button, a, select, input")) {
            const style = getComputedStyle(el);
            if (style.display === "none" || style.visibility === "hidden") continue;
            // Skip controls inside an intentional horizontal scroller.
            let ancestor = el.parentElement;
            let inScroller = false;
            while (ancestor && ancestor !== document.body) {
              const ox = getComputedStyle(ancestor).overflowX;
              if (ox === "auto" || ox === "scroll") {
                inScroller = true;
                break;
              }
              ancestor = ancestor.parentElement;
            }
            if (inScroller) continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            if (r.right > window.innerWidth + 1.5) {
              clipped.push(`${el.tagName.toLowerCase()}("${(el.textContent || "").trim().slice(0, 24)}") right=${Math.round(r.right)}`);
            }
          }
          return { hasLandmark, overflow, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, clipped };
        }, route.landmark);

        if (!result.hasLandmark) {
          failures.push(`${label} ${route.path}: missing landmark "${route.landmark}"`);
        }
        if (result.overflow > 1) {
          failures.push(`${label} ${route.path}: horizontal overflow (${result.scrollWidth} > ${result.innerWidth})`);
        }
        if (result.clipped.length > 0) {
          failures.push(`${label} ${route.path}: clipped control(s): ${result.clipped.join(", ")}`);
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }

  if (failures.length > 0) {
    console.error(`check:money:mobile FAIL (${failures.length}):`);
    for (const f of failures) console.error(`  ${f}`);
    process.exit(1);
  }
  console.log(`check:money:mobile PASS (${checked} page×width checks across 375px and 430px)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
