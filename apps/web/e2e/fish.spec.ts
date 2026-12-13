import { expect, test } from "@playwright/test";
import { noSideScroll, openDemo, pageErrors } from "./helpers";

test("fish, just looking: from Spaces to the rules, the fish that suit, and winter", async ({ page }) => {
  const errors = pageErrors(page);
  await openDemo(page);
  await page.goto("/spaces");
  // Sam & Rosie keep 8 carp in the back garden pond.
  await expect(page.getByRole("link", { name: /Back garden pond/ })).toContainText("8 common carp");
  await page.getByRole("link", { name: /Back garden pond/ }).click();
  await expect(page.getByRole("heading", { name: "Back garden pond" })).toBeVisible();
  await expect(page.getByText("1,800 litres · 90 cm deep · air pump").first()).toBeVisible();
  // Feeding by the water's temperature: 6° at Ida's last check.
  await page.getByRole("link", { name: /A little food, now and then/ }).click();
  await expect(page.getByRole("heading", { name: "A little food, now and then" })).toBeVisible();
  await expect(page.getByText("The water was 6° at the last check")).toBeVisible();
  await noSideScroll(page);
  await page.goto("/spaces/demo-pond/fish-care");
  await expect(page.getByRole("heading", { name: "Looking after them" })).toBeVisible();
  await expect(page.getByText("Gasping at the surface")).toBeVisible();
  await noSideScroll(page);
  // One went to a new home: the count follows.
  await page.goto("/spaces/demo-pond/fish-end");
  await page.getByText("They went to a new home").click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Back garden pond" })).toBeVisible();
  await expect(page.getByText("7 common carp")).toBeVisible();
  await expect(page.getByText("The last check looked fine.")).toBeVisible();
  // Taking two for the table: what to have ready, four steps, then the count and the first 収.
  await page.getByRole("link", { name: /Taking fish for the table/ }).click();
  await expect(page.getByRole("heading", { name: "Taking fish for the table" })).toBeVisible();
  await expect(page.getByText(/Never leave a fish to die out of water/)).toBeVisible();
  await noSideScroll(page);
  await page.getByRole("button", { name: "Show me how" }).click();
  for (let k = 0; k < 3; k++) await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: "It's done" }).click();
  await page.getByRole("textbox", { name: "How many" }).fill("2");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Your first fish from the pond" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("5 common carp")).toBeVisible();
  await page.goto("/spaces");
  await page.getByRole("link", { name: /Fish, alongside the plants/ }).click();
  await expect(page.getByRole("heading", { name: "Fish, alongside the plants" })).toBeVisible();
  // No meals-a-year promise: there's no source for it.
  await expect(page.getByText(/meals a year/)).toHaveCount(0);
  await noSideScroll(page);

  await page.getByRole("link", { name: "First, check the rules here" }).click();
  await expect(page.getByRole("heading", { name: "Is it allowed where you live?" })).toBeVisible();
  await expect(page.getByText(/Pond loach was added in 2025/)).toBeVisible();
  await expect(page.getByRole("link", { name: /EU Implementing Regulation 2025\/1422/ })).toBeVisible();
  await noSideScroll(page);

  await page.getByRole("link", { name: "That's clear, carry on" }).click();
  await expect(page.getByRole("heading", { name: "Fish that suit where you live" })).toBeVisible();
  await expect(page.getByText("Common carp", { exact: true })).toBeVisible();
  await expect(page.getByText(/Nile tilapia · not for your winter/)).toBeVisible();
  await noSideScroll(page);

  await page.goto("/fish/winter");
  await expect(page.getByRole("heading", { name: "Fish through winter" })).toBeVisible();
  await expect(page.getByRole("listitem", { name: /January: resting|January: slow/ })).toBeVisible();
  await expect(page.getByRole("listitem", { name: "July: feeding and growing" })).toBeVisible();
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test("fish, setting up: add a tub, fill it, check the settling water, bring the fish home", async ({ page }) => {
  const errors = pageErrors(page);
  let day = new Date(2026, 11, 1, 9, 0);
  await page.clock.install({ time: day });
  await openDemo(page);
  await page.goto("/fish/new");
  await page.getByText("Tub", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Deepest point, in cm").fill("50");
  await page.getByRole("button", { name: "Help me work out the litres" }).click();
  await page.getByLabel("Length").fill("100");
  await page.getByLabel("Width").fill("60");
  await page.getByLabel("Depth").fill("50");
  await page.getByRole("button", { name: "Use 300 litres" }).click();
  await expect(page.getByLabel("Litres, about")).toHaveValue("300");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Name").fill("Balcony tub");
  await page.getByRole("button", { name: "Add this water" }).click();

  await expect(page.getByRole("heading", { name: "Balcony tub" })).toBeVisible();
  await expect(page.getByText("No fish here yet. Start by letting the water settle.")).toBeVisible();
  await expect(page.getByText("up to 3")).toBeVisible(); // carp at 5 kg per 1,000 L
  await noSideScroll(page);

  await page.getByRole("link", { name: "Get the water ready" }).click();
  await expect(page.getByRole("heading", { name: "The water is settling" })).toBeVisible();
  await page.getByRole("button", { name: "We filled it today" }).click();
  await expect(page.getByText(/Day 1 of about 25–40/).first()).toBeVisible();
  await page.getByRole("link", { name: "Add a check" }).click();

  await expect(page.getByRole("heading", { name: "Check the water" })).toBeVisible();
  await page.getByLabel("Ammonia in mg/L").fill("4");
  await expect(page.getByText("Too much for the helpers")).toBeVisible();
  await page.getByRole("button", { name: "Save check" }).click();
  await expect(page.getByRole("heading", { name: "The water is settling" })).toBeVisible();
  await expect(page.getByText("Still settling")).toBeVisible();
  await noSideScroll(page);

  // Two good checks, nitrate rising: ready for fish (FAO 589 §5.4).
  for (const [a, n] of [["0.5", "10"], ["0.25", "20"]]) {
    day = new Date(day.getTime() + 3 * 86_400_000);
    await page.clock.setSystemTime(day);
    await page.reload();
    await page.getByRole("link", { name: "Add a check" }).click();
    await page.getByLabel("Ammonia in mg/L").fill(a);
    await page.getByLabel("Nitrite in mg/L").fill("0");
    await page.getByLabel("Nitrate in mg/L").fill(n);
    await page.getByRole("button", { name: "Save check" }).click();
    await expect(page.getByRole("heading", { name: /The water is (settling|ready)/ })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "The water is ready" })).toBeVisible();
  await page.getByRole("link", { name: "Ready for fish" }).click();
  await page.getByRole("button", { name: "Next step" }).click();
  await page.getByRole("button", { name: "Next step" }).click();
  await page.getByRole("button", { name: "They're in" }).click();
  await page.getByText("Common carp").click();
  await page.getByLabel("How many").fill("5");
  await expect(page.getByText(/more than this water can hold/)).toBeVisible();
  await page.getByLabel("How many").fill("3");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("heading", { name: "Your first fish are home" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("3 common carp")).toBeVisible();
  expect(errors).toEqual([]);
});
