import { AlignmentType, BorderStyle, Document, HeadingLevel, LevelFormat, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { marked, type Token, type Tokens } from "marked";

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
const LINE = { style: BorderStyle.SINGLE, size: 4, color: "D9D6C3" };
const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

type Style = { bold?: boolean; italics?: boolean };

function runs(tokens: Token[] | undefined, style: Style = {}): TextRun[] {
  return (tokens ?? []).flatMap((t) => {
    if (t.type === "strong") return runs((t as Tokens.Strong).tokens, { ...style, bold: true });
    if (t.type === "em") return runs((t as Tokens.Em).tokens, { ...style, italics: true });
    if (t.type === "br") return [new TextRun({ break: 1 })];
    if ("tokens" in t && t.tokens?.length) return runs(t.tokens, style);
    return [new TextRun({ text: decode("text" in t ? String(t.text) : t.raw), ...style })];
  });
}

function blocks(tokens: Token[], depth = 0): (Paragraph | Table)[] {
  return tokens.flatMap((t): (Paragraph | Table)[] => {
    switch (t.type) {
      case "space": case "hr": return [];
      case "heading": return [new Paragraph({ heading: HEADINGS[Math.min(t.depth, 3)], children: runs(t.tokens) })];
      case "list":
        return (t as Tokens.List).items.flatMap((item) =>
          item.tokens.flatMap((c) =>
            c.type === "list"
              ? blocks([c], depth + 1)
              : [new Paragraph({ children: runs("tokens" in c ? c.tokens : [c]), numbering: { reference: t.ordered ? "numbers" : "bullets", level: Math.min(depth, 2) } })],
          ),
        );
      case "table": {
        const table = t as Tokens.Table;
        const row = (cells: Tokens.TableCell[], head: boolean) =>
          new TableRow({
            tableHeader: head,
            children: cells.map((c) => new TableCell({ margins: { top: 80, bottom: 80, left: 100, right: 100 }, children: [new Paragraph({ spacing: { after: 0 }, children: runs(c.tokens, { bold: head }) })] })),
          });
        return [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: LINE, insideVertical: LINE },
            rows: [row(table.header, true), ...table.rows.map((r) => row(r, false))],
          }),
          new Paragraph({}),
        ];
      }
      case "blockquote": return blocks(t.tokens ?? [], depth);
      default: return [new Paragraph({ children: runs("tokens" in t && t.tokens ? t.tokens : [t]) })];
    }
  });
}

export async function reportToDocx(title: string, markdown: string, by: string): Promise<Buffer> {
  const level = (format: (typeof LevelFormat)[keyof typeof LevelFormat], text: (n: number) => string) =>
    [0, 1, 2].map((n) => ({ level: n, format, text: text(n), alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 500 * (n + 1), hanging: 280 } } } }));
  const doc = new Document({
    creator: "MAESTRO",
    title,
    styles: {
      default: {
        document: { run: { font: "Calibri", size: 22, color: "14213D" }, paragraph: { spacing: { after: 140, line: 288 } } },
        title: { run: { size: 40, bold: true, color: "14213D" }, paragraph: { spacing: { after: 60 } } },
        heading1: { run: { size: 28, bold: true, color: "4A5424" }, paragraph: { spacing: { before: 320, after: 100 } } },
        heading2: { run: { size: 24, bold: true, color: "14213D" }, paragraph: { spacing: { before: 240, after: 80 } } },
        heading3: { run: { size: 22, bold: true, color: "14213D" }, paragraph: { spacing: { before: 200, after: 60 } } },
      },
    },
    numbering: { config: [
      { reference: "bullets", levels: level(LevelFormat.BULLET, () => "•") },
      { reference: "numbers", levels: level(LevelFormat.DECIMAL, (n) => `%${n + 1}.`) },
    ] },
    sections: [{ children: [
      new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] }),
      new Paragraph({ children: [new TextRun({ text: `Drafted by MAESTRO for ${by}, ${new Date().toLocaleDateString("en-US", { dateStyle: "long" })}. Check it before you share it.`, italics: true, color: "55607A" })] }),
      ...blocks(marked.lexer(markdown)),
    ] }],
  });
  return Packer.toBuffer(doc);
}
