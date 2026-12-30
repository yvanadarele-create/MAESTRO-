import type { Metadata } from "next";
import { When } from "@/components/when";
import { asMember, type Role } from "@/lib/db";
import { env } from "@/lib/env";
import { isAdmin, requireMember } from "@/lib/session";
import { CompanyProfile, InviteForm, MemberControls, PasswordForm, RevokeInvite } from "./client";

export const metadata: Metadata = { title: "Settings" };

const roles: Record<Role, string> = { owner: "Owner", admin: "Admin", member: "Member" };

export default async function SettingsPage() {
  const member = await requireMember();
  const admin = isAdmin(member);
  const { people, invites } = await asMember(member, async (db) => ({
    people: (await db.query<{ id: string; name: string; email: string; role: Role }>(
      `select u.id, u.name, u.email, m.role from membership m join "user" u on u.id = m.user_id where m.org_id = $1 order by m.created_at`, [member.orgId])).rows,
    invites: (await db.query<{ id: string; email: string; role: Role; expires_at: Date }>("select id, email, role, expires_at from invitation where org_id = $1 and expires_at > now() order by created_at", [member.orgId])).rows,
  }));
  return (
    <div className="page">
      <div className="page-head"><h1>Settings</h1></div>

      <section>
        {admin ? <CompanyProfile org={member.org} /> : <p>You are a member of {member.org.name}. Owners and admins manage the company profile and the team.</p>}
      </section>

      <section className="section">
        <h2>Team</h2>
        <ul className="rows">
          {people.map((p) => (
            <li key={p.id}>
              <div className="what"><strong>{p.name}{p.id === member.userId && " (you)"}</strong><span>{p.email}</span></div>
              <MemberControls id={p.id} name={p.name} role={p.role} label={roles[p.role]}
                canChangeRole={member.role === "owner" && p.role !== "owner"}
                canRemove={admin && p.id !== member.userId && (p.role === "member" || (member.role === "owner" && p.role === "admin"))} />
            </li>
          ))}
          {invites.map((i) => (
            <li key={i.id}>
              <div className="what"><strong>{i.email}</strong><span>Invited as {roles[i.role].toLowerCase()}, link works until <When date={i.expires_at} /></span></div>
              <RevokeInvite id={i.id} email={i.email} />
            </li>
          ))}
        </ul>
      </section>

      {admin && (
        <section className="section">
          <h2>Invite someone</h2>
          <InviteForm canInviteAdmins={member.role === "owner"} emails={env.email.ready} />
        </section>
      )}

      <section className="section">
        <h2>Change your password</h2>
        <PasswordForm />
      </section>
    </div>
  );
}
