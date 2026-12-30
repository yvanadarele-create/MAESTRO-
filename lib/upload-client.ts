import type { Doc } from "./documents";
import { kindOf, MAX_FILE_BYTES, PART_BYTES, type Visibility } from "./files";

export type Uploaded = Pick<Doc, "id" | "name" | "status" | "error">;

/** Sends one file and waits until MAESTRO has read it. Throws an Error with a message for the person. */
export async function upload(file: File, visibility: Visibility): Promise<Uploaded> {
  if (!kindOf(file.name)) throw new Error("This kind of file isn't supported yet.");
  if (file.size > MAX_FILE_BYTES) throw new Error("This file is larger than 20 MB.");
  const body = new FormData();
  if (file.size > PART_BYTES) {
    body.set("uploadId", await sendParts(file));
    body.set("name", file.name);
  } else body.set("file", file);
  body.set("visibility", visibility);
  return send("/api/documents", { method: "POST", body });
}

async function send(url: string, init: RequestInit) {
  const response = await fetch(url, init).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok) throw new Error(result?.error ?? "The upload didn't go through. Check your connection and try again.");
  return result;
}

async function sendParts(file: File): Promise<string> {
  const id = crypto.randomUUID();
  for (let part = 0; part * PART_BYTES < file.size; part++) {
    const body = file.slice(part * PART_BYTES, (part + 1) * PART_BYTES);
    await send(`/api/documents/parts?upload=${id}&part=${part}`, { method: "PUT", body, headers: { "content-type": "application/octet-stream" } });
  }
  return id;
}
