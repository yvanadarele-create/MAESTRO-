import { defineConfig } from "@playwright/test";

const env = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://maestro:maestro@localhost:5432/maestro_test",
  BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-for-tests",
  APP_URL: "http://localhost:3100",
  ANTHROPIC_BASE_URL: "http://127.0.0.1:4010",
  ANTHROPIC_API_KEY: "test",
};

// The same product with email, Google and the bot check switched on.
const full = {
  ...env,
  APP_URL: "http://localhost:3101",
  BREVO_BASE_URL: "http://127.0.0.1:4011",
  BREVO_API_KEY: "test-brevo",
  EMAIL_FROM: "maestro@example.com",
  NOTIFY_EMAIL: "owner@example.com",
  GOOGLE_CLIENT_ID: "test-google",
  GOOGLE_CLIENT_SECRET: "test-google-secret",
  GOOGLE_API_KEY: "test-google-key",
  GOOGLE_OAUTH_URL: "http://127.0.0.1:4011/oauth",
  GOOGLE_DRIVE_URL: "http://127.0.0.1:4011",
  APPS_BASE_URL: "http://127.0.0.1:4011",
  TURNSTILE_SITE_KEY: "test-site",
  TURNSTILE_SECRET_KEY: "test-secret",
  TURNSTILE_VERIFY_URL: "http://127.0.0.1:4011/siteverify",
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
    { command: "node tests/fake-services.mjs 4011", url: "http://127.0.0.1:4011/outbox" },
    { command: "npx next start -p 3101", port: 3101, env: full, reuseExistingServer: false },
  ],
});
