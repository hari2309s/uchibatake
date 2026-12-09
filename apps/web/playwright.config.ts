import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests against the production build. Build first (`pnpm build`),
 * then `pnpm test:e2e`. Every flow on a phone (390×844) and on desktop, in light;
 * dark only for what looks different in the dark (the kit, every screen, the landing page,
 * accessibility).
 */
const PORT = 3124;
const DARK = /(kit|screens|landing|a11y)\.spec\.ts$/;
// Accessibility is checked on the phone (light and dark): the colours and names are the same on desktop.
const PHONE_ONLY = /a11y\.spec\.ts$/;

export default defineConfig({
  testDir: "./e2e",
  // Refuses to test an old build: the server below serves whatever was last built.
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI runners have four cores; the one server keeps up with four browsers.
  workers: process.env.CI ? 4 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "phone-light", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium", viewport: { width: 390, height: 844 }, colorScheme: "light" } },
    { name: "phone-dark", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium", viewport: { width: 390, height: 844 }, colorScheme: "dark" }, testMatch: DARK },
    { name: "desktop-light", use: { viewport: { width: 1440, height: 900 }, colorScheme: "light" }, testIgnore: PHONE_ONLY },
    { name: "desktop-dark", use: { viewport: { width: 1440, height: 900 }, colorScheme: "dark" }, testMatch: DARK, testIgnore: PHONE_ONLY },
  ],
  webServer: {
    command: `pnpm start --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    // Always its own server: one left running from before would serve an older build.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
