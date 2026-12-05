import { expect, test } from "@playwright/test";
import { noSideScroll, openDemo, pageErrors } from "./helpers";

/** Every screen of the app, opened in the demo: its heading, no errors, no sideways scroll. */
const SCREENS: [string, string][] = [
  ["/", "Late autumn · first frosts"],
  ["/add", "Add a plant"],
  ["/add/kale/where", "Where, and when?"],
  ["/crops/kale", "Kale"],
  ["/family", "Our family"],
  ["/grow", "A little shelter turns a short season into a long one."],
  ["/grow/setup", "Which space should we shelter?"],
  ["/journal", "Journal"],
  ["/journal/seeds", "Seed box"],
  ["/journal/year", "Our year in the field"],
  ["/kid/demo-noor", "Hi, Noor"],
  ["/plants/demo-kale", "Kale by the door"],
  ["/plants/demo-kale/check", "Something looks wrong?"],
  ["/plants/demo-kale/end", "The kale by the door is done for the year."],
  ["/plants/demo-kale/lost", "The kale by the door didn't make it."],
  ["/plants/demo-kale/timeline", "Kale by the door, so far"],
  ["/profile", "Sam & Rosie's family"],
  ["/recipes", "For the table"],
  ["/recipes/boerenkool-stamppot", "Boerenkool stamppot"],
  ["/reminders", "Reminders"],
  ["/sensors", "Sensors"],
  ["/sensors/new", "What kind of sensor?"],
  ["/settings", "Settings"],
  ["/spaces", "Your spaces"],
  ["/spaces/demo-balcony", "Back balcony"],
  ["/spaces/demo-rack/feed", "Measure the water"],
  ["/spaces/demo-balcony/sheltered", "Your year, sheltered"],
  ["/spaces/demo-greenhouse/winter-salads", "Winter salads under the greenhouse"],
  ["/spaces/new", "What kind of space?"],
  ["/week", "This week's sky"],
  ["/year", "The growing year"],
  ["/privacy", "Privacy"],
  ["/join", "Joining a family's field"],
];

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
