import { readFile } from "node:fs/promises";
import { Document, Packer, Paragraph, Table, TableCell, TableRow } from "docx";
import JSZip from "jszip";
import { expect, test, vi } from "vitest";
import { parsePages } from "@/lib/ai/read-file";
import { reportToDocx } from "@/lib/ai/report";
import { parseCsv, ReadError, readSections } from "@/lib/extract";
import { looksLike } from "@/lib/files";

const vision = vi.fn(async () => [{ label: "Page 1 (scan)", text: "from the scan" }]);
const read = (b: Buffer | string, kind: Parameters<typeof readSections>[1]) => readSections(Buffer.from(b), kind, vision);
const fixture = (name: string) => readFile(new URL(`fixtures/${name}`, import.meta.url));

test("PDF text keeps its page, and a scan goes to the picture reader", async () => {
  const pages = await read(await fixture("contract.pdf"), "pdf");
  expect(pages.map((p) => p.label)).toEqual(["Page 1", "Page 2"]);
  expect(pages[1].text).toContain("retainage of 10%");
  expect(vision).not.toHaveBeenCalled();
  expect((await read(await fixture("scan.pdf"), "pdf"))[0].text).toBe("from the scan");
});

test("Word tables stay readable", async () => {
  const cell = (t: string) => new TableCell({ children: [new Paragraph(t)] });
  const doc = new Document({ sections: [{ children: [new Paragraph("Scope & terms"), new Table({ rows: [new TableRow({ children: [cell("Slab"), cell("$41,200")] })] })] }] });
  expect((await read(await Packer.toBuffer(doc), "docx"))[0].text).toBe("Scope & terms\nSlab | $41,200");
});

test("spreadsheet passages repeat the header and name their rows", async () => {
  const rows = Array.from({ length: 200 }, (_, i) => `Item ${i + 1},${i * 10},"note, with comma"`);
  const parts = await read(`Name,Cost,Note\n${rows.join("\n")}`, "csv");
  expect(parts.length).toBeGreaterThan(3);
  expect(parts.every((p) => p.text.startsWith("Name | Cost | Note\n"))).toBe(true);
  expect(parts[0].label).toMatch(/^Rows 2–/);
  expect(parts.at(-1)!.text).toContain("Item 200 | 1990 | note, with comma");
  const xlsx = await read(await fixture("budget.xlsx"), "xlsx");
  expect(xlsx[0].label).toBe("Sheet “Budget”, rows 2–3");
  expect(xlsx[0].text).toBe("Line | Amount | Due\nConcrete | 41200 | 2027-02-01\nSteel | 98000.5 | 2027-03-15");
});

test("CSV handles quotes, semicolons and Windows text", async () => {
  expect(parseCsv('a;b\n"x ""y""; z";2')).toEqual([["a", "b"], ['x "y"; z', "2"]]);
  expect((await read(Buffer.from([0x43, 0x61, 0x66, 0xe9]), "txt"))[0].text).toBe("Café");
});

test("long text is split without losing words", async () => {
  const words = Array.from({ length: 3000 }, (_, i) => `w${i}`);
  const parts = await read(words.join(" "), "txt");
  expect(parts.map((p) => p.text).join(" ").split(/\s+/)).toEqual(words);
});

test("empty, damaged and oversized files give a clear reason", async () => {
  await expect(read("  \n", "txt")).rejects.toThrow(ReadError);
  await expect(read("%PDF-1.4 nonsense", "pdf")).rejects.toThrow(/damaged/);
  await expect(read("PK\x03\x04 nonsense", "docx")).rejects.toThrow(/damaged/);
  const bomb = new JSZip().file("word/document.xml", Buffer.alloc(210 * 1024 * 1024));
  await expect(read(await bomb.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 1 } }), "docx")).rejects.toThrow(/too large/);
});

test("a renamed file is recognised", () => {
  expect(looksLike("pdf", Buffer.from("MZ program"))).toBe(false);
  expect(looksLike("txt", Buffer.from([0, 1, 2]))).toBe(false);
  expect(looksLike("png", Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
});

test("transcribed pages keep their numbers", () => {
  expect(parsePages("=== Page 1 ===\nOne\n=== Page 2 ===\nTwo", true).map((p) => [p.label, p.text.trim()])).toEqual([["Page 1 (scan)", "One"], ["Page 2 (scan)", "Two"]]);
});

test("a report becomes a Word file with its table and lists", async () => {
  const bytes = await reportToDocx("Costs & risks", "## Budget\n\nUp **5%** in `May`.\n\n1. One\n   - Nested\n\n| A | B |\n| --- | --- |\n| 1 | 2 |", "Sam");
  const text = (await read(bytes, "docx")).map((s) => s.text).join("\n");
  for (const part of ["Costs & risks", "Budget", "Up 5% in May.", "Nested", "1 | 2"]) expect(text).toContain(part);
});
