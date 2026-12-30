import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { getUser } from "@/lib/session";
import { GoogleButton, SignInForm } from "../forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; reset?: string }> }) {
  if (await getUser()) redirect("/app");
  const { next: given, error, reset } = await searchParams;
  const next = typeof given === "string" ? given : undefined;
  return (
    <>
      <h1>Sign in to MAESTRO</h1>
      {reset && <p className="note" role="status">Your new password is saved. Sign in with it.</p>}
      {error && <p className="note error" role="alert">Google sign-in didn&apos;t work. If you already have a password here, use it, or choose a new one first.</p>}
      {env.google.ready && <GoogleButton next={next} />}
      <SignInForm next={next} siteKey={env.turnstile.siteKey} />
      {env.email.ready && <p className="hint"><Link href="/forgot">Forgot your password?</Link></p>}
      <p className="hint">New here? <Link href="/signup">Create an account</Link></p>
    </>
  );
}
