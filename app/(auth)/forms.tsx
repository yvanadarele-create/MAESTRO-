"use client";

import { joinCompany, signIn, signUp, startCompany } from "@/app/actions";
import { Field, Form } from "@/components/form";

const code = (v: Record<string, string>) => <Field label="Early-access code" name="code" required autoComplete="off" defaultValue={v.code} hint="It's in your early-access message from us." />;

export function SignInForm({ next }: { next?: string }) {
  return (
    <Form action={signIn} submit="Sign in" busy="Signing in…">
      {(v) => (
        <>
          {next && <input type="hidden" name="next" value={next} />}
          <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} />
          <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        </>
      )}
    </Form>
  );
}

export function SignUpForm({ needsCode, invite, email }: { needsCode?: boolean; invite?: string; email?: string }) {
  return (
    <Form action={signUp} submit={invite ? "Create account and join" : "Create account"} busy="Creating your account…">
      {(v) => (
        <>
          {invite && <input type="hidden" name="invite" value={invite} />}
          <Field label="Your name" name="name" autoComplete="name" required defaultValue={v.name} />
          {!invite && <Field label="Company" name="company" autoComplete="organization" required defaultValue={v.company} />}
          <Field label="Work email" name="email" type="email" autoComplete="email" required readOnly={Boolean(email)} defaultValue={email ?? v.email} />
          <Field label="Password" name="password" type="password" autoComplete="new-password" required minLength={10} hint="At least 10 characters." />
          {needsCode && code(v)}
        </>
      )}
    </Form>
  );
}

export function CompanyForm({ needsCode }: { needsCode: boolean }) {
  return (
    <Form action={startCompany} submit="Set up a new company" busy="Setting up…">
      {(v) => (
        <>
          <Field label="Company" name="company" autoComplete="organization" required defaultValue={v.company} />
          {needsCode && code(v)}
        </>
      )}
    </Form>
  );
}

export function JoinForm({ invite, company }: { invite: string; company: string }) {
  return <Form action={joinCompany} submit={`Join ${company}`} busy="Joining…">{() => <input type="hidden" name="invite" value={invite} />}</Form>;
}
