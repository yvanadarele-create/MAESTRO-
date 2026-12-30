import { cookies } from "next/headers";
import { finish, readTicket } from "@/lib/apps";
import { env } from "@/lib/env";
import { getMember } from "@/lib/session";

const go = (path: string) => Response.redirect(`${env.appUrl}${path}`, 303);

/** Where an application sends people back after they allow, or refuse, access. */
export async function GET(request: Request) {
  const member = await getMember();
  if (!member) return go("/signin");
  const jar = await cookies();
  const asked = new URL(request.url).searchParams;
  // The ticket proves that this person started here. Without it, someone could connect them to a stranger's account.
  const ticket = readTicket(member, jar.get("app_ticket")?.value, asked.get("state"));
  jar.delete({ name: "app_ticket", path: "/api/connections/apps" });
  if (!ticket) return go("/app/connections");
  const page = `/app/connections/${ticket.app}`;
  const code = asked.get("code");
  if (asked.get("error") || !code) return go(`${page}?result=denied`);
  try {
    await finish(member, ticket.app, code, ticket.codeVerifier);
    return go(page);
  } catch (err) {
    console.error(`Connecting ${ticket.app} failed:`, err instanceof Error ? err.message : err);
    return go(`${page}?result=failed`);
  }
}
