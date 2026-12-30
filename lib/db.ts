import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";
import { env } from "./env";

// Kept on globalThis so that hot reload in development does not open a new pool each time.
const g = globalThis as unknown as { maestroPool?: pg.Pool; maestroRoleOk?: Promise<void> };
export const pool = (g.maestroPool ??= new pg.Pool({ connectionString: env.databaseUrl, max: 10 }));
attachDatabasePool(pool); // On Vercel, closes idle connections before the server is paused.
pool.on("error", (err) => console.error("Idle database connection failed", err.message));

export type Role = "owner" | "admin" | "member";
export type Who = { orgId: string; userId: string; role: Role };
export type Db = pg.PoolClient;

/** Company separation relies on row-level security, which superusers bypass. */
function assertSafeRole() {
  return (g.maestroRoleOk ??= pool
    .query("select rolsuper or rolbypassrls as unsafe from pg_roles where rolname = current_user")
    .then(({ rows }) => {
      if (rows[0].unsafe) throw new Error("DATABASE_URL uses a role that bypasses row-level security. Use an ordinary role.");
    })
    .catch((err) => {
      g.maestroRoleOk = undefined;
      throw err;
    }));
}

async function withSettings<T>(settings: Record<string, string>, fn: (db: Db) => Promise<T>): Promise<T> {
  await assertSafeRole();
  const db = await pool.connect();
  let broken: Error | undefined;
  try {
    await db.query("begin");
    // The third argument limits each setting to this transaction, so nothing leaks to the next user of the connection.
    for (const [key, value] of Object.entries(settings)) await db.query("select set_config($1, $2, true)", [key, value]);
    const result = await fn(db);
    await db.query("commit");
    return result;
  } catch (err) {
    await db.query("rollback").catch((e: Error) => (broken = e));
    throw err;
  } finally {
    db.release(broken);
  }
}

/** Runs queries as one person in one company. The database hides every row they may not see. */
export function asMember<T>(who: Who, fn: (db: Db) => Promise<T>): Promise<T> {
  return withSettings({ "app.org_id": who.orgId, "app.user_id": who.userId, "app.role": who.role }, fn);
}

/** For the moment after sign-in, when the person is known but the company is not. */
export function asUser<T>(userId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  return withSettings({ "app.user_id": userId }, fn);
}

export function withInvite<T>(tokenHash: string, fn: (db: Db) => Promise<T>): Promise<T> {
  return withSettings({ "app.invite_hash": tokenHash }, fn);
}

/** Counts one use of `key`. Returns false once `limit` is passed within the window. */
export async function allow(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { rows } = await pool.query(
    `insert into rate_limit (key, window_start, count) values ($1, now(), 1)
     on conflict (key) do update set
       count = case when rate_limit.window_start < now() - make_interval(secs => $2) then 1 else rate_limit.count + 1 end,
       window_start = case when rate_limit.window_start < now() - make_interval(secs => $2) then now() else rate_limit.window_start end
     returning count`,
    [key, windowSeconds],
  );
  return rows[0].count <= limit;
}
