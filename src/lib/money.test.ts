import { describe, expect, it } from "vitest";
import { byDay, dayLabel, describeEntry, lineOf, nameOf } from "@/lib/money";

const entry = (over: Partial<Parameters<typeof lineOf>[0]> = {}) => ({
  account: "savings" as const,
  direction: "out" as const,
  kind: "upi" as const,
  party: "ZEPTO MARKETPLA",
  category: null,
  source: "text" as const,
  date: "2026-10-07",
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
    expect(lineOf(entry(), [])).toBe("Groceries");
    expect(lineOf(entry({ party: "A CAFE" }), [{ party_key: "A CAFE", category: "Food out" }])).toBe("Food out");
    expect(lineOf(entry({ kind: "transfer" }), [])).toBe("Transfer");
    expect(lineOf(entry({ kind: "emi" }), [])).toBe("EMI");
    expect(lineOf(entry({ kind: "charge" }), [])).toBe("Bank charge");
    expect(lineOf(entry({ direction: "in" }), [])).toBe("Money in");
    expect(lineOf(entry({ direction: "in", kind: "refund" }), [])).toBe("Refund");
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
