import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.e2e.config.ts";

export default defineConfig({
  ...base,
  projects: [
    {
      name: "firefox",
      testIgnore: "**/*.touch.spec.ts",
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "webkit",
      testIgnore: "**/*.touch.spec.ts",
      use: { ...devices["Desktop Safari"] },
    },
  ],
});
