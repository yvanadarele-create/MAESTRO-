"use client";

import { useState, useTransition } from "react";
import { changePassword, invite, removeMember, revokeInvite, saveCompany, setRole } from "@/app/actions";
import { Field, Form } from "@/components/form";

const narrow = { maxWidth: "32rem" };

export function CompanyProfile({ org }: { org: { name: string; industry: string; about: string } }) {
  return (
    <div style={narrow}>
      <Form action={saveCompany} submit="Save" busy="Saving…">
        {(v) => (
          <>
            <Field label="Company name" name="name" required maxLength={120} defaultValue={v.name ?? org.name} />
            <Field label="Industry" name="industry" maxLength={120} placeholder="For example, commercial construction" defaultValue={v.industry ?? org.industry} />
            <Field area label="About the company" name="about" maxLength={2000} defaultValue={v.about ?? org.about}
              hint="What you do, where you work, and terms or abbreviations your team uses. MAESTRO reads this before every answer." />
          </>
        )}
      </Form>
    </div>
  );
}

export function InviteForm({ canInviteAdmins, emails }: { canInviteAdmins: boolean; emails: boolean }) {
  return (
    <div style={narrow}>
      <Form action={invite} submit={emails ? "Email invitation" : "Create invitation link"} busy="One moment…">
        {(v) => (
          <>
            <Field label="Email" name="email" type="email" required autoComplete="off" defaultValue={v.email} />
            <div className="field">
              <label htmlFor="role">Role</label>
              <select id="role" name="role" className="input" defaultValue={v.role ?? "member"}>
                <option value="member">Member: chats and adds documents</option>
                {canInviteAdmins && <option value="admin">Admin: also manages the team and restricted documents</option>}
              </select>
            </div>
          </>
        )}
      </Form>
    </div>
  );
}

export function PasswordForm() {
  return (
    <div style={narrow}>
      <Form action={changePassword} submit="Change password" busy="Changing…">
        {() => (
          <>
            <Field label="Current password" name="current" type="password" required autoComplete="current-password" />
            <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters." />
          </>
        )}
      </Form>
    </div>
  );
}

export function MemberControls({ id, name, role, label, canChangeRole, canRemove }: { id: string; name: string; role: string; label: string; canChangeRole: boolean; canRemove: boolean }) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <>
        <span>Remove {name}? They lose access at once.</span>
        <button className="btn small" autoFocus disabled={pending} onClick={() => start(() => removeMember(id))}>Remove</button>
        <button className="btn small quiet" onClick={() => setAsking(false)}>Keep</button>
      </>
    );
  }
  return (
    <>
      {canChangeRole ? (
        <select aria-label={`Role of ${name}`} value={role} disabled={pending} onChange={(e) => { const r = e.target.value; start(() => setRole(id, r)); }}>
          <option value="member">Member</option><option value="admin">Admin</option>
        </select>
      ) : <span className="hint">{label}</span>}
      {canRemove && <button className="btn small quiet" onClick={() => setAsking(true)}>Remove</button>}
    </>
  );
}

export function RevokeInvite({ id, email }: { id: string; email: string }) {
  const [pending, start] = useTransition();
  return <button className="btn small quiet" disabled={pending} aria-label={`Cancel the invitation for ${email}`} onClick={() => start(() => revokeInvite(id))}>Cancel invitation</button>;
}
