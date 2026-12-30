import type { Doc } from "./documents";
import { kindOf, MAX_FILE_BYTES, type Visibility } from "./files";

export type Uploaded = Pick<Doc, "id" | "name" | "status" | "error">;

/** Sends one file and waits until MAESTRO has read it. Throws an Error with a message for the person. */
export async function upload(file: File, visibility: Visibility): Promise<Uploaded> {
  if (!kindOf(file.name)) throw new Error("This kind of file isn't supported yet.");
  if (file.size > MAX_FILE_BYTES) throw new Error("This file is larger than 20 MB.");
  const body = new FormData();
  body.set("file", file);
  body.set("visibility", visibility);
  const response = await fetch("/api/documents", { method: "POST", body }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok) throw new Error(result?.error ?? "The upload didn't go through. Check your connection and try again.");
  return result;
}
