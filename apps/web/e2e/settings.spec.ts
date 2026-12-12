import { expect, test } from "@playwright/test";
import { openDemo, tap } from "./helpers";

/** A fixed forecast, answered locally: 10° now, so °F is exactly 50°. */
async function tenDegrees(page: import("@playwright/test").Page) {
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10));
  await page.route("https://api.open-meteo.com/v1/forecast**", (route) =>
    route.fulfill({
      json: {
        utc_offset_seconds: 3600,
        current: { temperature_2m: 10, weather_code: 3, wind_speed_10m: 12, is_day: 1 },
        daily: {
          time: days,
          weather_code: days.map(() => 3),
          temperature_2m_max: days.map(() => 12),
          temperature_2m_min: days.map(() => 6),
          precipitation_probability_max: days.map(() => 10),
          precipitation_sum: days.map(() => 0),
          sunrise: days.map((d) => `${d}T08:20`),
          sunset: days.map((d) => `${d}T16:35`),
          sunshine_duration: days.map(() => 7200),
          daylight_duration: days.map(() => 29000),
        },
        hourly: { time: [], precipitation: [] },
      },
    })
  );
}

test("settings: °F changes the temperatures shown, and stays after a reload", async ({ page }) => {
  await tenDegrees(page);
  await openDemo(page);
  const shown = async () => Number((await page.getByRole("banner").innerText()).match(/(-?\d+)°/)?.[1]);
  await expect.poll(shown).toBe(10);
  await page.goto("/settings");
  await tap(page.getByRole("radio", { name: "°F" }));
  await expect(page.getByRole("radio", { name: "°F" })).toBeChecked();
  await page.reload();
  await expect(page.getByRole("radio", { name: "°F" })).toBeChecked();
  await expect.poll(shown).toBe(50);
});

test("settings: Export my field downloads a ZIP", async ({ page }) => {
  await openDemo(page);
  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Export my field/ }).click();
  expect((await download).suggestedFilename()).toMatch(/\.zip$/);
});

test("settings: the theme button in the header cycles, and the page follows", async ({ page }) => {
  await openDemo(page);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.getByRole("button", { name: /^Theme: follows your phone/ }).click();
  await expect(page.getByRole("button", { name: /^Theme: light/ })).toBeVisible();
  await expect.poll(bg).toBe("rgb(244, 240, 230)");
});

test("settings: the note can come once a week, on a chosen day, and Profile says so", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  // Headless Chromium says notes aren't allowed even when granted, so the page is told they are.
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "granted" }));
  await openDemo(page);
  await page.goto("/settings");
  await tap(page.getByRole("radio", { name: "Once a week" }));
  await page.getByLabel("Day of the week").selectOption("Saturday");
  await page.reload();
  await expect(page.getByRole("radio", { name: "Once a week" })).toBeChecked();
  await expect(page.getByLabel("Day of the week")).toHaveValue("6");
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: /^Reminders Saturdays, \d\d:\d\d$/ })).toBeVisible();
});
