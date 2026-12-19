import { expect, test } from "@playwright/test";
import { noSideScroll, pageErrors } from "./helpers";

test("the landing page: the headline, and every way in leads to the app", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("/welcome");
  await expect(page).toHaveTitle("Uchibatake · Grow a little food for the people you love");
  await expect(page.getByRole("heading", { level: 1, name: "Grow a little food for the people you love." })).toBeVisible();
  for (const link of await page.getByRole("link", { name: "Try it free for 14 days" }).all()) await expect(link).toHaveAttribute("href", "/");
  // The kitchen list has its own section, with K01's privacy line.
  await expect(page.getByRole("heading", { level: 2, name: "The kitchen list" })).toBeAttached();
  await expect(page.getByText("We don't know what you buy, and no shop does either.")).toBeAttached();
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test("pricing: EU, UK and Japan, yearly by default, and paying stays closed until payments open", async ({ page }) => {
  await page.goto("/welcome#pricing");
  const pricing = page.locator("#pricing");
  const region = pricing.getByRole("radiogroup", { name: "Region" });
  await expect(region.getByRole("radio")).toHaveCount(3);
  await expect(region.getByRole("radio", { name: "EU €" })).toHaveAttribute("aria-checked", "true");
  await expect(pricing.getByText(/Korea|₩|US \$|\$\d/)).toHaveCount(0);
  const field = pricing.getByRole("article").filter({ hasText: "The whole garden, on your phone" });
  const offline = pricing.getByRole("article").filter({ hasText: "Pay once, keep it" });
  await expect(field).toContainText("€39 / year");
  await expect(offline).toContainText("€79 once");
  await pricing.getByRole("radio", { name: "Monthly" }).click();
  await expect(field).toContainText("€4.99 / month");
  await region.getByRole("radio", { name: "UK £" }).click();
  await expect(field).toContainText("£4.49 / month");
  await expect(offline).toContainText("£69 once");
  await region.getByRole("radio", { name: "Japan ¥" }).click();
  await expect(field).toContainText("¥800 / month");
  await expect(offline).toContainText("¥11,800 once");
  await expect(pricing.getByRole("button", { name: "Start with Field" })).toBeDisabled();
  await expect(pricing.getByRole("button", { name: "Buy Offline" })).toBeDisabled();
  await expect(pricing.getByRole("link", { name: "Try Field+ free for 14 days" })).toHaveAttribute("href", "/");
});

test("FAQ: a question opens its answer, and closes again", async ({ page }) => {
  await page.goto("/welcome#faq");
  const q = page.getByRole("button", { name: "Do I need a garden?" });
  await expect(q).toHaveAttribute("aria-expanded", "false");
  await q.click();
  await expect(q).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("A windowsill or one pot on a balcony is enough.", { exact: false })).toBeVisible();
  await q.click();
  await expect(q).toHaveAttribute("aria-expanded", "false");
});

test("not growing yet: a calendar reminder for the next 1 March, made on the phone", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 11, 9, 0));
  await page.goto("/welcome");
  const day = page.getByLabel("Remind me on");
  await expect(day).toHaveValue("2027-03-01");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Add to my calendar" }).click()]);
  expect(file.suggestedFilename()).toBe("uchibatake-reminder.ics");
  const text = await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString());
  expect(text).toContain("DTSTART;VALUE=DATE:20270301");
  expect(text).toContain("DTEND;VALUE=DATE:20270302");
});

test("the demo link opens Sam & Rosie's field in the app", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 23, 9, 0));
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Look around a family's field" }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Exploring Sam & Rosie's field")).toBeVisible();
});

test("without an analytics key nothing asks to count, and nothing is sent", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/ingest")) sent.push(r.url());
  });
  await page.goto("/welcome");
  await page.waitForLoadState("networkidle");
  test.skip(await page.getByText("Help improve Uchibatake?").isVisible(), "this build has an analytics key");
  await expect(page.getByText("Help improve Uchibatake?")).toHaveCount(0);
  expect(sent).toEqual([]);
});

test("local-first: the page credits Ink & Switch's essay, with a link", async ({ page }) => {
  await page.goto("/welcome");
  const essay = page.getByRole("link", { name: "Local-first software: You own your data, in spite of the cloud" });
  await expect(essay).toHaveAttribute("href", "https://www.inkandswitch.com/essay/local-first/");
  await expect(essay).toHaveAttribute("rel", /noopener/);
  await expect(page.getByText(/We built it this way after Ink & Switch/)).toBeAttached();
});
