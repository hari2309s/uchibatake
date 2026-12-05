import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers";

test("sensors: each says how it is in words, and where readings go", async ({ page }) => {
  await openDemo(page);
  await page.goto("/sensors");
  await expect(page.getByRole("heading", { level: 1, name: "Sensors" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Lean-to greenhouse · by the lettuces Fine/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Quiet\. No reading since/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Battery low\. Change it this week\./ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Removed 28 Oct\. Its readings stay in your journal\./ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Where your readings go" })).toContainText("the hub's address and key stay on this phone");
});

test("sensors: a sensor opens in a drawer, and the drawer closes", async ({ page }) => {
  await openDemo(page);
  await page.goto("/sensors");
  await page.getByRole("button", { name: /^Lean-to greenhouse · by the lettuces/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Save" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});

test("sensors: adding one starts with what kind", async ({ page }) => {
  await openDemo(page);
  await page.goto("/sensors");
  await page.getByRole("link", { name: "Add a sensor" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What kind of sensor?" })).toBeVisible();
  await expect(page.getByText("Temperature & humidity")).toBeVisible();
  await expect(page.getByText("Soil moisture")).toBeVisible();
});
