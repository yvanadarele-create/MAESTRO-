import { cookies } from "next/headers";
import { isApp } from "@/lib/app-catalog";
import { appReady, begin } from "@/lib/apps";
import { allow } from "@/lib/db";
import { env } from "@/lib/env";
import { getMember } from "@/lib/session";

const go = (path: string) => Response.redirect(`${env.appUrl}${path}`, 303);

/** Sends the person to the application's own page, where they allow or refuse access. */
export async function GET(request: Request, { params }: { params: Promise<{ app: string }> }) {
  const { app } = await params;
  if (!isApp(app) || !appReady(app)) return go("/app/connections");
  const member = await getMember();
  if (!member) return go("/signin");
  // Only a click on our own page may start this, not a link from elsewhere.
  if (request.headers.get("sec-fetch-site") !== "same-origin") return go(`/app/connections/${app}`);
  if (!(await allow(`connect:${member.userId}`, 20, 3600))) return go(`/app/connections/${app}?result=busy`);
  try {
    const { url, ticket } = await begin(member, app);
    (await cookies()).set("app_ticket", ticket, { httpOnly: true, sameSite: "lax", secure: env.appUrl.startsWith("https:"), path: "/api/connections/apps", maxAge: 600 });
    return Response.redirect(url, 303);
  } catch (err) {
    console.error(`Connecting ${app} could not start:`, err instanceof Error ? err.message : err);
    return go(`/app/connections/${app}?result=failed`);
  }
}
