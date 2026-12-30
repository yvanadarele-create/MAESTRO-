"use server";

import { isApp } from "@/lib/app-catalog";
import { disconnectApp } from "@/lib/apps";
import { APIError } from "better-auth/api";
import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { acceptInvite, createCompany, createInvite, findInvite } from "@/lib/accounts";
import { record } from "@/lib/activity";
import { auth } from "@/lib/auth";
import { deleteConversation } from "@/lib/conversations";
import { allow, asMember, pool } from "@/lib/db";
import { emailSignupCode, signupCodeOk, spendSignupCode } from "@/lib/codes";
import { deleteDocument, setVisibility, UploadError } from "@/lib/documents";
import { accessToken, consentUrl, disconnect, syncDrive } from "@/lib/drive";
import { trySendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { isHuman } from "@/lib/human";
import { clientIp, getMember, getUser, isAdmin, type Member } from "@/lib/session";

export type FormState = { error?: string; ok?: string; link?: string; step?: "code"; values?: Record<string, string> };

const TOO_MANY = "Too many attempts. Wait 15 minutes and try again.";
const NOT_HUMAN = "The security check didn't finish. Wait a moment and try again.";
const EMAIL_DOWN = "We couldn't send the email. Try again in a few minutes.";
const SIGNED_OUT: FormState = { error: "Your session has ended. Sign in again." };
const email = z.email("Enter a valid email address.").trim().toLowerCase().max(200);
const newPassword = z.string().min(10, "Use at least 10 characters for the password.").max(128, "Use at most 128 characters for the password.");
const personName = z.string().trim().min(1, "Enter your name.").max(100);
const companyName = z.string().trim().min(1, "Enter your company's name.").max(120);

/** Hands back what was typed, so nobody has to fill the form in again. Passwords are never sent back. */
function kept(form: FormData, error: string): FormState {
  const values: Record<string, string> = {};
  for (const [key, value] of form) {
    if (typeof value === "string" && !key.startsWith("$") && !["password", "current", "otp", "cf-turnstile-response"].includes(key)) values[key] = value;
  }
  return { error, values };
}

function parse<T extends z.ZodType>(schema: T, form: FormData): { data: z.infer<T> } | { error: FormState } {
  const result = schema.safeParse(Object.fromEntries(form));
  return result.success ? { data: result.data } : { error: kept(form, result.error.issues[0].message) };
}

export async function requestAccess(_: FormState, form: FormData): Promise<FormState> {
  // People never see this field; automated senders fill it in.
  if (form.get("website")) return { ok: "Thank you. We'll be in touch by email." };
  const p = parse(z.object({ name: personName, email, company: companyName, need: z.string().trim().max(1000) }), form);
  if (!("data" in p)) return p.error;
  if (!(await allow(`access:${await clientIp()}`, 5, 3600))) return kept(form, "Too many requests from this network. Try again in an hour.");
  if (!(await isHuman(form))) return kept(form, NOT_HUMAN);
  const d = p.data;
  await pool.query("insert into early_access (email, name, company, need) values ($1, $2, $3, $4) on conflict (email) do update set need = right(concat_ws(E'\\n\\n', nullif(early_access.need, ''), nullif(excluded.need, '')), 5000)", [d.email, d.name, d.company, d.need]);
  if (env.email.ready && env.email.notify) {
    await trySendEmail({ to: env.email.notify, replyTo: d.email, subject: `Message from ${d.company}`, lines: [`${d.name} at ${d.company} wrote to you from the MAESTRO website.`, `Email: ${d.email}`, d.need || "They left no message."] });
  }
  return { ok: "Thank you. We'll be in touch by email." };
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const p = parse(z.object({ email, password: z.string().min(1, "Enter your password.").max(128), next: z.string().optional() }), form);
  if (!("data" in p)) return p.error;
  const { email: address, password, next } = p.data;
  if (!(await allow(`signin:${address}`, 10, 900)) || !(await allow(`signin-ip:${await clientIp()}`, 50, 900))) return kept(form, TOO_MANY);
  if (!(await isHuman(form))) return kept(form, NOT_HUMAN);
  try {
    await auth.api.signInEmail({ body: { email: address, password }, headers: await headers() });
  } catch (err) {
    if (err instanceof APIError && err.statusCode < 500) return kept(form, "The email or password is wrong.");
    throw err;
  }
  // Only the invitation page is a valid return address, so the form can't send people to another site.
  redirect(safeNext(next));
}

const safeNext = (next: unknown) => (typeof next === "string" && /^\/join\/[\w-]+$/.test(next) ? next : "/app");

export async function signInWithGoogle(form: FormData) {
  if (!env.google.ready) redirect("/signin");
  const { url } = await auth.api.signInSocial({
    body: { provider: "google", callbackURL: safeNext(form.get("next")), errorCallbackURL: "/signin", disableRedirect: true },
    headers: await headers(),
  });
  redirect(url!);
}

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const p = parse(z.object({ email }), form);
  if (!("data" in p)) return p.error;
  if (!env.email.ready) return kept(form, EMAIL_DOWN);
  if (!(await allow(`forgot:${p.data.email}`, 5, 3600)) || !(await allow(`forgot-ip:${await clientIp()}`, 20, 3600))) return kept(form, TOO_MANY);
  if (!(await isHuman(form))) return kept(form, NOT_HUMAN);
  await auth.api.requestPasswordReset({ body: { email: p.data.email } });
  return { ok: `If ${p.data.email} has an account, a link to choose a new password is on its way. Check spam too.` };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const p = parse(z.object({ token: z.string().max(200), password: newPassword }), form);
  if (!("data" in p)) return p.error;
  if (!(await allow(`reset-ip:${await clientIp()}`, 20, 3600))) return { error: TOO_MANY };
  try {
    await auth.api.resetPassword({ body: { token: p.data.token, newPassword: p.data.password } });
  } catch (err) {
    if (err instanceof APIError && err.statusCode < 500) return { error: "This link has expired or was already used. Ask for a new one." };
    throw err;
  }
  redirect("/signin?reset=1");
}

/**
 * With email on, sign-up takes two steps: the address first, then the code we sent to it with the other
 * details. The account is created only once the code is right, so nobody can claim someone else's address.
 */
export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const first = parse(z.object({ email, invite: z.string().optional() }), form);
  if (!("data" in first)) return first.error;
  const { email: address, invite: token } = first.data;
  const verify = env.email.ready;
  const entering = verify && form.has("otp");
  const again = (error: string): FormState => ({ ...kept(form, error), step: entering ? "code" : undefined });
  if (!(await allow(`signup:${await clientIp()}`, 20, 3600))) return again(TOO_MANY);

  if (token) {
    const invite = await findInvite(token);
    if (!invite) return again("This invitation has expired or was already used. Ask for a new one.");
    if (invite.email !== address) return again(`This invitation is for ${invite.email}. Use that address.`);
  }

  if (verify && (!entering || form.has("resend"))) {
    if (!entering && !(await isHuman(form))) return again(NOT_HUMAN);
    const sent = await emailSignupCode(address);
    if (sent !== "sent") return again(sent === "failed" ? EMAIL_DOWN : "We already sent several codes to this address. Wait an hour and try again.");
    return { ...kept(form, ""), step: "code", ok: entering ? "We sent a new code. Only the newest one works." : undefined };
  }
  if (!verify && !(await isHuman(form))) return again(NOT_HUMAN);

  const rest = z.object({ name: personName, company: token ? z.string().optional() : companyName, password: newPassword }).safeParse(Object.fromEntries(form));
  if (!rest.success) return again(rest.error.issues[0].message);
  const d = rest.data;
  if (verify && !(await signupCodeOk(address, String(form.get("otp"))))) return again("That code is wrong or has expired. Check the newest email, or ask for a new code.");

  let user;
  try {
    ({ user } = await auth.api.signUpEmail({ body: { name: d.name, email: address, password: d.password }, headers: await headers() }));
  } catch (err) {
    if (err instanceof APIError && err.statusCode === 422) return again("An account with this email already exists. Sign in instead.");
    throw err;
  }
  if (verify) {
    await pool.query('update "user" set "emailVerified" = true where id = $1', [user.id]);
    await spendSignupCode(address);
  }
  if (token) await acceptInvite(token, user);
  else await createCompany(user.id, d.company!);
  redirect("/app");
}

/** For someone who has an account but belongs to no company. */
export async function startCompany(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGNED_OUT;
  if (await getMember()) redirect("/app");
  const p = parse(z.object({ company: companyName }), form);
  if (!("data" in p)) return p.error;
  if (!(await allow(`signup:${await clientIp()}`, 10, 3600))) return kept(form, TOO_MANY);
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
    if (err instanceof APIError && err.body?.code === "CREDENTIAL_ACCOUNT_NOT_FOUND") return { error: "You sign in with Google, so there is no password yet. To add one, sign out and choose “Forgot your password?”." };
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
  const link = `${env.appUrl}/join/${token}`;
  if (env.email.ready && (await trySendEmail({ to: p.data.email, subject: `Join ${member.org.name} on MAESTRO`, lines: [`${member.name} invited you to join ${member.org.name} on MAESTRO.`, "The link works once, for 7 days."], link: { label: "Accept the invitation", url: link } }))) {
    return { ok: `We emailed the invitation to ${p.data.email}. You can also share this link, which is only shown now.`, link };
  }
  return { ok: `Send this link to ${p.data.email}. It works once, for 7 days, and is only shown now.`, link };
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

export async function connectDrive() {
  if (!(await getMember())) redirect("/signin");
  if (!env.drive.ready) redirect("/app/connections");
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set("drive_state", state, { httpOnly: true, sameSite: "lax", secure: env.appUrl.startsWith("https:"), path: "/api/connections/google", maxAge: 600 });
  redirect(consentUrl(state));
}

export async function disconnectDrive(deleteFiles: boolean) {
  const member = await getMember();
  if (!member) redirect("/signin");
  await disconnect(member, deleteFiles === true);
  refresh();
}

export async function endApp(app: string) {
  const member = await getMember();
  if (!member) redirect("/signin");
  if (isApp(app)) await disconnectApp(member, app);
  refresh();
}

/** What Google's file window needs. The key opens only files this person has already picked, and lasts an hour at most. */
export async function driveWindow(): Promise<{ error: string } | { token: string; apiKey: string; appId: string }> {
  const member = await getMember();
  if (!member || !env.drive.ready) return { error: SIGNED_OUT.error! };
  try {
    return { token: await accessToken(member), apiKey: env.drive.apiKey, appId: env.drive.appId };
  } catch (err) {
    refresh();
    return { error: driveProblem(err) };
  }
}

export async function checkDrive(): Promise<string> {
  const member = await getMember();
  if (!member) return SIGNED_OUT.error!;
  if (!(await allow(`drive-check:${member.userId}`, 10, 3600))) return "You have checked several times this hour. MAESTRO also checks by itself while you use it.";
  try {
    const { updated, problems } = await syncDrive(member, true);
    const news = updated ? `${updated} ${updated === 1 ? "file was" : "files were"} updated.` : "Nothing new to bring in.";
    return problems ? `${news} ${problems} couldn't be updated. The reason is next to each one.` : news;
  } catch (err) {
    return driveProblem(err);
  } finally {
    refresh();
  }
}

function driveProblem(err: unknown): string {
  if (err instanceof UploadError) return err.message;
  console.error("Google Drive failed", err);
  return "Google Drive didn't answer. Try again in a few minutes.";
}
