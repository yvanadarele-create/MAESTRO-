import { defineConfig } from "@playwright/test";

const env = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://maestro:maestro@localhost:5432/maestro_test",
  BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-for-tests",
  APP_URL: "http://localhost:3100",
  ANTHROPIC_BASE_URL: "http://127.0.0.1:4010",
  ANTHROPIC_API_KEY: "test",
  EARLY_ACCESS_CODE: "opening-night",
};

// Runs the production build against the test database and a stand-in for the AI service.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  globalSetup: "./tests/setup.ts",
  use: { baseURL: env.APP_URL, screenshot: "only-on-failure" },
  webServer: [
    { command: "node tests/fake-anthropic.mjs 4010", port: 4010 },
    { command: "npx next start -p 3100", port: 3100, env, reuseExistingServer: false },
  ],
});
