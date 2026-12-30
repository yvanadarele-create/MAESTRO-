// Applies migrations/*.sql in order, each once, each in its own transaction.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { databaseUrl, ordinaryRole } from "../lib/database-url.mjs";

// Neon's pooled address drops the lock below, so its direct address goes first.
const given = process.argv[2] ?? (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL);
if (!given) throw new Error("Set DATABASE_URL first.");
const url = databaseUrl(given);
const role = ordinaryRole();
if (role) {
  const owner = new pg.Client({ connectionString: given });
  await owner.connect();
  try {
    const { rows } = await owner.query("select 1 from pg_roles where rolname = $1", [role.name]);
    const name = owner.escapeIdentifier(role.name);
    await owner.query(`${rows.length ? "alter" : "create"} role ${name} login password ${owner.escapeLiteral(role.password)}`);
    await owner.query(`grant usage, create on schema public to ${name}`);
  } finally {
    await owner.end();
  }
}
const dir = new URL("../migrations/", import.meta.url);
const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  // Two deploys running at once must not both apply the same file.
  await db.query("select pg_advisory_lock(727001)");
  await db.query("create table if not exists migration (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await db.query("select name from migration")).rows.map((r) => r.name));
  for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(name)) continue;
    await db.query("begin");
    try {
      await db.query(await readFile(new URL(name, dir), "utf8"));
      await db.query("insert into migration (name) values ($1)", [name]);
      await db.query("commit");
      console.log(`Applied ${name}`);
    } catch (err) {
      await db.query("rollback");
      throw err;
    }
  }
} finally {
  await db.end();
}
