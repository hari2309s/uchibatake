import { expect, test, type Page } from "@playwright/test";
import { openDemo } from "./helpers";

/** The worker installed (every page kept) and in charge of this page. */
async function workerReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The first load wasn't under the worker yet; this one is.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true }).first();

test("offline: pages never opened before still open, by address, by reload and by tapping", async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await openDemo(page);
  await workerReady(page);
  await expect(page.getByRole("heading", { name: "Late autumn · first frosts" })).toBeVisible();

  await context.setOffline(true);
  // Typed addresses: a plant, a space, a journal page, a recipe and a list, none opened before.
  for (const [path, heading] of [
    ["/plants/demo-leeks", "Leeks"],
    ["/spaces/demo-greenhouse", "Lean-to greenhouse"],
    ["/journal/seeds", "Seed box"],
    ["/recipes/boerenkool-stamppot", "Boerenkool stamppot"],
    ["/plants/demo-kale/timeline", "Kale by the door, so far"],
  ] as const) {
    await page.goto(path);
    await expect(h1(page, heading), path).toBeVisible();
  }
  // A reload offline.
  await page.goto("/spaces/demo-balcony");
  await expect(h1(page, "Back balcony")).toBeVisible();
  await page.reload();
  await expect(h1(page, "Back balcony")).toBeVisible();
  // Moving around the app by tapping.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Spaces" }).click();
  await expect(h1(page, "Your spaces")).toBeVisible();
  await page.getByRole("link", { name: /^Hallway rack/ }).click();
  await expect(h1(page, "Hallway rack")).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Journal" }).click();
  await expect(h1(page, "Journal")).toBeVisible();
  await context.setOffline(false);
});

test("going from one plant to another gives each its own screen", async ({ page }) => {
  await openDemo(page);
  await page.goto("/plants/demo-kale");
  await expect(h1(page, "Kale by the door")).toBeVisible();
  await page.getByRole("button", { name: "Log a harvest" }).click();
  await expect(page.getByRole("dialog", { name: "Log a harvest" })).toBeVisible();
  // An in-app move to another plant (the same page now, for every plant).
  await page.evaluate(() => (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push("/plants/demo-leeks"));
  await expect(page).toHaveURL(/\/plants\/demo-leeks$/);
  await expect(h1(page, "Leeks")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Log a harvest" })).toBeHidden();
});

test("offline: a page not kept yet says so calmly, and never reloads round and round", async ({ page, context }) => {
  await context.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await openDemo(page);
  await workerReady(page);
  // As if this page hadn't come when the worker was installed.
  await page.evaluate(async () => {
    for (const k of await caches.keys()) if (k.startsWith("uchibatake-pages-")) await (await caches.open(k)).delete("/journal/seeds");
  });
  await context.setOffline(true);
  let loads = 0;
  page.on("load", () => loads++);
  await page.goto("/journal/seeds").catch(() => {});
  await expect(page.getByRole("heading", { level: 1, name: "Not on this phone yet" })).toBeVisible();
  await page.waitForTimeout(3000);
  expect(loads, "one load, no loop").toBeLessThanOrEqual(1);
  await expect(page.getByRole("link", { name: "Back to your field" })).toBeVisible();
  await context.setOffline(false);
});

test("offline: code loaded later (the demo, the sensor reader) is kept too, not only what pages name", async ({ page }) => {
  await openDemo(page);
  await workerReady(page);
  const missing = await page.evaluate(async () => {
    const name = (await caches.keys()).find((k) => k.startsWith("uchibatake-static-"));
    if (!name) return ["no static cache"];
    const cache = await caches.open(name);
    const kept = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
    const out: string[] = [];
    for (const path of kept) {
      if (!path.endsWith(".js")) continue;
      const text = await (await cache.match(path))!.text();
      for (const m of text.matchAll(/static\/chunks\/[A-Za-z0-9_.~-]+\.js/g)) if (!kept.has(`/_next/${m[0]}`)) out.push(m[0]);
    }
    return out;
  });
  expect(missing).toEqual([]);
});
