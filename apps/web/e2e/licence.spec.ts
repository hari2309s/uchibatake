import { readFile } from "node:fs/promises";
import { issueActivation, issueLicence, newLicenceId } from "@uchibatake/licence";
import { expect, test, type Page } from "@playwright/test";
import { openDemo } from "./helpers";
import { TEST_ACTIVATION_KEYS, TEST_LICENCE_KEYS } from "./licence-test-keys";

const licence = { id: newLicenceId(), product: "offline" as const, seats: 5, issued: "2026-12-05" };
let key = "";
test.beforeAll(async () => {
  key = await issueLicence(licence, TEST_LICENCE_KEYS.secretKey);
});

/** The activation route, as the server answers with a free seat (signed with the test activation pair). */
async function serverSaysYes(page: Page) {
  await page.route("**/api/licence/activate", async (route) => {
    const { seat } = route.request().postDataJSON() as { seat: string };
    await route.fulfill({ json: { activation: await issueActivation({ lic: licence.id, seat, at: "2026-12-05" }, TEST_ACTIVATION_KEYS.secretKey) } });
  });
}

/** This build checks licences with the test pairs (CI sets them), or the test can't run here. */
async function needsTestKey(page: Page) {
  await page.goto("/licence");
  test.skip(await page.getByText("Licences aren't set up on this copy of Uchibatake.").isVisible(), "this build has no licence keys (CI builds with the test keys)");
}

test("the Offline licence: paste the key, switch it on, and the app goes offline-only", async ({ page }) => {
  await openDemo(page);
  await needsTestKey(page);
  await serverSaysYes(page);
  await expect(page.getByRole("heading", { level: 1, name: "Your licence" })).toBeVisible();
  await page.getByLabel("Your licence key").fill(`From my receipt:\n${key}\n`);
  await page.getByRole("button", { name: "Switch on Offline" }).click();
  await expect(page.getByText("Offline is on for this phone. It works with no connection from now on.")).toBeVisible();
  await expect(page.getByText("For up to 5 phones in your household. Bought 5 December 2026. Updates included.")).toBeVisible();

  // The key can be saved as a text file, with the link that switches it on.
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save my licence key" }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe("Uchibatake licence.txt");
  const text = await readFile((await file.path())!, "utf8");
  expect(text).toContain(`\n${key}\n`);
  expect(text).toContain(`/licence#${key}`);

  // The photo check is part of Offline: with no key of the family's own, it offers to add one.
  await page.goto("/plants/demo-kale/check");
  await expect(page.getByRole("link", { name: "Add a key" })).toBeVisible();
  // What Offline leaves out, each said where it would be.
  await page.goto("/settings");
  await expect(page.getByRole("link", { name: /^Plan Offline/ })).toBeVisible();
  await expect(page.getByText("Sharing between phones away from home needs an account (Field+). With Offline, phones share at home, phone to phone.")).toBeVisible();
  await expect(page.getByRole("switch", { name: "Help improve Uchibatake" })).toHaveCount(0);
  // Nothing goes to analytics.
  const ingest: string[] = [];
  page.on("request", (r) => r.url().includes("/ingest") && ingest.push(r.url()));
  await page.goto("/");
  await expect(page.getByText("Help improve Uchibatake?")).toHaveCount(0);
  expect(ingest).toEqual([]);
});

test("the Offline licence: the receipt's link fills in the key, and leaves the address", async ({ page }) => {
  await openDemo(page);
  await needsTestKey(page);
  await page.goto(`/licence#${key}`);
  await expect(page.getByLabel("Your licence key")).toHaveValue(key);
  await expect(page).toHaveURL(/\/licence$/);
});

test("the Offline licence: a key that isn't ours, and a licence on all its phones, say so plainly", async ({ page }) => {
  await openDemo(page);
  await needsTestKey(page);
  let asked = 0;
  await page.route("**/api/licence/activate", (route) => {
    asked++;
    return route.fulfill({ status: 409, json: { problem: "full" } });
  });
  await page.getByLabel("Your licence key").fill("UCHI1-made.up");
  await page.getByRole("button", { name: "Switch on Offline" }).click();
  await expect(page.getByText("That isn't a licence key we recognise. Check it was copied whole, or open the link in your receipt.")).toBeVisible();
  expect(asked, "a key that isn't ours never leaves the phone").toBe(0);
  await page.getByLabel("Your licence key").fill(key);
  await page.getByRole("button", { name: "Switch on Offline" }).click();
  await expect(page.getByText("This licence is already on all 5 phones it's for.")).toBeVisible();
});

test("the Offline licence: taking it off frees this phone's place, and says so", async ({ page }) => {
  await openDemo(page);
  await needsTestKey(page);
  await serverSaysYes(page);
  let released: { key?: string; seat?: string } | null = null;
  await page.route("**/api/licence/release", async (route) => {
    released = route.request().postDataJSON();
    await route.fulfill({ json: { freed: true } });
  });
  await page.getByLabel("Your licence key").fill(key);
  await page.getByRole("button", { name: "Switch on Offline" }).click();
  await page.getByRole("button", { name: "Take it off this phone" }).click();
  await page.getByRole("button", { name: "Take it off", exact: true }).click();
  await expect(page.getByText("Taken off this phone. Its place on the licence is free for another phone.")).toBeVisible();
  await expect(page.getByLabel("Your licence key")).toBeVisible();
  expect(released).toMatchObject({ key });
});
