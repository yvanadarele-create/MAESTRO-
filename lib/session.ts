import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { asMember, asUser, type Who } from "./db";

export type Member = Who & { name: string; email: string; org: { name: string; industry: string; about: string } };

export const getUser = cache(async () => (await auth.api.getSession({ headers: await headers() }))?.user ?? null);

/** Looks the membership up on every request, so removing someone takes effect at once. */
export const getMember = cache(async (): Promise<Member | null> => {
  const user = await getUser();
  if (!user) return null;
  const found = await asUser(user.id, (db) =>
    db.query("select org_id, role from membership where user_id = $1", [user.id]),
  );
  if (!found.rows[0]) return null;
  const who: Who = { orgId: found.rows[0].org_id, userId: user.id, role: found.rows[0].role };
  const org = await asMember(who, (db) => db.query("select name, industry, about from organization where id = $1", [who.orgId]));
  return { ...who, name: user.name, email: user.email, org: org.rows[0] };
});

/** For pages: sends people to the right place instead of failing. */
export async function requireMember(): Promise<Member> {
  const member = await getMember();
  if (member) return member;
  redirect((await getUser()) ? "/welcome" : "/signin");
}

export const isAdmin = (who: Who) => who.role !== "member";

/** Takes only a header the host sets itself, because visitors can fake the others. Render's sites sit behind Cloudflare. */
export async function clientIp() {
  const h = await headers();
  if (process.env.VERCEL) return h.get("x-real-ip") || "unknown";
  return h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

/** Route handlers get no automatic cross-site check, unlike server actions. */
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return Boolean(origin && host && URL.canParse(origin) && new URL(origin).host === host);
}
