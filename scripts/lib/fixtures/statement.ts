/**
 * A statement PDF laid out like iMobile's: three header lines, then each transaction's number,
 * date, amount and balance on one line, its remarks wrapped at x 192 from 5 pt above that line
 * down. Amounts are right-aligned under their headers. Masked rows only.
 */

export interface FixtureRow {
  /** "25.06.2026" */
  date: string;
  /** Wrapped lines, top first. */
  remarks: string[];
  withdrawal?: string;
  deposit?: string;
  balance: string;
}

/** Helvetica's advance widths, per 1000 em, for the characters the fixture uses. */
const WIDTH: Record<string, number> = { ".": 278, ",": 278, " ": 278, "(": 333, ")": 333, A: 667, I: 278, N: 722, R: 722, m: 833, o: 556, u: 556, n: 556, t: 278 };
const SIZE = 8;
const widthOf = (s: string) => [...s].reduce((w, c) => w + (WIDTH[c] ?? 556), 0) * (SIZE / 1000);

/** Right edges of the amount columns, as the headers end. */
const RIGHT = { withdrawal: 396 + widthOf("Amount (INR)"), deposit: 462 + widthOf("Amount (INR)"), balance: 538 + widthOf("(INR)") };

const escape = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);

function page(rows: FixtureRow[], first: number): string {
  const text: [number, number, string][] = [
    [60, 752, "Transaction"],
    [399, 752, "Withdrawal"],
    [474, 752, "Deposit"],
    [532, 752, "Balance"],
    [24, 747, "S No."],
    [122, 747, "Cheque Number"],
    [247, 747, "Transaction Remarks"],
    [74, 742, "Date"],
    [396, 742, "Amount (INR)"],
    [462, 742, "Amount (INR)"],
    [538, 742, "(INR)"],
  ];
  let y = 722;
  rows.forEach((row, i) => {
    text.push([28, y, String(first + i)], [61, y, row.date]);
    if (row.withdrawal) text.push([RIGHT.withdrawal - widthOf(row.withdrawal), y, row.withdrawal]);
    if (row.deposit) text.push([RIGHT.deposit - widthOf(row.deposit), y, row.deposit]);
    text.push([RIGHT.balance - widthOf(row.balance), y, row.balance]);
    row.remarks.forEach((line, n) => text.push([192, y + 5 - n * 10, line]));
    y -= 10 * Math.max(row.remarks.length, 1) + 10;
  });
  text.push([418, 800, "1"]);
  return text.map(([x, ty, s]) => `BT /F1 ${SIZE} Tf ${x.toFixed(2)} ${ty} Td (${escape(s)}) Tj ET`).join("\n");
}

/** The PDF's bytes, one page per list of rows. */
export function statementPdf(pages: FixtureRow[][]): Uint8Array {
  const objects: string[] = [];
  const pageIds: number[] = [];
  // 1 catalog, 2 pages, 3 font, then a page and its content for each page.
  let first = 1;
  pages.forEach((rows, i) => {
    const pageId = 4 + i * 2;
    const content = page(rows, first);
    first += rows.length;
    pageIds.push(pageId);
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
