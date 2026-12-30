import { z } from "zod";
import { allow } from "@/lib/db";
import { savePart } from "@/lib/documents";
import { PART_BYTES } from "@/lib/files";
import { getMember, sameOrigin } from "@/lib/session";

const refuse = (status: number, error: string) => Response.json({ error }, { status });
const Query = z.object({ upload: z.uuid(), part: z.coerce.number().int().min(0).max(9) });

/** Takes one piece of a file too large for a single request. /api/documents puts the pieces together. */
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return refuse(403, "This request came from another site.");
  const member = await getMember();
  if (!member) return refuse(401, "Your session has ended. Sign in again.");
  const query = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  const length = Number(request.headers.get("content-length"));
  if (!query.success || !length) return refuse(400, "This part of the file could not be read.");
  if (length > PART_BYTES) return refuse(413, "This part of the file is too large.");
  if (!(await allow(`part:${member.orgId}`, 1500, 86_400))) return refuse(429, "Your company has reached today's upload limit. Try again tomorrow.");
  const bytes = Buffer.from(await request.arrayBuffer());
  if (!(await savePart(member, query.data.upload, query.data.part, bytes))) {
    return refuse(429, "Too many large uploads at once. Wait for them to finish and try again.");
  }
  return Response.json({ ok: true });
}
