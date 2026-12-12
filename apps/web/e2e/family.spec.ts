import { expect, test, type Browser, type Page } from "@playwright/test";
import { DESIGN_DAY, openDemo } from "./helpers";

// Two "phones" in one test run connect over WebRTC on this machine. Real local addresses (Chrome
// hides them behind mDNS names a test machine may not resolve), and loopback allowed (a test
// browser may not be let onto the machine's own Wi-Fi address, as on macOS).
test.use({ launchOptions: { args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection"] } });

/** A phone that has brought Sam & Rosie's field over from an export (a guest field, no account). */
async function phoneWithField(browser: Browser, zip: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.clock.setFixedTime(DESIGN_DAY);
  await page.goto("/");
  await page.getByRole("button", { name: "Explore without an account" }).click();
  await page.getByRole("button", { name: "Start my own field" }).click();
  await page.getByLabel("Bring your field").setInputFiles(zip);
  await expect(page.getByRole("heading", { name: "Late autumn · first frosts" })).toBeVisible({ timeout: 15000 });
  await closeSignInNudge(page);
  return page;
}

/** Where sign-in is set up, a guest with plants is offered it once ("Keep your field with you"); not today. */
async function closeSignInNudge(page: Page) {
  const nudge = page.getByRole("dialog", { name: "Keep your field with you" });
  if (await nudge.isVisible({ timeout: 2000 }).catch(() => false)) await page.keyboard.press("Escape");
  await expect(nudge).toBeHidden();
}

/** The code a phone shows (the text behind the QR code, as "Can't scan? Copy the code" gives it). */
const shownCode = (page: Page) => page.getByTestId("code-text").last().inputValue();

async function pasteCode(page: Page, code: string) {
  await page.getByLabel("Or paste a code").fill(code);
  await page.getByRole("button", { name: "Use this code" }).click();
}

test("family phones: a new phone joins by codes, connects at home and gets the whole field", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  await openDemo(page);
  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Export my field/ }).click();
  const zip = info.outputPath("field.zip");
  await (await download).saveAs(zip);

  // Sam's phone has the field and shows its code.
  const sams = await phoneWithField(browser, zip);
  await sams.goto("/settings");
  await closeSignInNudge(sams);
  await expect(sams.getByRole("heading", { name: "Family phones" })).toBeVisible();
  await sams.getByRole("link", { name: "Pair a family phone" }).click();
  await sams.getByRole("button", { name: "Show my code" }).click();
  await expect(sams.getByRole("img", { name: /This phone's code/ })).toBeVisible();
  const pairing = await shownCode(sams);
  expect(pairing).toMatch(/^UCHI-PAIR1\./);

  // Rosie's new phone: nothing on it, joins from its first step.
  const rosies = await (await browser.newContext()).newPage();
  await rosies.clock.setFixedTime(DESIGN_DAY);
  await rosies.goto("/");
  await rosies.getByRole("button", { name: "Explore without an account" }).click();
  await rosies.getByRole("button", { name: "Start my own field" }).click();
  await rosies.getByRole("link", { name: "Join a family phone" }).click();
  await rosies.getByRole("button", { name: "Scan their code" }).click();
  await pasteCode(rosies, pairing);
  await expect(rosies.getByRole("img", { name: /This phone's reply/ })).toBeVisible();
  const reply = await shownCode(rosies);
  expect(reply).toMatch(/^UCHI-REPLY1\./);

  // Sam's phone takes the reply; they connect and catch up.
  await sams.getByRole("button", { name: "Now scan their code" }).click();
  await pasteCode(sams, reply);
  await expect(sams.getByText(/^Caught up with /)).toBeVisible({ timeout: 30000 });
  await expect(rosies.getByText(/^Caught up with /)).toBeVisible({ timeout: 30000 });
  await expect(rosies.getByText(/changes came in/)).toBeVisible();

  // Rosie's phone now holds the family's field.
  await rosies.getByRole("button", { name: "Open the family's field" }).click();
  await expect(rosies.getByRole("heading", { name: "Late autumn · first frosts" })).toBeVisible({ timeout: 15000 });
  await closeSignInNudge(rosies);
  await rosies.goto("/spaces");
  for (const name of ["Back garden", "Back balcony", "Kitchen windowsill"]) await expect(rosies.getByRole("link", { name: new RegExp(`^${name}(?! pond)`) })).toBeVisible();
});

test("family phones: a code that isn't the right one says so", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Explore without an account" }).click();
  await page.getByRole("button", { name: "Start my own field" }).click();
  await page.getByRole("link", { name: "Join a family phone" }).click();
  await page.getByRole("button", { name: "Scan their code" }).click();
  await pasteCode(page, "hello");
  await expect(page.getByText("That isn't the code to start with. Scan the code on the other phone's screen.")).toBeVisible();
});
