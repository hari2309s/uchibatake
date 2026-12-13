import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers";

test("own AI: a wrong key is refused in words; a real one is kept, shown only by its end, a model can be chosen, and it can be removed", async ({ page }) => {
  let real = false;
  await page.route("https://openrouter.ai/api/v1/key", (route) => (real ? route.fulfill({ json: { data: {} } }) : route.fulfill({ status: 401, json: {} })));
  await page.route("https://openrouter.ai/api/v1/models", (route) =>
    route.fulfill({
      json: {
        data: [
          { id: "google/gemma-3-27b-it:free", architecture: { input_modalities: ["text", "image"] } },
          { id: "some/text-only", architecture: { input_modalities: ["text"] } },
          { id: "openai/gpt-5-mini", architecture: { input_modalities: ["text", "image"] } },
        ],
      },
    })
  );
  await openDemo(page);
  await page.goto("/settings/photo-check");
  await expect(page.getByRole("heading", { name: "Your own AI" })).toBeVisible();
  const field = page.getByLabel("OpenRouter key");
  await field.fill("sk-or-v1-wrong-key-000000");
  await field.press("Enter");
  await expect(page.getByText("OpenRouter didn't recognise that key. Check it and try again.")).toBeVisible();
  real = true;
  await field.fill("sk-or-v1-real-key-00wxyz");
  await field.press("Enter");
  await expect(page.getByText("Saved · ends in wxyz")).toBeVisible();
  await expect(page.getByText("sk-or-v1-real-key-00wxyz")).toHaveCount(0);
  const model = page.getByLabel("Model");
  await expect(model).toHaveValue("google/gemma-3-27b-it:free");
  await expect(model.locator("option")).toHaveText(["google/gemma-3-27b-it:free", "openai/gpt-5-mini"]);
  await model.selectOption("openai/gpt-5-mini");
  await expect(model).toHaveValue("openai/gpt-5-mini");
  await page.getByRole("button", { name: "Remove the key" }).click();
  await expect(page.getByLabel("OpenRouter key")).toBeVisible();
});
