import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import { env } from "@/lib/env";
import { getMember, getUser } from "@/lib/session";
import { CompanyForm } from "../forms";

export const metadata: Metadata = { title: "Your company" };

export default async function Welcome() {
  if (!(await getUser())) redirect("/signin");
  if (await getMember()) redirect("/app");
  return (
    <>
      <h1>Your account isn&apos;t part of a company</h1>
      <p>To join a company that already uses MAESTRO, ask an admin there for an invitation link and open it here.</p>
      {env.signup.mode !== "closed" && <CompanyForm needsCode={env.signup.mode === "code"} />}
      <form action={signOut}><button className="btn quiet">Sign out</button></form>
    </>
  );
}
