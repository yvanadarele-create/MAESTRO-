import { execFileSync } from "node:child_process";
import pg from "pg";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://maestro:maestro@localhost:5432/maestro_test";
  if (!new URL(url).pathname.endsWith("_test")) throw new Error("The tests erase their database, so its name must end in _test.");
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  await db.query("drop schema public cascade; create schema public");
  await db.end();
  execFileSync("node", ["scripts/migrate.mjs", url]);
}
