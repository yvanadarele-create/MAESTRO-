"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { acceptInvite, codeAccepted, createCompany, createInvite, findInvite } from "@/lib/accounts";
import { record } from "@/lib/activity";
import { auth } from "@/lib/auth";
import { deleteConversation } from "@/lib/conversations";
import { allow, asMember, pool } from "@/lib/db";
import { deleteDocument, setVisibility } from "@/lib/documents";
import { env } from "@/lib/env";
import { clientIp, getMember, getUser, isAdmin, type Member } from "@/lib/session";

export type FormState = { error?: string; ok?: string; link?: string; values?: Record<string, string> };

const TOO_MANY = "Too many attempts. Wait 15 minutes and try again.";
const SIGNED_OUT: FormState = { error: "Your session has ended. Sign in again." };
const email = z.email("Enter a valid email address.").trim().toLowerCase().max(200);
const personName = z.string().trim().min(1, "Enter your name.").max(100);
const companyName = z.string().trim().min(1, "Enter your company's name.").max(120);

/** Hands back what was typed, so nobody has to fill the form in again. Passwords are never sent back. */
function kept(form: FormData, error: string): FormState {
  const values: Record<string, string> = {};
  for (const [key, value] of form) {
    if (typeof value === "string" && !key.startsWith("$") && key !== "password" && key !== "current") values[key] = value;
  }
  return { error, values };
}

function parse<T extends z.ZodType>(schema: T, form: FormData): { data: z.infer<T> } | { error: FormState } {
  const result = schema.safeParse(Object.fromEntries(form));
  return result.success ? { data: result.data } : { error: kept(form, result.error.issues[0].message) };
}

/** Limited across everyone, because a guesser can pretend to come from many addresses. */
const codeOk = async (code = "") => (env.signup.mode !== "code" || (await allow("signup-code", 200, 3600))) && codeAccepted(code);

export async function requestAccess(_: FormState, form: FormData): Promise<FormState> {
  // People never see this field; automated senders fill it in.
  if (form.get("website")) return { ok: "Thank you. We'll be in touch by email." };
  const p = parse(z.object({ name: personName, email, company: companyName, need: z.string().trim().max(1000) }), form);
  if (!("data" in p)) return p.error;
  if (!(await allow(`access:${await clientIp()}`, 5, 3600))) return kept(form, "Too many requests from this network. Try again in an hour.");
  const d = p.data;
  await pool.query("insert into early_access (email, name, company, need) values ($1, $2, $3, $4) on conflict (email) do nothing", [d.email, d.name, d.company, d.need]);
  return { ok: "Thank you. We'll be in touch by email." };
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const p = parse(z.object({ email, password: z.string().min(1, "Enter your password.").max(128), next: z.string().optional() }), form);
  if (!("data" in p)) return p.error;
  const { email: address, password, next } = p.data;
  if (!(await allow(`signin:${address}`, 10, 900)) || !(await allow(`signin-ip:${await clientIp()}`, 50, 900))) return kept(form, TOO_MANY);
  try {
    await auth.api.signInEmail({ body: { email: address, password }, headers: await headers() });
  } catch (err) {
    if (err instanceof APIError && err.statusCode < 500) return kept(form, "The email or password is wrong.");
    throw err;
  }
  // Only the invitation page is a valid return address, so the form can't send people to another site.
  redirect(next && /^\/join\/[\w-]+$/.test(next) ? next : "/app");
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const p = parse(
    z.object({
      name: personName, email, invite: z.string().optional(), code: z.string().max(200).optional(),
      company: z.string().trim().max(120).optional(),
      password: z.string().min(10, "Use at least 10 characters for the password.").max(128, "Use at most 128 characters for the password."),
    }),
    form,
  );
  if (!("data" in p)) return p.error;
  const d = p.data;
  if (!(await allow(`signup:${await clientIp()}`, 10, 3600))) return kept(form, TOO_MANY);

  if (d.invite) {
    const invite = await findInvite(d.invite);
    if (!invite) return kept(form, "This invitation has expired or was already used. Ask for a new one.");
    if (invite.email !== d.email) return kept(form, `This invitation is for ${invite.email}. Use that address.`);
  } else {
    if (!(await codeOk(d.code))) return kept(form, "This early-access code isn't valid.");
    if (!d.company) return kept(form, "Enter your company's name.");
  }

  let user;
  try {
    ({ user } = await auth.api.signUpEmail({ body: { name: d.name, email: d.email, password: d.password }, headers: await headers() }));
  } catch (err) {
    if (err instanceof APIError && err.statusCode === 422) return kept(form, "An account with this email already exists. Sign in instead.");
    throw err;
  }
  if (d.invite) await acceptInvite(d.invite, user);
  else await createCompany(user.id, d.company!);
  redirect("/app");
}

/** For someone who has an account but belongs to no company. */
export async function startCompany(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGNED_OUT;
  if (await getMember()) redirect("/app");
  const p = parse(z.object({ company: companyName, code: z.string().max(200).optional() }), form);
  if (!("data" in p)) return p.error;
  if (!(await allow(`signup:${await clientIp()}`, 10, 3600))) return kept(form, TOO_MANY);
  if (!(await codeOk(p.data.code))) return kept(form, "This early-access code isn't valid.");
  await createCompany(user.id, p.data.company);
  redirect("/app");
}

export async function joinCompany(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGNED_OUT;
  if (await getMember()) return { error: "This account already belongs to a company." };
  if (!(await acceptInvite(String(form.get("invite")), user))) return { error: "This invitation has expired, was already used, or is for another email address." };
  redirect("/app");
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const member = await getMember();
  if (!member) return SIGNED_OUT;
  const p = parse(z.object({ current: z.string().min(1, "Enter your current password.").max(128), password: z.string().min(10, "Use at least 10 characters for the new password.").max(128) }), form);
  if (!("data" in p)) return p.error;
  if (!(await allow(`signin:${member.email}`, 10, 900))) return { error: TOO_MANY };
  try {
    await auth.api.changePassword({ body: { currentPassword: p.data.current, newPassword: p.data.password, revokeOtherSessions: true }, headers: await headers() });
  } catch (err) {
    if (err instanceof APIError && err.statusCode < 500) return { error: "The current password is wrong." };
    throw err;
  }
  return { ok: "Password changed. Other devices have been signed out." };
}

async function admin(): Promise<Member | null> {
  const member = await getMember();
  return member && isAdmin(member) ? member : null;
}
const NOT_ADMIN: FormState = { error: "Only owners and admins can do this." };

export async function saveCompany(_: FormState, form: FormData): Promise<FormState> {
  const member = await admin();
  if (!member) return NOT_ADMIN;
  const p = parse(z.object({ name: companyName, industry: z.string().trim().max(120), about: z.string().trim().max(2000, "Keep the description under 2,000 characters.") }), form);
  if (!("data" in p)) return p.error;
  await asMember(member, async (db) => {
    await db.query("update organization set name = $2, industry = $3, about = $4 where id = $1", [member.orgId, p.data.name, p.data.industry, p.data.about]);
    await record(db, member, "company.updated");
  });
  refresh();
  return { ok: "Saved." };
}

export async function invite(_: FormState, form: FormData): Promise<FormState> {
  const member = await admin();
  if (!member) return NOT_ADMIN;
  const p = parse(z.object({ email, role: z.enum(["admin", "member"]) }), form);
  if (!("data" in p)) return p.error;
  if (p.data.role === "admin" && member.role !== "owner") return kept(form, "Only the owner can invite admins.");
  if (!(await allow(`invite:${member.orgId}`, 50, 86_400))) return kept(form, "Your company has reached today's invitation limit.");
  const token = await createInvite(member, p.data.email, p.data.role);
  refresh();
  return { ok: `Send this link to ${p.data.email}. It works once, for 7 days, and is only shown now.`, link: `${env.appUrl}/join/${token}` };
}

export async function revokeInvite(id: string) {
  const member = await admin();
  if (!member || !z.uuid().safeParse(id).success) return;
  await asMember(member, async (db) => {
    const { rows } = await db.query("delete from invitation where id = $1 returning email", [id]);
    if (rows[0]) await record(db, member, "invite.revoked", rows[0].email);
  });
  refresh();
}

/** Roles are the owner's decision alone. The owner's own role can't be changed here. */
export async function setRole(userId: string, role: string) {
  const member = await getMember();
  const next = z.enum(["admin", "member"]).safeParse(role);
  if (member?.role !== "owner" || !next.success) return;
  await asMember(member, async (db) => {
    const { rows } = await db.query(
      `update membership m set role = $2 from "user" u where m.user_id = $1 and u.id = m.user_id and m.org_id = $3 and m.role <> 'owner' returning u.name`,
      [userId, next.data, member.orgId],
    );
    if (rows[0]) await record(db, member, "member.role", `${rows[0].name} is now ${next.data === "admin" ? "an admin" : "a member"}`);
  });
  refresh();
}

export async function removeMember(userId: string) {
  const member = await admin();
  if (!member || userId === member.userId) return;
  await asMember(member, async (db) => {
    const { rows } = await db.query(
      `delete from membership m using "user" u where m.user_id = $1 and u.id = m.user_id and m.org_id = $2 and (m.role = 'member' or ($3 and m.role = 'admin')) returning u.name`,
      [userId, member.orgId, member.role === "owner"],
    );
    if (rows[0]) await record(db, member, "member.removed", rows[0].name);
  });
  refresh();
}

export async function removeDocument(id: string): Promise<string | null> {
  const member = await getMember();
  if (!member || !z.uuid().safeParse(id).success) return "Your session has ended. Sign in again.";
  const done = await deleteDocument(member, id);
  refresh();
  return done ? null : "Only the person who added this file, or an admin, can delete it.";
}

export async function shareDocument(id: string, visibility: string): Promise<string | null> {
  const member = await getMember();
  const next = z.enum(["company", "admins", "private"]).safeParse(visibility);
  if (!member || !next.success || !z.uuid().safeParse(id).success) return "Your session has ended. Sign in again.";
  const done = await setVisibility(member, id, next.data);
  refresh();
  return done ? null : "You can't change who sees this file.";
}

export async function removeConversation(id: string) {
  const member = await getMember();
  if (!member || !z.uuid().safeParse(id).success) return;
  await deleteConversation(member, id);
  revalidatePath("/app", "layout"); // the list of chats sits in the shared layout
  redirect("/app");
}
