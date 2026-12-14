/**
 * An iMobile account statement PDF as rows for parseStatementRow (packages/core/src/icici.ts).
 * Each transaction prints its number, date, amount and balance on one line; its remarks wrap over
 * lines that start 5 pt above that line and run down to the next transaction's. An amount sits
 * under the header whose right edge is nearest its own. The balances check the reading: each one
 * is the last, less the withdrawal, plus the deposit.
 */

/** A transaction's own line: its number, then its date. */
const DATE = /^\d{2}\.\d{2}\.\d{4}$/;
/** The remarks column lies between the cheque number and the withdrawal amount. */
const REMARKS = { from: 150, to: 390 };
/** A remark line sits at most this far above its transaction's line. */
const ABOVE = 6;

/**
 * Rows from each page's text items, `{ x, y, right, str }`, y counting up from the page's foot.
 * Lines above the column headers (the account's details, the page number) are left out.
 */
export function rowsFromPages(pages) {
  const rows = [];
  for (const items of pages) {
    const cells = items.filter((it) => it.str.trim());
    const header = (pattern) => cells.find((it) => pattern.test(it.str));
    const top = header(/^Transaction Remarks/);
    if (!top) continue;
    // "Amount (INR)" twice (withdrawal, deposit), then the balance's "(INR)".
    const amounts = cells.filter((it) => /^Amount \(INR\)$/.test(it.str.trim())).sort((a, b) => a.x - b.x);
    const balance = header(/^\(INR\)$/);
    if (amounts.length < 2 || !balance) continue;
    const columns = [
      ["withdrawal", amounts[0].right],
      ["deposit", amounts[1].right],
      ["balance", balance.right],
    ];
    const columnOf = (it) => columns.reduce((best, c) => (Math.abs(c[1] - it.right) < Math.abs(best[1] - it.right) ? c : best))[0];

    const body = cells.filter((it) => it.y < Math.min(top.y, amounts[0].y, balance.y) - 1);
    const dates = body.filter((it) => DATE.test(it.str.trim()));
    const page = dates
      .map((d) => {
        const line = body.filter((it) => Math.abs(it.y - d.y) < 1.5);
        const row = { date: d.str.trim(), remarks: [], withdrawal: "", deposit: "", balance: "", y: d.y };
        for (const it of line) {
          if (it === d || !/^[\d,]+\.\d{2}$/.test(it.str.trim())) continue;
          row[columnOf(it)] = it.str.trim();
        }
        return row;
      })
      .sort((a, b) => b.y - a.y);

    // Each remark line goes to the highest transaction line it sits no more than ABOVE pt over.
    const remarks = body.filter((it) => it.x >= REMARKS.from && it.x < REMARKS.to && !DATE.test(it.str.trim())).sort((a, b) => b.y - a.y);
    for (const it of remarks) {
      const owner = [...page].reverse().find((r) => r.y >= it.y - ABOVE);
      owner?.remarks.push(it.str.trim());
    }
    rows.push(...page.map(({ date, remarks, withdrawal, deposit, balance }) => ({ date, remarks: remarks.join(" "), withdrawal, deposit, balance })));
  }
  return rows;
}

const paise = (s) => Math.round(Number((s || "0").replace(/,/g, "")) * 100);

/** Whether each balance follows from the one before, in the order printed or its reverse. */
export function balanced(rows) {
  const follows = (list) => list.every((r, i) => i === 0 || paise(list[i - 1].balance) - paise(r.withdrawal) + paise(r.deposit) === paise(r.balance));
  return rows.every((r) => r.balance) && (follows(rows) || follows([...rows].reverse()));
}

/** Every row of a statement PDF's bytes. */
export async function readStatement(bytes) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false });
  const doc = await task.promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    pages.push(items.map((it) => ({ x: it.transform[4], y: it.transform[5], right: it.transform[4] + it.width, str: it.str })));
  }
  await task.destroy();
  return rowsFromPages(pages);
}
