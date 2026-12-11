import { expect, test } from "@playwright/test";
import { noSideScroll, openDemo, pageErrors } from "./helpers";

test("fish, just looking: from Spaces to the rules, the fish that suit, and winter", async ({ page }) => {
  const errors = pageErrors(page);
  await openDemo(page);
  await page.goto("/spaces");
  await page.getByRole("link", { name: /Fish, alongside the plants/ }).click();
  await expect(page.getByRole("heading", { name: "Fish, alongside the plants" })).toBeVisible();
  // No meals-a-year promise: there's no source for it.
  await expect(page.getByText(/meals a year/)).toHaveCount(0);
  await noSideScroll(page);

  await page.getByRole("link", { name: "First, check the rules here" }).click();
  await expect(page.getByRole("heading", { name: "Is it allowed where you live?" })).toBeVisible();
  await expect(page.getByText(/Pond loach was added in 2025/)).toBeVisible();
  await expect(page.getByRole("link", { name: /EU list of invasive alien species/ })).toBeVisible();
  await noSideScroll(page);

  await page.getByRole("link", { name: "That's clear, carry on" }).click();
  await expect(page.getByRole("heading", { name: "Fish that suit where you live" })).toBeVisible();
  await expect(page.getByText("Common carp", { exact: true })).toBeVisible();
  await expect(page.getByText(/Nile tilapia · not for your winter/)).toBeVisible();
  await noSideScroll(page);

  await page.goto("/fish/winter");
  await expect(page.getByRole("heading", { name: "Fish through winter" })).toBeVisible();
  await expect(page.getByRole("listitem", { name: /January: resting|January: slow/ })).toBeVisible();
  await expect(page.getByRole("listitem", { name: "July: feeding and growing" })).toBeVisible();
  await noSideScroll(page);
  expect(errors).toEqual([]);
});
