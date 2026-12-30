// Shared by the application and scripts/migrate.mjs.
import { createHmac } from "node:crypto";

/** The ordinary role to connect as, when the database's own role would bypass row-level security. */
export function ordinaryRole() {
  const name = process.env.DATABASE_ROLE;
  if (!name) return null;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("DATABASE_ROLE needs BETTER_AUTH_SECRET.");
  return { name, password: createHmac("sha256", secret).update(`database role ${name}`).digest("hex") };
}

/** @param {string} given */
export function databaseUrl(given) {
  const role = ordinaryRole();
  if (!role) return given;
  const url = new URL(given);
  url.username = role.name;
  url.password = role.password;
  return url.href;
}
