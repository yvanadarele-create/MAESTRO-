import { z } from "zod";
import { allow } from "@/lib/db";
import { UploadError } from "@/lib/documents";
import { importFile } from "@/lib/drive";
import { env } from "@/lib/env";
import { getMember, sameOrigin } from "@/lib/session";

const refuse = (status: number, error: string) => Response.json({ error }, { status });
const Picked = z.object({ id: z.string().regex(/^[\w-]{5,200}$/), visibility: z.enum(["company", "admins", "private"]) });

/** Copies one file the person picked in Google's window, and answers once it has been read. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return refuse(403, "This request came from another site.");
  const member = await getMember();
  if (!member) return refuse(401, "Your session has ended. Sign in again.");
  if (!env.drive.ready) return refuse(404, "Google Drive isn't available.");
  const picked = Picked.safeParse(await request.json().catch(() => null));
  if (!picked.success) return refuse(400, "No file was received.");
  if (!(await allow(`upload:${member.orgId}`, 300, 86_400))) return refuse(429, "Your company has reached today's upload limit. Try again tomorrow.");
  try {
    return Response.json(await importFile(member, picked.data.id, picked.data.visibility));
  } catch (err) {
    if (err instanceof UploadError) return refuse(422, err.message);
    console.error("Importing from Drive failed", err);
    return refuse(500, "This file couldn't be brought in. Try again.");
  }
}
