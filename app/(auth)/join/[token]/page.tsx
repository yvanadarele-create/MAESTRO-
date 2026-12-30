import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { findInvite } from "@/lib/accounts";
import { env } from "@/lib/env";
import { getUser } from "@/lib/session";
import { GoogleButton, JoinForm, SignUpForm } from "../../forms";

// The address holds a secret, so it must not travel to other sites.
export const metadata: Metadata = { title: "Join your team", referrer: "no-referrer", robots: "noindex" };

export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findInvite(token);
  if (!invite) {
    return (
      <>
        <h1>This invitation no longer works</h1>
        <p>It has expired or was already used. Ask the person who sent it for a new link.</p>
        <p><Link href="/signin">Sign in</Link></p>
      </>
    );
  }
  const user = await getUser();
  return (
    <>
      <h1>Join {invite.company}</h1>
      {!user && (
        <>
          {env.google.ready && <GoogleButton next={`/join/${token}`} />}
          <SignUpForm invite={token} email={invite.email} verify={env.email.ready} siteKey={env.turnstile.siteKey} />
          <p className="hint">Already have an account? <Link href={`/signin?next=/join/${token}`}>Sign in to accept</Link></p>
        </>
      )}
      {user && user.email === invite.email && <JoinForm invite={token} company={invite.company} />}
      {user && user.email !== invite.email && (
        <>
          <p>This invitation is for {invite.email}, but you are signed in as {user.email}.</p>
          <form action={signOut}><button className="btn">Sign out</button></form>
        </>
      )}
    </>
  );
}
