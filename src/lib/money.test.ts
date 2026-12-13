import { describe, expect, it } from "vitest";
import { byDay, dayLabel, describeEntry, dueLabel, lineOf, nameOf, recurringLine } from "@/lib/money";

const entry = (over: Partial<Parameters<typeof lineOf>[0]> = {}) => ({
  account: "savings" as const,
  direction: "out" as const,
  kind: "upi" as const,
  party: "ZEPTO MARKETPLA",
  category: null,
  source: "text" as const,
  date: "2026-10-07",
  monthly: null,
  one_off: null,
  ...over,
});

describe("nameOf", () => {
  it("drops the card's prefix and keeps ICICI's spelling", () => {
    expect(nameOf({ party: "VIN*Zepto" })).toBe("Zepto");
    expect(nameOf({ party: "VSI*NETFLIX" })).toBe("NETFLIX");
    expect(nameOf({ party: "A CAFE" })).toBe("A CAFE");
  });
});

describe("lineOf", () => {
  it("gives a spend its category and the rest what they are", () => {
    expect(lineOf(entry(), [], "spend")).toBe("Groceries");
    expect(lineOf(entry({ party: "A CAFE" }), [{ party_key: "A CAFE", category: "Food out" }], "spend")).toBe("Food out");
    expect(lineOf(entry({ kind: "transfer" }), [], "transfer")).toBe("Transfer");
    expect(lineOf(entry({ kind: "transfer", category: "Travel" }), [], "spend")).toBe("Travel");
    expect(lineOf(entry({ kind: "emi" }), [], "spend")).toBe("EMI · monthly");
    expect(lineOf(entry({ kind: "charge" }), [], "spend")).toBe("Bank charge");
  });

  it("names what money in does", () => {
    expect(lineOf(entry({ direction: "in" }), [], "income")).toBe("Money in");
    expect(lineOf(entry({ direction: "in" }), [], "person")).toBe("Money in");
    expect(lineOf(entry({ direction: "in", kind: "interest" }), [], "income")).toBe("Interest");
    expect(lineOf(entry({ direction: "in" }), [], "refund")).toBe("Refund");
    expect(lineOf(entry({ direction: "in", kind: "refund" }), [], "reversal")).toBe("Reversal");
    expect(lineOf(entry({ direction: "in" }), [], "settles")).toBe("Pays back a payment");
  });

  it("says when a spend is monthly, a one-off, reversed or paid back", () => {
    expect(lineOf(entry({ kind: "autopay", party: "AN APP" }), [], "spend")).toBe("Other · monthly");
    expect(lineOf(entry({ party: "A LANDLORD" }), [{ party_key: "A LANDLORD", category: null, monthly: true }], "spend")).toBe("Other · monthly");
    expect(lineOf(entry({ party: "A SHOP", one_off: true }), [], "spend")).toBe("Other · one-off");
    expect(lineOf(entry(), [], "cancelled")).toBe("Groceries · reversed");
    expect(lineOf(entry({ party: "A CAFE" }), [], "spend", 50_000)).toBe("Other · ₹500 back");
  });

  it("files a person's payments under People", () => {
    expect(lineOf(entry({ party: "A FRIEND" }), [{ party_key: "A FRIEND", category: null, person: "A FRIEND" }], "spend")).toBe("People");
  });
});

describe("describeEntry", () => {
  it("says what it was, when, and where it came from", () => {
    expect(describeEntry(entry())).toBe("UPI · Wed, 7 Oct · from a text");
    expect(describeEntry(entry({ account: "credit", kind: "card", source: "email" }))).toBe("Credit card · Wed, 7 Oct · from an email");
    expect(describeEntry(entry({ account: "cash", kind: "cash", source: "manual" }))).toBe("Cash · Wed, 7 Oct · logged by hand");
  });
});

describe("dayLabel and byDay", () => {
  it("names today and yesterday, and adds the year only for another year", () => {
    expect(dayLabel("2026-10-07", "2026-10-07")).toBe("Today");
    expect(dayLabel("2026-10-06", "2026-10-07")).toBe("Yesterday");
    expect(dayLabel("2026-10-05", "2026-10-07")).toBe("Mon, 5 Oct");
    expect(dayLabel("2025-12-31", "2026-01-02")).toBe("Wed, 31 Dec, 2025");
  });

  it("groups by day, newest first, keeping each day's order", () => {
    const days = byDay([
      { date: "2026-10-06", id: "a" },
      { date: "2026-10-07", id: "b" },
      { date: "2026-10-06", id: "c" },
    ]);
    expect(days.map((d) => [d.date, d.entries.map((e) => e.id)])).toEqual([
      ["2026-10-07", ["b"]],
      ["2026-10-06", ["a", "c"]],
    ]);
  });
});

describe("dueLabel", () => {
  it("says when a payment is due, or that it's passed", () => {
    expect(dueLabel("2026-10-07", "2026-10-07")).toBe("due today");
    expect(dueLabel("2026-10-08", "2026-10-07")).toBe("due tomorrow");
    expect(dueLabel("2026-10-20", "2026-10-07")).toBe("due Tue, 20 Oct");
    expect(dueLabel("2026-10-05", "2026-10-07")).toBe("was due Mon, 5 Oct");
  });
});

describe("recurringLine", () => {
  const line = (over: object) =>
    recurringLine({ party: "AN APP", paid: 19_900, every: "month", perMonth: 19_900, next: "2026-10-20", ceiling: null, ...over }, "2026-10-07");

  it("gives the cost each time it's paid and the next due day", () => {
    expect(line({})).toBe("₹199 a month · due Tue, 20 Oct");
    expect(line({ paid: 120_000, every: "year", perMonth: 10_000, next: "2027-03-01" })).toBe("₹1,200 a year, ₹100 a month · due Mon, 1 Mar, 2027");
    expect(line({ every: null, perMonth: null, next: null })).toBe("₹199 last time");
  });

  it("gives a mandate's ceiling before its first payment", () => {
    expect(line({ paid: null, every: null, perMonth: null, next: null, ceiling: { currency: "USD", amount: 999 } })).toBe("Up to $9.99 each time");
  });
});
