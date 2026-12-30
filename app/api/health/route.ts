import { asUser } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Render restarts the service when this fails. It says nothing about the cause to the outside. */
export async function GET() {
  try {
    await asUser("", (db) => db.query("select 1"));
    return Response.json({ ok: true });
  } catch (err) {
    console.error("Health check failed", err);
    return Response.json({ ok: false }, { status: 503 });
  }
}
