import { expect, test } from "@playwright/test";
import { noSideScroll, openDemo } from "./helpers";

/*
 * The demo's sky is its story's week (lib/demo/forecast.ts), not fetched: partly cloudy now (a cloud that
 * drifts), then a clear frosty day (the sun's rays), cloud, fog, drizzle and rain over seven days.
 */
const STORY_DAYS = 7;

test("the sky moves: in the header, and on the week page for now and each day", async ({ page }) => {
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
  await expect(page.locator("main svg.sky, svg.sky").filter({ visible: true })).toHaveCount(1 + 1 + STORY_DAYS);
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
