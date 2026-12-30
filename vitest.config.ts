import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  resolve: { alias: { "server-only": here("tests/empty.ts"), "@": here(".") } },
  test: {
    include: ["tests/**/*.test.ts"],
    fileParallelism: false, // the files share one database
    globalSetup: "tests/setup.ts",
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://maestro:maestro@localhost:5432/maestro_test", BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-for-tests" },
  },
});
