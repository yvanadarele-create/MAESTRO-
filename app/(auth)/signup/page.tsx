import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { getUser } from "@/lib/session";
import { GoogleButton, SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Create an account" };
export const dynamic = "force-dynamic";

export default async function SignUp() {
  if (await getUser()) redirect("/app");
  return (
    <>
      <h1>Create your account</h1>
      {env.google.ready && <GoogleButton />}
      <SignUpForm verify={env.email.ready} siteKey={env.turnstile.siteKey} />
      <p className="hint">Already have an account? <Link href="/signin">Sign in</Link></p>
    </>
  );
}
