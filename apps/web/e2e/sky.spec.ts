import { expect, test } from "@playwright/test";
import { noSideScroll, openDemo } from "./helpers";

/** A week with every kind of sky, answered locally (grey now: the sky that only drifts). */
const CODES = [0, 2, 3, 45, 53, 63, 73];
async function week(page: import("@playwright/test").Page) {
  await page.route("https://api.open-meteo.com/v1/forecast**", (route) =>
    route.fulfill({
      json: {
        utc_offset_seconds: 3600,
        current: { temperature_2m: 6.4, weather_code: 3, wind_speed_10m: 12, is_day: 1 },
        daily: {
          time: CODES.map((_, i) => `2026-11-${23 + i}`),
          weather_code: CODES,
          temperature_2m_max: CODES.map(() => 9),
          temperature_2m_min: CODES.map(() => 3),
          precipitation_probability_max: CODES.map((c) => (c > 50 ? 70 : 10)),
          precipitation_sum: CODES.map(() => 0),
          sunrise: CODES.map(() => "2026-11-23T08:20"),
          sunset: CODES.map(() => "2026-11-23T16:35"),
          sunshine_duration: CODES.map(() => 7200),
          daylight_duration: CODES.map(() => 29000),
        },
        hourly: { time: [], precipitation: [] },
      },
    })
  );
}

test("the sky moves: in the header, and on the week page for now and each day", async ({ page }) => {
  await week(page);
  await openDemo(page);
  const header = page.locator("header svg.sky");
  await expect(header).toBeVisible();
  // Always moving, even a grey sky: the cloud is somewhere else a moment later.
  const cloud = header.locator(".sky-drift").last();
  const at = () => cloud.evaluate((el) => getComputedStyle(el).transform);
  const before = await at();
  await page.waitForTimeout(700);
  expect(await at()).not.toBe(before);
  await page.getByRole("link", { name: "This week", exact: true }).click();
  await expect(page.getByRole("heading", { name: "This week's sky" })).toBeVisible();
  await expect(page.locator("main svg.sky, svg.sky").filter({ visible: true })).toHaveCount(1 + 1 + CODES.length);
  await expect(page.locator("section[aria-label='Seven days'] .sky-rays").first()).toBeVisible();
  await noSideScroll(page);
  if (process.env.SKY_SHOT) {
    await page.getByRole("button", { name: "No thanks" }).click().catch(() => {});
    await page.waitForTimeout(2500);
    await page.screenshot({ path: process.env.SKY_SHOT, fullPage: true });
  }
});

test("with reduced motion the sky stays still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await week(page);
  await openDemo(page);
  const cloud = page.locator("header svg.sky .sky-drift").last();
  const look = () => cloud.evaluate((el) => ({ t: getComputedStyle(el).transform, o: getComputedStyle(el).opacity, a: getComputedStyle(el).animationName }));
  const before = await look();
  await page.waitForTimeout(900);
  const after = await look();
  expect(after.t).toBe("none");
  expect(after.a).toBe("none");
  expect(after.o).toBe(before.o);
});
