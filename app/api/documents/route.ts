import { z } from "zod";
import { allow } from "@/lib/db";
import { addUpload, takeParts, UploadError } from "@/lib/documents";
import { MAX_FILE_BYTES } from "@/lib/files";
import { getMember, sameOrigin } from "@/lib/session";

const refuse = (status: number, error: string) => Response.json({ error }, { status });

// Reading a scanned file can take minutes.
export const maxDuration = 300;

/** Takes one file per request and answers once it has been read, so the caller knows whether it is usable. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return refuse(403, "This request came from another site.");
  const member = await getMember();
  if (!member) return refuse(401, "Your session has ended. Sign in again.");
  // Checked before the body is held in memory. The extra room is for the form's own framing.
  const length = Number(request.headers.get("content-length"));
  if (!length) return refuse(411, "The upload didn't state its size.");
  if (length > MAX_FILE_BYTES + 100_000) return refuse(413, "This file is larger than 20 MB.");
  if (!(await allow(`upload:${member.orgId}`, 300, 86_400))) return refuse(429, "Your company has reached today's upload limit. Try again tomorrow.");

  const form = await request.formData().catch(() => null);
  const uploadId = z.uuid().safeParse(form?.get("uploadId"));
  const name = z.string().min(1).max(500).safeParse(form?.get("name"));
  const file = uploadId.success && name.success ? await takeParts(member, uploadId.data, name.data) : form?.get("file");
  const visibility = z.enum(["company", "admins", "private"]).safeParse(form?.get("visibility"));
  if (!(file instanceof File) || !visibility.success) return refuse(400, "No file was received.");
  try {
    return Response.json(await addUpload(member, file, visibility.data));
  } catch (err) {
    if (err instanceof UploadError) return refuse(422, err.message);
    console.error("Upload failed", err);
    return refuse(500, "The upload didn't work. Try again.");
  }
}
