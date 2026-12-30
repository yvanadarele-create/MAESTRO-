import JSZip from "jszip";
import mammoth from "mammoth";
import readExcel from "read-excel-file/node";
import { extractText, getDocumentProxy } from "unpdf";
import type { Kind } from "./files";

/** A piece of a document with the place a person would look for it, such as "Page 3". */
export type Section = { label: string; text: string };

/** An error whose message is written for the person who uploaded the file. */
export class ReadError extends Error {}

const CHUNK = 1400;
const MAX_CHARS = 3_000_000;
const MAX_UNZIPPED = 200 * 1024 * 1024;

export type VisionReader = (bytes: Buffer, kind: Kind, pages: number) => Promise<Section[]>;

export async function readSections(bytes: Buffer, kind: Kind, readWithVision: VisionReader): Promise<Section[]> {
  if (kind === "docx" || kind === "xlsx" || kind === "pptx") await checkZip(bytes);
  const sections = await read(bytes, kind, readWithVision);
  const chunks = sections.flatMap(split);
  if (!chunks.length) throw new ReadError("No readable text was found in this file.");
  if (chunks.reduce((n, c) => n + c.text.length, 0) > MAX_CHARS) {
    throw new ReadError("This file holds too much text. Split it into smaller files and upload them again.");
  }
  return chunks;
}

async function read(bytes: Buffer, kind: Kind, vision: VisionReader): Promise<Section[]> {
  switch (kind) {
    case "pdf": return readPdf(bytes, vision);
    case "docx": return [{ label: "", text: htmlToText((await mammoth.convertToHtml({ buffer: bytes })).value) }];
    case "xlsx": return (await readExcel(bytes)).flatMap(({ sheet, data }) => rowsToSections(data, `Sheet “${sheet}”, `));
    case "pptx": return readSlides(bytes);
    case "csv": return rowsToSections(parseCsv(decode(bytes)), "");
    case "txt": case "md": return [{ label: "", text: decode(bytes) }];
    default: return vision(bytes, kind, 1);
  }
}

async function readPdf(bytes: Buffer, vision: VisionReader): Promise<Section[]> {
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 }); // a copy: the parser takes the memory over
  } catch (err) {
    if ((err as Error).name === "PasswordException") throw new ReadError("This PDF is protected by a password. Remove it and upload the file again.");
    throw new ReadError("This PDF looks damaged and could not be opened.");
  }
  try {
    const { text } = await extractText(pdf, { mergePages: false });
    // Drawings and scans carry little or no text, so they are read as pictures instead.
    const typed = text.filter((t) => t.trim().length > 40).length;
    if (typed < text.length / 2) return await vision(bytes, "pdf", text.length);
    return text.map((t, i) => ({ label: `Page ${i + 1}`, text: t }));
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/** Refuses archives that would unpack to far more than any real document. */
async function checkZip(bytes: Buffer) {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new ReadError("This file looks damaged and could not be opened.");
  }
  let total = 0;
  zip.forEach((_, f) => {
    total += (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
  });
  if (total > MAX_UNZIPPED) throw new ReadError("This file is too large once unpacked.");
}

async function readSlides(bytes: Buffer): Promise<Section[]> {
  const zip = await JSZip.loadAsync(bytes);
  const slides = Object.keys(zip.files)
    .map((name) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(name))
    .filter((m) => m !== null)
    .sort((a, b) => Number(a[1]) - Number(b[1]));
  return Promise.all(
    slides.map(async (m, i) => {
      const xml = await zip.file(m[0])!.async("string");
      const paragraphs = xml.split("</a:p>").map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => t[1]).join(""));
      return { label: `Slide ${i + 1}`, text: unescape(paragraphs.filter(Boolean).join("\n")) };
    }),
  );
}

function decode(bytes: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes); // what older Excel versions export
  }
}

const unescape = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

function htmlToText(html: string): string {
  return unescape(
    html
      .replace(/<img[^>]*>/g, "")
      .replace(/<\/p>(?=\s*<\/t[dh]>)/g, "")
      .replace(/<\/t[dh]>(?=\s*<t[dh])/g, " | ")
      .replace(/<li>/g, "- ")
      .replace(/<\/(p|h[1-6]|li|tr)>|<br\s*\/?>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  );
}

export function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.indexOf("\n") >>> 0);
  const sep = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: string[][] = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { rows.at(-1)!.push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1)!.push(cell); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows;
}

/** Repeats the first row above every group, so a passage from row 400 still says what its columns are. */
function rowsToSections(rows: unknown[][], prefix: string): Section[] {
  const show = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? "" : String(v)).replace(/\s+/g, " ").trim();
  const lines = rows.map((r, i) => ({ n: i + 1, text: r.map(show).join(" | ") })).filter((r) => /[^|\s]/.test(r.text));
  const [head, ...body] = lines;
  if (!head) return [];
  const out: Section[] = [];
  let group: typeof body = [];
  const flush = () => {
    if (!group.length) return;
    out.push({ label: `${prefix}rows ${group[0].n}–${group.at(-1)!.n}`.replace(/^r/, "R"), text: [head.text, ...group.map((g) => g.text)].join("\n") });
    group = [];
  };
  for (const line of body) {
    if (group.reduce((n, g) => n + g.text.length, head.text.length + line.text.length) > CHUNK - 100) flush();
    group.push(line);
  }
  flush();
  return out.length ? out : [{ label: `${prefix}row 1`.replace(/^r/, "R"), text: head.text }];
}

/** Cuts long sections at paragraph, then sentence, then word breaks. */
function split({ label, text }: Section): Section[] {
  let rest = text.replaceAll("\0", "").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const parts: string[] = [];
  while (rest.length > CHUNK) {
    const window = rest.slice(0, CHUNK);
    const at = [window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), window.lastIndexOf(". ") + 1, window.lastIndexOf(" ")]
      .find((i) => i > CHUNK / 2) ?? CHUNK;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts.map((t, i) => ({ label: label || `Part ${i + 1} of ${parts.length}`, text: t }));
}
