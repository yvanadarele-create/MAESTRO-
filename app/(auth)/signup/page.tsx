import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { getUser } from "@/lib/session";
import { SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Create an account" };
export const dynamic = "force-dynamic";

export default async function SignUp() {
  if (await getUser()) redirect("/app");
  if (env.signup.mode === "closed") {
    return (
      <>
        <h1>MAESTRO is in early access</h1>
        <p>New companies join by invitation for now. Leave your details and we&apos;ll contact you when there is a place.</p>
        <div><Link className="btn" href="/#early-access">Get Early Access</Link></div>
        <p className="hint">Already have an account? <Link href="/signin">Sign in</Link></p>
      </>
    );
  }
  return (
    <>
      <h1>Set up your company</h1>
      <SignUpForm needsCode={env.signup.mode === "code"} />
      <p className="hint">Already have an account? <Link href="/signin">Sign in</Link></p>
    </>
  );
}
