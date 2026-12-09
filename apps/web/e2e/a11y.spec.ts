import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openDemo } from "./helpers";
import { SCREENS } from "./screens";

/*
 * WCAG 2.1 AA on every screen (axe), in light and dark: contrast, names, labels, roles.
 * Screens rise in as they open, so each is checked once it has settled.
 */

async function check(page: Page, where: string) {
  // Let entrances finish: a half-faded line would read as low contrast.
  await page.waitForTimeout(900);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const found = r.violations.map((v) => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join("\n    ")}`);
  expect.soft(found, `accessibility on ${where}`).toEqual([]);
}

test("every app screen meets WCAG 2.1 AA", async ({ page }) => {
  test.setTimeout(240_000);
  await openDemo(page);
  for (const [path, heading] of SCREENS) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading, exact: true }).first()).toBeVisible();
      await check(page, path);
    });
  }
});

test("the welcome page and the first step meet WCAG 2.1 AA", async ({ page }) => {
  await page.goto("/welcome");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.evaluate(() => window.scrollTo(0, 0));
  await check(page, "/welcome");
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Explore without an account" })).toBeVisible();
  await check(page, "/");
});
