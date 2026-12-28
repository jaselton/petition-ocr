import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.mjs",
  workers: 1,
  timeout: 60000,
  use: {
    offline: true,
    viewport: { width: 1440, height: 995 },
    ...(process.env.CHROME ? { channel: "chrome" } : {}),
  },
});
