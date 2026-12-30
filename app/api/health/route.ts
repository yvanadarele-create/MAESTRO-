import { after } from "next/server";
import { allow, asUser } from "@/lib/db";
import { logServices } from "@/lib/startup-check";

export const dynamic = "force-dynamic";

/** Render restarts the service when this fails. It says nothing about the cause to the outside. */
export async function GET() {
  try {
    await asUser("", (db) => db.query("select 1"));
    const version = process.env.VERCEL_DEPLOYMENT_ID;
    if (version && (await allow(`service-check:${version}`, 1, 10 * 365 * 86_400))) after(logServices);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("Health check failed", err);
    return Response.json({ ok: false }, { status: 503 });
  }
}
