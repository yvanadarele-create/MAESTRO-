import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/session";
import { SignInForm } from "../forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getUser()) redirect("/app");
  const { next } = await searchParams;
  return (
    <>
      <h1>Sign in to MAESTRO</h1>
      <SignInForm next={typeof next === "string" ? next : undefined} />
      <p className="hint">New here? <Link href="/signup">Create an account</Link></p>
    </>
  );
}
