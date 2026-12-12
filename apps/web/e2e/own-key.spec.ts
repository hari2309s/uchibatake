import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers";

test("own AI key: a wrong key is refused in words; a real one is kept, shown only by its end, and can be removed", async ({ page }) => {
  let real = false;
  await page.route("https://openrouter.ai/api/v1/key", (route) => (real ? route.fulfill({ json: { data: {} } }) : route.fulfill({ status: 401, json: {} })));
  await openDemo(page);
  await page.goto("/settings/photo-check");
  await expect(page.getByRole("heading", { name: "Your own AI key" })).toBeVisible();
  const field = page.getByLabel("OpenRouter key");
  await field.fill("sk-or-v1-wrong-key-000000");
  await field.press("Enter");
  await expect(page.getByText("OpenRouter didn't recognise that key. Check it and try again.")).toBeVisible();
  real = true;
  await field.fill("sk-or-v1-real-key-00wxyz");
  await field.press("Enter");
  await expect(page.getByText("Saved · ends in wxyz")).toBeVisible();
  await expect(page.getByText("sk-or-v1-real-key-00wxyz")).toHaveCount(0);
  await page.getByRole("button", { name: "Remove the key" }).click();
  await expect(page.getByLabel("OpenRouter key")).toBeVisible();
});
