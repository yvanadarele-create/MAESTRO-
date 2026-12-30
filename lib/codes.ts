import "server-only";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { allow, pool } from "./db";
import { trySendEmail } from "./email";
import { env } from "./env";

const MINUTES = 15;
const key = (email: string) => `signup-code:${email}`;
const seal = (email: string, code: string) => createHmac("sha256", env.authSecret).update(`${key(email)}:${code}`).digest("hex");

/** Emails a 6-digit code. Someone who already has an account is told so by email, so the page never reveals it. */
export async function emailSignupCode(email: string): Promise<"sent" | "failed" | "too-many"> {
  if (!(await allow(`send-code:${email}`, 5, 3600))) return "too-many";
  const { rowCount: known } = await pool.query('select 1 from "user" where email = $1', [email]);
  if (known) {
    return (await trySendEmail({ to: email, subject: "You already have a MAESTRO account", lines: ["Someone, probably you, tried to create a MAESTRO account with this address. You already have one, so sign in instead.", "If you forgot your password, choose “Forgot your password?” on the sign-in page."], link: { label: "Sign in", url: `${env.appUrl}/signin` } })) ? "sent" : "failed";
  }
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  await pool.query("delete from verification where identifier = $1", [key(email)]);
  await pool.query(`insert into verification (id, identifier, value, "expiresAt") values ($1, $2, $3, now() + make_interval(mins => $4))`, [randomUUID(), key(email), seal(email, code), MINUTES]);
  return (await trySendEmail({ to: email, subject: `${code} is your MAESTRO code`, lines: [`Use this code to create your account. It works for ${MINUTES} minutes.`, "If you didn't ask for it, ignore this email."], code })) ? "sent" : "failed";
}

/** A code allows 5 tries. */
export async function signupCodeOk(email: string, code: string): Promise<boolean> {
  const { rows } = await pool.query('select id, value from verification where identifier = $1 and "expiresAt" > now()', [key(email)]);
  if (!rows[0] || !(await allow(`try-code:${rows[0].id}`, 5, 3600))) return false;
  return rows[0].value === seal(email, code.replace(/\s/g, ""));
}

export const spendSignupCode = (email: string) => pool.query("delete from verification where identifier = $1", [key(email)]);
