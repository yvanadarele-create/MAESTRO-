import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { pool } from "./db";
import { env } from "./env";

// Better Auth's HTTP routes are deliberately not mounted: accounts are created only
// through lib/accounts.ts, which checks the early-access code or invitation first.
export const auth = betterAuth({
  database: pool,
  secret: env.authSecret,
  baseURL: env.appUrl,
  emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128 },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  telemetry: { enabled: false },
  plugins: [nextCookies()],
});
