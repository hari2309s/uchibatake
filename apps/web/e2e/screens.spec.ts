import { expect, test } from "@playwright/test";
import { noSideScroll, openDemo, pageErrors } from "./helpers";
import { SCREENS } from "./screens";


test("every screen opens in the demo: its heading, no errors, no sideways scroll", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = pageErrors(page);
  await openDemo(page);
  for (const [path, heading] of SCREENS) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading, exact: true }).first()).toBeVisible();
      await noSideScroll(page);
      expect(errors, `errors on ${path}`).toEqual([]);
    });
  }
});
