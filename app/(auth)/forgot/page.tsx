import type { Metadata } from "next";
import Link from "next/link";
import { env } from "@/lib/env";
import { ForgotForm } from "../forms";

export const metadata: Metadata = { title: "Forgot your password" };
export const dynamic = "force-dynamic";

export default function Forgot() {
  return (
    <>
      <h1>Choose a new password</h1>
      <p>Enter your email and we&apos;ll send you a link.</p>
      <ForgotForm siteKey={env.turnstile.siteKey} />
      <p className="hint"><Link href="/signin">Back to sign in</Link></p>
    </>
  );
}
