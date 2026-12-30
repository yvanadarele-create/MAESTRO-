import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { record } from "./activity";
import { asMember, withInvite, type Role, type Who } from "./db";
import { env } from "./env";

const sha256 = (value: string) => createHash("sha256").update(value).digest();
export const hashToken = (token: string) => sha256(token).toString("hex");

export function codeAccepted(given: string): boolean {
  const gate = env.signup;
  if (gate.mode === "open") return true;
  if (gate.mode === "closed") return false;
  return timingSafeEqual(sha256(given.trim()), sha256(gate.code));
}

export async function createCompany(userId: string, name: string): Promise<Who> {
  const who: Who = { orgId: randomUUID(), userId, role: "owner" };
  await asMember(who, async (db) => {
    await db.query("insert into organization (id, name) values ($1, $2)", [who.orgId, name]);
    await db.query("insert into membership (org_id, user_id, role) values ($1, $2, 'owner')", [who.orgId, userId]);
    await record(db, who, "company.created", name);
  });
  return who;
}

/** Returns the secret for the link. Only its hash is stored, so it can't be shown again. */
export async function createInvite(who: Who, email: string, role: "admin" | "member"): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await asMember(who, async (db) => {
    await db.query(
      `insert into invitation (org_id, email, role, token_hash, expires_at) values ($1, $2, $3, $4, now() + interval '7 days')
       on conflict (org_id, email) do update set role = excluded.role, token_hash = excluded.token_hash, expires_at = excluded.expires_at`,
      [who.orgId, email.toLowerCase(), role, hashToken(token)],
    );
    await record(db, who, "member.invited", email);
  });
  return token;
}

export type Invite = { orgId: string; email: string; role: Role };

export async function findInvite(token: string): Promise<(Invite & { company: string }) | null> {
  const invite = await withInvite(hashToken(token), async (db) => {
    const { rows } = await db.query("select org_id, email, role from invitation where token_hash = $1 and expires_at > now()", [hashToken(token)]);
    return rows[0] ? { orgId: rows[0].org_id, email: rows[0].email, role: rows[0].role } : null;
  });
  if (!invite) return null;
  const company = await asMember({ orgId: invite.orgId, userId: "", role: "member" }, (db) =>
    db.query("select name from organization where id = $1", [invite.orgId]),
  );
  return { ...invite, company: company.rows[0].name };
}

/** Uses the invitation up. Returns false if it is spent, expired or meant for another address. */
export async function acceptInvite(token: string, user: { id: string; email: string }): Promise<boolean> {
  return withInvite(hashToken(token), async (db) => {
    const { rows } = await db.query(
      "delete from invitation where token_hash = $1 and expires_at > now() and email = $2 returning org_id, role",
      [hashToken(token), user.email.toLowerCase()],
    );
    if (!rows[0]) return false;
    const who: Who = { orgId: rows[0].org_id, userId: user.id, role: rows[0].role };
    // Same transaction, now acting inside the company the invitation named.
    await db.query("select set_config('app.org_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', $3, true)", [who.orgId, who.userId, who.role]);
    await db.query("insert into membership (org_id, user_id, role) values ($1, $2, $3)", [who.orgId, who.userId, who.role]);
    await record(db, who, "member.joined", user.email);
    return true;
  });
}
