import { expect, type Locator, type Page } from "@playwright/test";

/** The design's day, so seasons, jobs and plans are the same whenever the tests run. */
export const DESIGN_DAY = new Date(2026, 10, 23, 9, 0);

/** Opens Sam & Rosie's demo field from the front door. */
export async function openDemo(page: Page) {
  await page.clock.setFixedTime(DESIGN_DAY);
  await page.goto("/");
  await page.getByRole("button", { name: "Explore without an account" }).click();
  await page.getByRole("button", { name: "Look around a family's field" }).click();
  await expect(page.getByRole("heading", { name: "Late autumn · first frosts" })).toBeVisible();
}

export async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

/** Collects uncaught errors on the page, to assert there were none. */
export function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

/**
 * Taps a visually hidden checkbox or radio the way a person does: on its label, once the
 * row has stopped moving (rows rise in as screens open, and a forced click can miss).
 */
export async function tap(input: Locator) {
  const label = input.locator("xpath=ancestor::label[1]");
  if (await label.count()) await label.click();
  else await input.click({ force: true });
}
