import { expect, test } from "@playwright/test";
import { openDemo, tap } from "./helpers";

test("settings: °F changes the temperatures shown, and stays after a reload", async ({ page }) => {
  await openDemo(page);
  // The header shows the live forecast's temperature, whatever it is today.
  const shown = async () => Number((await page.getByRole("banner").innerText()).match(/(-?\d+)°/)?.[1]);
  await expect.poll(shown).not.toBeNaN();
  const c = await shown();
  await page.goto("/settings");
  await tap(page.getByRole("radio", { name: "°F" }));
  await expect(page.getByRole("radio", { name: "°F" })).toBeChecked();
  await page.reload();
  await expect(page.getByRole("radio", { name: "°F" })).toBeChecked();
  // The same temperature in °F (within a degree: °C is shown rounded).
  await expect.poll(async () => Math.abs((await shown()) - (c * 9) / 5 - 32)).toBeLessThanOrEqual(2);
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
