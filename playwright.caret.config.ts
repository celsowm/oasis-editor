import { defineConfig, devices } from "@playwright/test";

/** Cross-engine caret lifecycle and IME qualification. */
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: ["**/caret-lifecycle.spec.ts", "**/ime-composition.spec.ts"],
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: "http://127.0.0.1:4201/oasis-editor/",
    trace: "retain-on-failure",
  },
  webServer: {
    command:
      "node ./node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4201 --strictPort --base /oasis-editor/",
    url: "http://127.0.0.1:4201/oasis-editor/",
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
