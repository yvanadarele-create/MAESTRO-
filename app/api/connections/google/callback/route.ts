import { cookies } from "next/headers";
import { connect } from "@/lib/drive";
import { env } from "@/lib/env";
import { getMember } from "@/lib/session";

const back = (result: string) => Response.redirect(`${env.appUrl}/app/connections/drive?result=${result}`, 303);

/** Where Google sends people back after they allow, or refuse, access to files they pick. */
export async function GET(request: Request) {
  const member = await getMember();
  if (!member) return Response.redirect(`${env.appUrl}/signin`, 303);
  if (!env.drive.ready) return back("failed");
  const jar = await cookies();
  const expected = jar.get("drive_state")?.value;
  jar.delete({ name: "drive_state", path: "/api/connections/google" });
  const asked = new URL(request.url).searchParams;
  const code = asked.get("code");
  // Without this, someone could trick a person into connecting a stranger's Google account.
  if (!expected || asked.get("state") !== expected) return back("failed");
  if (asked.get("error") || !code) return back("denied");
  try {
    return back(await connect(member, code));
  } catch (err) {
    console.error("Connecting Google Drive failed", err);
    return back("failed");
  }
}
