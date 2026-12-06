import { defineConfig, devices } from "@playwright/test";

/** PF-07 real-browser context-menu evidence; uses a deterministic local provider. */
export default defineConfig({
  testDir: "./tests/proofing/browser",
  testMatch: ["**/*.spec.ts"],
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["json", { outputFile: "test-results/proofing-browser.json" }]],
  use: {
    baseURL: "http://127.0.0.1:4203",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command:
      "node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4203 --strictPort",
    url: "http://127.0.0.1:4203",
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
