import type { Metadata } from "next";
import { ResetForm } from "../../forms";

// The address holds a secret, so it must not travel to other sites.
export const metadata: Metadata = { title: "New password", referrer: "no-referrer", robots: "noindex" };

export default async function Reset({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <h1>Choose a new password</h1>
      <ResetForm token={(await params).token} />
    </>
  );
}
