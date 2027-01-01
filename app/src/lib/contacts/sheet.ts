import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/**
 * Reading what people upload as a customers' list: an Excel file (.xlsx) as it is, or CSV. Every cell comes out as the
 * text a person sees: phones without 9.71E+11, dates as yyyy-mm-dd. Only the first sheet is read.
 */
export const MAX_ROWS = 20_000;
const MAX_XML = 80 * 1024 * 1024;

/** RFC-4180 CSV (quotes, separators and new lines inside quotes); a UTF-8 BOM is dropped. The separator is the heading row's own. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "").replace(/^sep=.\r?\n/i, "");
  const head = src.slice(0, (src.search(/[\r\n]/) + 1 || src.length + 1) - 1).replace(/"[^"]*"/g, "");
  const sep = ([";", "\t", ","] as const).map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const line = () => {
    row.push(cell);
    rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      line();
    } else cell += ch;
  }
  if (cell || row.length) line();
  return rows;
}

const unxml = (s: string) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi, (_, d, h, n) => (d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[String(n).toLowerCase()]!));
/** All the text pieces of a cell or shared string (rich text comes in several); phonetic hints are left out. */
const texts = (xml: string) => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join("");
const colOf = (ref: string) => [...ref.replace(/\d/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const dayOf = (serial: number, base1904: boolean) => new Date(Date.UTC(base1904 ? 1904 : 1899, base1904 ? 0 : 11, base1904 ? 1 : 30) + Math.floor(serial) * 86_400_000).toISOString().slice(0, 10);

export function parseXlsx(data: Uint8Array): string[][] {
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: (f) => {
        if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(f.name)) return false;
        size += f.originalSize;
        // A small file that unpacks into a huge one is not a customers' list.
        if (size > MAX_XML) throw new Error("the file is too large");
        return true;
      },
    });
  } catch (e) {
    throw new Error(e instanceof Error && e.message === "the file is too large" ? e.message : "the file could not be read");
  }
  const read = (n: string) => (files[n] ? strFromU8(files[n]) : "");
  const book = read("xl/workbook.xml");
  const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(book)?.[1];
  const target = [...read("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => rid && r.includes(`Id="${rid}"`))?.match(/Target="([^"]+)"/)?.[1];
  const path = target ? (target.startsWith("/") ? target.slice(1) : `xl/${target}`) : "xl/worksheets/sheet1.xml";
  const sheet = read(path) || read("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("the file could not be read");
  const shared = [...read("xl/sharedStrings.xml").matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>|<si\s*\/>/g)].map((m) => texts(m[1] ?? ""));
  const styles = read("xl/styles.xml");
  const own = new Map([...styles.matchAll(/<numFmt\b[^>]*>/g)].map((m) => [Number(/numFmtId="(\d+)"/.exec(m[0])?.[1]), unxml(/formatCode="([^"]*)"/.exec(m[0])?.[1] ?? "")]));
  const isDate = (id: number) => (id >= 14 && id <= 22) || /[dy]/i.test((own.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));
  const formats = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] ?? "").matchAll(/<xf\b[^>]*>/g)].map((m) => isDate(Number(/numFmtId="(\d+)"/.exec(m[0])?.[1] ?? 0)));
  const base1904 = /date1904="(?:1|true)"/.test(book);
  const rows: string[][] = [];
  let at = 0;
  for (const r of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    at = Number(/\br="(\d+)"/.exec(r[1])?.[1] ?? at + 1);
    if (at > MAX_ROWS + 5000) break;
    const row: string[] = [];
    let col = -1;
    for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)\d*"/.exec(c[1])?.[1];
      col = ref ? colOf(ref) : col + 1;
      if (col > 500) break;
      const type = /\bt="(\w+)"/.exec(c[1])?.[1] ?? "n";
      const raw = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1];
      let v = "";
      if (type === "s") v = shared[Number(raw)] ?? "";
      else if (type === "inlineStr") v = texts(c[2] ?? "");
      else if (type === "b") v = raw === "1" ? "1" : "0";
      else if (type === "e") v = "";
      else if (raw !== undefined && type === "n") {
        const n = Number(raw);
        // A phone kept as a number: every digit, never 9.71E+11.
        v = !Number.isFinite(n) ? unxml(raw) : formats[Number(/\bs="(\d+)"/.exec(c[1])?.[1] ?? 0)] ? dayOf(n, base1904) : Number.isInteger(n) ? BigInt(n).toString() : String(n);
      } else v = unxml(raw ?? "");
      row[col] = v;
    }
    // Kept in its place, so a reported row number is the one Excel shows.
    while (rows.length < at - 1) rows.push([]);
    rows.push(Array.from(row, (x) => x ?? ""));
  }
  return rows;
}

/** The uploaded file as rows; the format is read from the content, not from the name. */
export function readSheet(data: Uint8Array): string[][] {
  if (data[0] === 0x50 && data[1] === 0x4b) return parseXlsx(data);
  if (data[0] === 0xd0 && data[1] === 0xcf) throw new Error("this is the old .xls format");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    // Excel's plain "CSV" on an Arabic Windows.
    text = new TextDecoder(data[0] === 0xff && data[1] === 0xfe ? "utf-16le" : "windows-1256").decode(data);
  }
  return parseCsv(text);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** A plain workbook with one right-to-left sheet; every column is text, so Excel never turns a phone into 9.71E+11. */
export function writeXlsx(name: string, rows: string[][]): Uint8Array {
  const wide = Math.max(1, ...rows.map((r) => r.length));
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${wide}" width="24" style="1" customWidth="1"/></cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => `<c r="${letter(j)}${i + 1}" s="${i ? 1 : 2}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const x = (s: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${s}`);
  const P = "http://schemas.openxmlformats.org";
  return zipSync({
    "[Content_Types].xml": x(`<Types xmlns="${P}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    "_rels/.rels": x(`<Relationships xmlns="${P}/package/2006/relationships"><Relationship Id="rId1" Type="${P}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": x(`<workbook xmlns="${P}/spreadsheetml/2006/main" xmlns:r="${P}/officeDocument/2006/relationships"><sheets><sheet name="${esc(name).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": x(`<Relationships xmlns="${P}/package/2006/relationships"><Relationship Id="rId1" Type="${P}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${P}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    "xl/styles.xml": x(`<styleSheet xmlns="${P}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf numFmtId="49" applyNumberFormat="1" xfId="0"/><xf numFmtId="49" fontId="1" applyFont="1" applyNumberFormat="1" xfId="0"/></cellXfs></styleSheet>`),
    "xl/worksheets/sheet1.xml": strToU8(sheet),
  });
}
