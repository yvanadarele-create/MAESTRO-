// Applies migrations/*.sql in order, each once, each in its own transaction.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const url = process.argv[2] ?? process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL first.");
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
