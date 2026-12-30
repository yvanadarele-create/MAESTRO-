// File kinds MAESTRO accepts. Shared by the browser and the server.
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Larger files travel in parts of this size. Vercel refuses requests above 4.5 MB. */
export const PART_BYTES = 4 * 1024 * 1024;

const kinds = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
} as const;

export type Kind = keyof typeof kinds;
export const ACCEPT = Object.keys(kinds).map((k) => `.${k}`).join(",");
export const ACCEPT_TEXT = "PDF, Word, Excel, PowerPoint, CSV, text or images, up to 20 MB each";

export const kindOf = (name: string): Kind | null => {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return Object.hasOwn(kinds, ext) ? (ext as Kind) : null;
};
export const kindOfMime = (mime: string) => (Object.keys(kinds) as Kind[]).find((k) => kinds[k] === mime) ?? null;
export const mimeOf = (kind: Kind) => kinds[kind];

/** The first bytes must match the extension, so a renamed file is refused. */
export function looksLike(kind: Kind, b: Uint8Array): boolean {
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  switch (kind) {
    case "pdf": return new TextDecoder("latin1").decode(b.subarray(0, 1024)).includes("%PDF-");
    case "docx": case "xlsx": case "pptx": return starts(0x50, 0x4b, 0x03, 0x04);
    case "png": return starts(0x89, 0x50, 0x4e, 0x47);
    case "jpg": case "jpeg": return starts(0xff, 0xd8, 0xff);
    case "webp": return starts(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45;
    default: return !b.subarray(0, 8000).includes(0);
  }
}

export type Visibility = "company" | "admins" | "private";
export const visibilityLabel: Record<Visibility, string> = {
  company: "Everyone in the company",
  admins: "Owners and admins",
  private: "Only me",
};
