import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { pool } from "./db";
import { sendEmail } from "./email";
import { env } from "./env";

// Of Better Auth's HTTP routes, only Google's return address is mounted (app/api/auth/callback/google).
// Everything else goes through app/actions.ts, which adds the limits, codes and bot check. A person who
// arrives through Google still needs an invitation or the early-access code to get into a company.
export const auth = betterAuth({
  database: pool,
  secret: env.authSecret,
  baseURL: env.appUrl,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: ({ user, token }) =>
      sendEmail({
        to: user.email,
        subject: "Choose a new MAESTRO password",
        lines: ["Use this link to choose a new password. It works once, for an hour.", "If you didn't ask for it, ignore this email. Your password stays the same."],
        link: { label: "Choose a new password", url: `${env.appUrl}/reset/${token}` },
      }),
    // The link was emailed, so using it proves the address is theirs.
    onPasswordReset: async ({ user }) => {
      await pool.query('update "user" set "emailVerified" = true where id = $1', [user.id]);
    },
  },
  socialProviders: env.google.ready ? { google: { clientId: env.google.clientId, clientSecret: env.google.clientSecret, prompt: "select_account" } } : {},
  onAPIError: { errorURL: `${env.appUrl}/signin` },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  telemetry: { enabled: false },
  plugins: [nextCookies()],
});
