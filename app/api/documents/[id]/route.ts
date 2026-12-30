import { z } from "zod";
import { getFile } from "@/lib/documents";
import { getMember } from "@/lib/session";

// Only kinds a browser can show without running anything from the file.
const VIEWABLE = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const member = await getMember();
  if (!member) return new Response("Sign in to open this file.", { status: 401 });
  const id = z.uuid().safeParse((await params).id);
  const file = id.success ? await getFile(member, id.data) : null;
  if (!file) return new Response("This file doesn't exist, or it isn't shared with you.", { status: 404 });
  const how = VIEWABLE.has(file.mime) ? "inline" : "attachment";
  const plain = file.name.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  // Sent in pieces, because some hosts limit the size of a response that is sent whole.
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (at < file.bytes.length) controller.enqueue(new Uint8Array(file.bytes.subarray(at, (at += 512 * 1024))));
      else controller.close();
    },
  });
  return new Response(body, {
    headers: {
      "content-type": file.mime,
      "content-disposition": `${how}; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
