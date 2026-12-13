import { describe, expect, it } from "vitest";
import { parseStatementRow } from "../../packages/core/src/icici.ts";
import { statementPdf } from "./fixtures/statement.ts";
import { balanced, readStatement } from "./statement.mjs";

describe("readStatement", () => {
  const pdf = statementPdf([
    [
      { date: "25.06.2026", remarks: ["A SHOP", "UPI/A SHOP/ashop@ybl/UPI/YES", "BANK L/111111111111/ICI0000/"], withdrawal: "432.00", balance: "10,000.00" },
      { date: "25.06.2026", remarks: ["VISA trxn VIN/A SHOP", "MARK/111111111111/222222222222/"], withdrawal: "2,003.60", balance: "7,996.40" },
      { date: "26.06.2026", remarks: ["Credit trxn 000000000000:Int.Pd:30-", "03-2026 to 29-06-2026"], deposit: "541.00", balance: "8,537.40" },
    ],
    [{ date: "27.06.2026", remarks: ["Debit trxn POSDEC CHG/18-06-", "2026/0000+GST"], withdrawal: "29.50", balance: "8,507.90" }],
  ]);

  it("reads each transaction's date, remarks and amount, under the right column, page after page", async () => {
    expect(await readStatement(pdf)).toEqual([
      { date: "25.06.2026", remarks: "A SHOP UPI/A SHOP/ashop@ybl/UPI/YES BANK L/111111111111/ICI0000/", withdrawal: "432.00", deposit: "", balance: "10,000.00" },
      { date: "25.06.2026", remarks: "VISA trxn VIN/A SHOP MARK/111111111111/222222222222/", withdrawal: "2,003.60", deposit: "", balance: "7,996.40" },
      { date: "26.06.2026", remarks: "Credit trxn 000000000000:Int.Pd:30- 03-2026 to 29-06-2026", withdrawal: "", deposit: "541.00", balance: "8,537.40" },
      { date: "27.06.2026", remarks: "Debit trxn POSDEC CHG/18-06- 2026/0000+GST", withdrawal: "29.50", deposit: "", balance: "8,507.90" },
    ]);
  });

  it("checks each balance follows from the one before, in either order", async () => {
    const rows = await readStatement(pdf);
    expect(balanced(rows)).toBe(true);
    expect(balanced([...rows].reverse())).toBe(true);
    // An amount read into the wrong column breaks the chain.
    expect(balanced(rows.map((r, i) => (i === 1 ? { ...r, withdrawal: "", deposit: r.withdrawal } : r)))).toBe(false);
  });

  it("gives rows the parser reads", async () => {
    const entries = (await readStatement(pdf)).map(parseStatementRow);
    expect(entries.map((e) => e && [e.direction, e.kind, e.paise])).toEqual([
      ["out", "upi", 43_200],
      ["out", "card", 200_360],
      ["in", "interest", 54_100],
      ["out", "charge", 2_950],
    ]);
  });
});
