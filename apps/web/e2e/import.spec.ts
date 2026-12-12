import { expect, test } from "@playwright/test";
import { DESIGN_DAY, openDemo } from "./helpers";

test("moving phones: export on one, bring the field on a new phone's first step, and it's all there", async ({ page, browser }, info) => {
  // The old phone: the demo field, exported.
  await openDemo(page);
  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Export my field/ }).click();
  const zip = info.outputPath("field.zip");
  await (await download).saveAs(zip);

  // The new phone: nothing on it yet.
  const fresh = await browser.newContext();
  const phone = await fresh.newPage();
  await phone.clock.setFixedTime(DESIGN_DAY);
  await phone.goto("/");
  await phone.getByRole("button", { name: "Explore without an account" }).click();
  await phone.getByRole("button", { name: "Start my own field" }).click();
  await expect(phone.getByRole("heading", { name: "Where will you grow?" })).toBeVisible();
  await expect(phone.getByText("Moving from another phone?")).toBeVisible();
  await phone.getByLabel("Bring your field").setInputFiles(zip);
  await expect(phone.getByText("Your field is here. Opening it…")).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Late autumn · first frosts" })).toBeVisible({ timeout: 15000 });
  await phone.goto("/spaces");
  for (const name of ["Back garden", "Back balcony", "Kitchen windowsill"]) await expect(phone.getByRole("link", { name: new RegExp(`^${name}(?! pond)`) })).toBeVisible();
  await fresh.close();
});
