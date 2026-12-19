// The welcome page's app screenshots (public/welcome/*.jpg), taken from the real app: Sam & Rosie's
// demo field on the tests' design day, a phone screen (390×844 at 2×), in light and in dark.
// Run against a production server of the current code:
//   pnpm build && pnpm start --port 3125      (in apps/web, in another terminal)
//   pnpm welcome:shots
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:3125";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../public/welcome");
// The tests' design day (e2e/helpers.ts): late autumn, first frosts, the demo's jobs and notices.
const DAY = new Date(2026, 10, 23, 9, 0);
/** [file name, address, a heading to wait for, what to do there first] */
const SHOTS = [
  ["home", "/", "Late autumn · first frosts"],
  ["kale", "/plants/demo-kale", "Kale by the door"],
  // Noor has stamped one of her jobs herself.
  ["noor", "/kid/demo-noor", "Hi, Noor", (page) => tick(page, /thermometer: done$/)],
  // Kale with holes in its leaves, read from what you see (no photo, no AI): the answer from the curated list.
  [
    "check",
    "/plants/demo-kale/check",
    "Something looks wrong?",
    async (page) => {
      await tick(page, "Holes in leaves");
      await page.getByRole("button", { name: "Look at it" }).click();
      await page.getByRole("region", { name: "Most likely" }).waitFor();
      // The answer's heading at the top of the screen, just under the app's bar.
      const top = page.getByRole("heading", { name: /what it might be/ });
      await top.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 130));
    },
  ],
];

/** Taps a (visually hidden) checkbox's label, then waits for the app to have saved it as ticked. */
async function tick(page, name) {
  const box = page.getByRole("checkbox", { name });
  await box.locator("xpath=ancestor::label[1]").click();
  await page.waitForFunction((el) => el.checked, await box.elementHandle());
}

/**
 * A fixed late-autumn week for De Pijp (answered here, not by Open-Meteo), so a retake always shows the
 * same weather: overcast and 7° now, frost likely tonight (−1°), milder after. landing/copy.ts HOME_ALT
 * describes it: change both together.
 */
const CODES = [3, 3, 2, 61, 3, 2, 0];
// The app reads "tonight" from one day's low and the frost notice from another's: both −1°, so they agree.
const MINS = [-1, -1, 2, 3, 4, 3, 2];
const FORECAST = {
  utc_offset_seconds: 3600,
  current: { temperature_2m: 7, weather_code: 3, wind_speed_10m: 8, is_day: 1 },
  daily: {
    time: CODES.map((_, i) => `2026-11-${23 + i}`),
    weather_code: CODES,
    temperature_2m_max: CODES.map(() => 8),
    temperature_2m_min: MINS,
    precipitation_probability_max: CODES.map((c) => (c > 50 ? 70 : 10)),
    precipitation_sum: CODES.map((c) => (c > 50 ? 4 : 0)),
    sunrise: CODES.map((_, i) => `2026-11-${23 + i}T08:20`),
    sunset: CODES.map((_, i) => `2026-11-${23 + i}T16:35`),
    sunshine_duration: CODES.map(() => 7200),
    daylight_duration: CODES.map(() => 29000),
  },
  hourly: { time: [], precipitation: [] },
};

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const scheme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: "reduce" });
    // No analytics question over the screen.
    await context.addInitScript(() => localStorage.setItem("uchibatake-analytics", "no"));
    await context.route("https://api.open-meteo.com/v1/forecast**", (route) => route.fulfill({ json: FORECAST }));
    const page = await context.newPage();
    await page.clock.setFixedTime(DAY);
    await page.goto(`${BASE}/`);
    await page.getByRole("button", { name: "Explore without an account" }).click();
    await page.getByRole("button", { name: "Look around a family's field" }).click();
    await page.getByRole("heading", { name: SHOTS[0][2] }).waitFor();
    for (const [name, path, heading, first] of SHOTS) {
      await page.goto(`${BASE}${path}`);
      await page.getByRole("heading", { name: heading }).first().waitFor();
      await page.waitForLoadState("networkidle");
      // The demo's own strip ("Exploring Sam & Rosie's field") isn't part of the app a family sees.
      await page.evaluate(() => {
        for (const s of document.querySelectorAll("span")) if (/^Exploring /.test(s.textContent ?? "")) s.parentElement?.style.setProperty("display", "none");
      });
      if (first) await first(page);
      // Fonts in, and the seals and drawings settled.
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1500);
      // JPEG: the paper grain makes PNGs about 1 MB each.
      await page.screenshot({ path: join(OUT, `${name}-${scheme}.jpg`), type: "jpeg", quality: 82 });
      console.log(`${name}-${scheme}.jpg`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
