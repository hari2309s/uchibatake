import { expect, test } from "@playwright/test";
import { tap } from "./helpers";

test("the demo household opens from nothing, with the designs' family and field", async ({ page }) => {
  await page.goto("/dev/data");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await expect(page.getByRole("heading", { name: "Sam & Rosie's family" })).toBeVisible();
  await expect(page.getByTestId("count-People")).toHaveText("6");
  await expect(page.getByTestId("count-Spaces")).toHaveText("7"); // six for growing, and the pond
  await expect(page.getByTestId("count-Growing")).toHaveText("22");
  await expect(page.getByText("Put the fleece by the balcony door")).toBeVisible();
});

test("ticking a job stamps 済 and survives a reload (stored on the device)", async ({ page }) => {
  await page.goto("/dev/data");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  const job = page.getByRole("checkbox", { name: /Water the windowsill pots/ });
  await expect(job).not.toBeChecked();
  // The list follows the database: once stored, the done job folds into one quiet line under the list.
  await tap(job);
  const done = page.getByRole("button", { name: /2 done today · .*water the windowsill pots/ });
  await expect(done).toBeVisible();
  await expect(job).toHaveCount(0);
  await page.reload();
  await expect(done).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Water the windowsill pots/ })).toHaveCount(0);
});

test("a guest starts with an empty field of their own, and can leave", async ({ page }) => {
  await page.goto("/dev/data");
  await page.getByRole("button", { name: "Start my own field" }).click();
  await expect(page.getByRole("heading", { name: "Our field" })).toBeVisible();
  await expect(page.getByTestId("count-Spaces")).toHaveText("0");
  await page.getByRole("button", { name: "Leave this field" }).click();
  await expect(page.getByRole("button", { name: "Explore the demo" })).toBeVisible();
});

test("leaving and coming back reopens the same guest field (no orphaned databases)", async ({ page }) => {
  await page.goto("/dev/data");
  await page.getByRole("button", { name: "Start my own field" }).click();
  await expect(page.getByRole("heading", { name: "Our field" })).toBeVisible();
  await page.getByRole("button", { name: "Leave this field" }).click();
  await page.getByRole("button", { name: "Start my own field" }).click();
  await expect(page.getByRole("heading", { name: "Our field" })).toBeVisible();
  const guestDbs = await page.evaluate(async () => (await indexedDB.databases()).filter((d) => d.name?.startsWith("uchibatake-guest-")).length);
  expect(guestDbs).toBe(1);
});
