"use client";

import { forgotPassword, joinCompany, resetPassword, signIn, signInWithGoogle, signUp, startCompany } from "@/app/actions";
import { Field, Form } from "@/components/form";

const code = (v: Record<string, string>) => <Field label="Early-access code" name="code" required autoComplete="off" defaultValue={v.code} hint="We give this code to each company we invite. It isn't sent automatically." />;

export function GoogleButton({ next }: { next?: string }) {
  return (
    <form action={signInWithGoogle} className="google">
      {next && <input type="hidden" name="next" value={next} />}
      <button className="btn quiet">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path fill="#4285f4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
          <path fill="#34a853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z" />
          <path fill="#fbbc05" d="M3.96 10.71a5.4 5.4 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3-2.33z" />
          <path fill="#ea4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z" />
        </svg>
        Continue with Google
      </button>
      <p className="or">or</p>
    </form>
  );
}

export function SignInForm({ next, siteKey }: { next?: string; siteKey?: string }) {
  return (
    <Form action={signIn} submit="Sign in" busy="Signing in…" siteKey={siteKey}>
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

export function SignUpForm({ needsCode, invite, email, verify, siteKey }: { needsCode?: boolean; invite?: string; email?: string; verify: boolean; siteKey?: string }) {
  const create = invite ? "Create account and join" : "Create account";
  return (
    <Form action={signUp} submit={(s) => (verify && s.step !== "code" ? "Email me a code" : create)} busy="One moment…" siteKey={siteKey}>
      {(v, state) => {
        const entering = state.step === "code";
        return (
          <>
            {invite && <input type="hidden" name="invite" value={invite} />}
            {entering ? (
              <>
                <p>We sent a 6-digit code to <strong>{v.email}</strong>. If it isn&apos;t there in a minute, check your spam folder.</p>
                <input type="hidden" name="email" value={v.email} />
                {v.code && <input type="hidden" name="code" value={v.code} />}
                <Field key="otp" label="Code from the email" name="otp" inputMode="numeric" autoComplete="one-time-code" required maxLength={9} autoFocus />
              </>
            ) : (
              <Field label="Work email" name="email" type="email" autoComplete="email" required readOnly={Boolean(email)} defaultValue={email ?? v.email} />
            )}
            {(entering || !verify) && (
              <>
                <Field label="Your name" name="name" autoComplete="name" required defaultValue={v.name} />
                {!invite && <Field label="Company" name="company" autoComplete="organization" required defaultValue={v.company} />}
                <Field label="Password" name="password" type="password" autoComplete="new-password" required minLength={10} hint="At least 10 characters." />
              </>
            )}
            {needsCode && !entering && code(v)}
            {entering && <div><button className="link" name="resend" value="1" formNoValidate>Send a new code</button></div>}
          </>
        );
      }}
    </Form>
  );
}

export function ForgotForm({ siteKey }: { siteKey?: string }) {
  return (
    <Form action={forgotPassword} submit="Email me a link" busy="Sending…" hideWhenDone siteKey={siteKey}>
      {(v) => <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} />}
    </Form>
  );
}

export function ResetForm({ token }: { token: string }) {
  return (
    <Form action={resetPassword} submit="Save new password" busy="Saving…">
      {() => (
        <>
          <input type="hidden" name="token" value={token} />
          <Field label="New password" name="password" type="password" autoComplete="new-password" required minLength={10} hint="At least 10 characters. You'll be signed out everywhere else." />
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
