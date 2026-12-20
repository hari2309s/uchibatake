// The welcome page's app flows (public/welcome), recorded from the real app: Sam & Rosie's demo field on
// the tests' design day, a phone screen (390×844 at 2×), in light and in dark. For each flow:
//   <name>-<scheme>.mp4        the flow, a few calm seconds (the welcome page plays it once, when seen)
//   <name>-<scheme>-start.jpg  its first frame (shown until it plays)
//   <name>-<scheme>.jpg        its last frame (the still: reduced motion, or no script)
// Taps show as a soft ink ring where the finger landed, so the flow can be followed.
// Needs ffmpeg (brew install ffmpeg). Run against a production server of the current code:
//   pnpm build && pnpm start --port 3125      (in apps/web, in another terminal)
//   pnpm welcome:shots
import { chromium } from "@playwright/test";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const BASE = process.env.BASE ?? "http://localhost:3125";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../public/welcome");
// The tests' design day (e2e/helpers.ts): late autumn, first frosts, the demo's jobs and notices.
const DAY = new Date(2026, 10, 23, 9, 0);
const pause = (page, ms) => page.waitForTimeout(ms);

/** Taps a (visually hidden) checkbox's label, then waits for the app to have saved it as ticked. */
async function tick(page, name) {
  const box = page.getByRole("checkbox", { name });
  await box.locator("xpath=ancestor::label[1]").click();
  await page.waitForFunction((el) => el.checked, await box.elementHandle());
}

/** Scrolls smoothly, as a thumb would, and waits for it to settle. */
async function glide(page, fn, arg) {
  await page.evaluate(fn, arg);
  await pause(page, 900);
}

/** [name, address, a heading to wait for, the flow] */
const FLOWS = [
  // The kale is in its picking season: log a harvest, and the 収 stamp comes down.
  [
    "kale",
    "/plants/demo-kale",
    "Kale by the door",
    async (page) => {
      await pause(page, 1400);
      const log = page.getByRole("button", { name: "Log a harvest" });
      await log.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
      await pause(page, 1400);
      await log.click();
      await page.getByRole("button", { name: "Save harvest" }).waitFor();
      await pause(page, 1100);
      const more = page.getByRole("group", { name: "How much, in grams" }).getByRole("button", { name: "More" });
      await more.click();
      await pause(page, 450);
      await more.click();
      await pause(page, 900);
      await page.getByRole("button", { name: "Save harvest" }).click();
      await page.getByRole("img", { name: "Harvest logged" }).waitFor();
      await pause(page, 2600);
    },
  ],
  // Fleur's own view: she presses her boxes, and her 済 seals stamp in.
  [
    "fleur",
    "/kid/demo-fleur",
    "Hi, Fleur",
    async (page) => {
      await pause(page, 1500);
      await tick(page, /thermometer: done$/);
      await pause(page, 1600);
      await tick(page, /feeds the fish: done$/);
      await pause(page, 2200);
    },
  ],
  // Holes in the kale's leaves, read from what you see (no photo, no AI): the answer from the curated list.
  [
    "check",
    "/plants/demo-kale/check",
    "Something looks wrong?",
    async (page) => {
      await pause(page, 1300);
      await tick(page, "Holes in leaves");
      await pause(page, 700);
      // A glide down to the button, as a thumb would (a click alone would jump the page there).
      const look = page.getByRole("button", { name: "Look at it" });
      await look.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
      await pause(page, 1100);
      await look.click();
      await page.getByRole("region", { name: "Most likely" }).waitFor();
      await pause(page, 700);
      await glide(page, () => {
        const top = [...document.querySelectorAll("h1,h2")].find((h) => /what it might be/.test(h.textContent ?? ""));
        if (top) window.scrollTo({ top: top.getBoundingClientRect().top + window.scrollY - 130, behavior: "smooth" });
      });
      await pause(page, 2600);
    },
  ],
];

/** A soft ink ring where each tap lands (pointer events from the clicks), fading as it widens. */
function showTaps() {
  addEventListener(
    "pointerdown",
    (e) => {
      const ring = document.createElement("div");
      ring.setAttribute("aria-hidden", "true");
      Object.assign(ring.style, { position: "fixed", left: `${e.clientX - 22}px`, top: `${e.clientY - 22}px`, width: "44px", height: "44px", borderRadius: "50%", border: "2px solid var(--ink)", background: "color-mix(in srgb, var(--ink) 12%, transparent)", pointerEvents: "none", zIndex: "2147483647" });
      document.body.append(ring);
      ring.animate([{ transform: "scale(.55)", opacity: 0.85 }, { transform: "scale(1.35)", opacity: 0 }], { duration: 650, easing: "cubic-bezier(.2,.7,.3,1)" }).finished.then(() => ring.remove());
    },
    true
  );
}

/** Records the page while `flow` runs: the browser's own frames (sharp, unlike its video), each with its time. */
async function record(page, flow) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  // Timed by arrival, on the same clock as the flow's start and end (the browser's own frame times aren't).
  cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
    frames.push({ data, at: Date.now() / 1000 });
    void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
  const start = Date.now() / 1000;
  await flow(page);
  const end = Date.now() / 1000;
  await cdp.send("Page.stopScreencast");
  // Frames still arriving after the flow ended would only stretch its last moment.
  return { frames: frames.filter((f) => f.at <= end), start, end };
}

/** Frames (shown from their time until the next) → a 30 fps H.264 video, 600 px wide, and its first and last frames. */
async function encode({ frames, start, end }, name) {
  const dir = await mkdtemp(join(tmpdir(), "welcome-flow-"));
  try {
    // An exact 30 fps sequence: at each tick, the frame on screen then (the first screen from the moment
    // recording began, as no frame comes until something repaints). The flow keeps its real pace.
    const count = Math.round((end - start) * 30);
    let k = 0;
    for (let n = 0; n < count; n++) {
      const t = start + n / 30;
      while (k + 1 < frames.length && frames[k + 1].at <= t) k++;
      await writeFile(join(dir, `${String(n).padStart(5, "0")}.jpg`), Buffer.from(frames[k].data, "base64"));
    }
    const last = join(dir, `${String(count - 1).padStart(5, "0")}.jpg`);
    const scale = "scale=600:-2:flags=lanczos";
    await run("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "30", "-i", join(dir, "%05d.jpg"), "-vf", scale, "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", join(OUT, `${name}.mp4`)]);
    // The stills at 2× of the page's 300 px (as the screenshots were), from the sharp frames themselves.
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(dir, "00000.jpg"), "-vf", scale, "-q:v", "3", join(OUT, `${name}-start.jpg`)]);
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", last, "-vf", scale, "-q:v", "3", join(OUT, `${name}.jpg`)]);
    return (end - start).toFixed(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const scheme of ["light", "dark"]) {
    for (const [name, path, heading, flow] of FLOWS) {
      // A fresh demo for each flow, so each starts as the story does (nothing logged, nothing stamped).
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: "no-preference" });
      // No analytics question over the screen.
      await context.addInitScript(() => localStorage.setItem("uchibatake-analytics", "no"));
      await context.addInitScript(showTaps);
      const page = await context.newPage();
      await page.clock.setFixedTime(DAY);
      await page.goto(`${BASE}/`);
      await page.getByRole("button", { name: "Explore without an account" }).click();
      await page.getByRole("button", { name: "Look around a family's field" }).click();
      await page.getByRole("heading", { name: "Late autumn · first frosts" }).waitFor();
      await page.goto(`${BASE}${path}`);
      await page.getByRole("heading", { name: heading }).first().waitFor();
      await page.waitForLoadState("networkidle");
      // The demo's own strip ("Exploring Sam & Rosie's field") isn't part of the app a family sees.
      await page.evaluate(() => {
        for (const s of document.querySelectorAll("span")) if (/^Exploring /.test(s.textContent ?? "")) s.parentElement?.style.setProperty("display", "none");
      });
      // Fonts in, and the screen's own drawing-in done, before the flow starts.
      await page.evaluate(() => document.fonts.ready);
      await pause(page, 2200);
      const seconds = await encode(await record(page, flow), `${name}-${scheme}`);
      console.log(`${name}-${scheme}: ${seconds} s`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
