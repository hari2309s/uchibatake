import { expect, test } from "@playwright/test";
import { openDemo, tap } from "./helpers";

test("add a plant: suggestions fit the season and the spaces; search finds the rest", async ({ page }) => {
  await openDemo(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Add plant" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add a plant" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Good to start now in De Pijp" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Garlic Very easy · best on the back garden/ })).toBeVisible();
  await page.getByRole("textbox", { name: "Search plants" }).fill("mint");
  await expect(page.getByRole("link", { name: /^.*Mint/ }).first()).toBeVisible();
});

test("add a plant: garlic, from its page to a new plant in the back garden", async ({ page }) => {
  await openDemo(page);
  await page.goto("/add");
  await page.getByRole("link", { name: /Garlic Very easy/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Garlic" })).toBeVisible();
  await page.getByRole("link", { name: "Grow this" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "How are you starting?" })).toBeVisible();
  // Garlic starts from cloves: the other ways say why not, and can't be chosen.
  await expect(page.getByRole("radio", { name: /^A young plant Garlic starts from cloves/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await tap(page.getByRole("radio", { name: /^From cloves/ }));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Where, and when?" })).toBeVisible();
  // Spaces too small for it say so, and can't be chosen.
  await expect(page.getByRole("radio", { name: /^Kitchen windowsill Too small for garlic/ })).toBeDisabled();
  await expect(page.getByRole("radio", { name: /^Back garden/ })).toBeChecked();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your first three steps" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page).toHaveURL(/\/plants\//);
  await expect(page.getByRole("heading", { level: 1, name: "Garlic" })).toBeVisible();
  await expect(page.getByText("Its story so far")).toBeVisible();
  // It's in the back garden now.
  await page.goto("/spaces/demo-garden");
  await expect(page.getByRole("link", { name: /^Garlic/ }).first()).toBeVisible();
});
