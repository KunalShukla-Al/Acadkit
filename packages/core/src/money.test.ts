import { describe, expect, it } from "vitest";
import { categoryOf, hasCategory, ruleFor, rupees, spent, teach } from "./money.ts";

const rule = (party_key: string, category: string | null) => ({ party_key, category });

describe("categoryOf", () => {
  it("files a seeded merchant under every spelling ICICI uses", () => {
    for (const party of ["ZEPTO", "ZEPTO MARKETPLA", "VIN*Zepto", "zeptonow"]) expect(categoryOf({ party, category: null }, [])).toBe("Groceries");
    expect(categoryOf({ party: "Zomato Ltd", category: null }, [])).toBe("Food out");
    expect(categoryOf({ party: "IRCTC UTS", category: null }, [])).toBe("Travel");
  });

  it("puts Instamart under Groceries though its name starts with Swiggy", () => {
    expect(categoryOf({ party: "SWIGGY INSTAMART", category: null }, [])).toBe("Groceries");
    expect(categoryOf({ party: "SWIGGY", category: null }, [])).toBe("Food out");
  });

  it("lets a rule beat a seed, and an entry's own category beat both", () => {
    const rules = [rule("ZEPTO MARKETPLA", "Shopping")];
    expect(categoryOf({ party: "ZEPTO", category: null }, rules)).toBe("Shopping");
    expect(categoryOf({ party: "ZEPTO", category: "Study" }, rules)).toBe("Study");
  });

  it("sends a name nothing covers to Other", () => {
    expect(categoryOf({ party: "A CAFE", category: null }, [])).toBe("Other");
    // a seed matches the start of a word, not the middle of one
    expect(categoryOf({ party: "MYZEPTO", category: null }, [])).toBe("Other");
  });
});

describe("ruleFor", () => {
  it("prefers the spelling's own rule, then the longest that starts the same", () => {
    const rules = [rule("A CAFE", "Food out"), rule("A CAFE BAN", "Study"), rule("A CAFE BANDRA", null)];
    expect(ruleFor("A CAFE", rules)?.category).toBe("Food out");
    expect(ruleFor("A CAFE BANDRA WEST", rules)?.category).toBe("Study");
  });

  it("matches a short name only exactly", () => {
    expect(ruleFor("ABCD", [rule("ABC", "Food out")])).toBeNull();
    expect(ruleFor("ABC", [rule("ABC", "Food out")])?.category).toBe("Food out");
  });
});

describe("teach", () => {
  it("writes this spelling and every spelling a rule covers that starts the same", () => {
    const rules = [rule("ZEPTO MAR", "Groceries"), rule("ZEPTO MARKETPLA", "Groceries"), rule("A CAFE", "Food out")];
    expect(teach("VIN*Zepto", "Shopping", rules)).toEqual([
      { party_key: "ZEPTO", category: "Shopping" },
      { party_key: "ZEPTO MAR", category: "Shopping" },
      { party_key: "ZEPTO MARKETPLA", category: "Shopping" },
    ]);
  });

  it("leaves no older spelling outranking the new rule", () => {
    const rules = [rule("ZEPTO MARKETPLA", "Groceries")];
    const after = [...rules.filter((r) => r.party_key !== "ZEPTO MARKETPLA"), ...teach("ZEPTO", "Shopping", rules)];
    for (const party of ["ZEPTO", "ZEPTO MAR", "ZEPTO MARKETPLA"]) expect(categoryOf({ party, category: null }, after)).toBe("Shopping");
  });
});

describe("hasCategory and spent", () => {
  const e = (direction: "out" | "in", kind: "upi" | "transfer" | "emi" | "charge" | "cash", amount_paise: number) => ({ direction, kind, amount_paise });

  it("sorts spends into categories and gives the rest their own lines", () => {
    expect(hasCategory(e("out", "upi", 1))).toBe(true);
    expect(hasCategory(e("out", "cash", 1))).toBe(true);
    for (const kind of ["transfer", "emi", "charge"] as const) expect(hasCategory(e("out", kind, 1))).toBe(false);
    expect(hasCategory(e("in", "upi", 1))).toBe(false);
  });

  it("adds up money out, transfers aside", () => {
    expect(spent([e("out", "upi", 43_200), e("out", "emi", 100_000), e("out", "transfer", 500_000), e("in", "upi", 320_000)])).toBe(143_200);
  });
});

describe("rupees", () => {
  it("writes Indian grouping, with paise only when there are some", () => {
    expect(rupees(15_000_000)).toBe("₹1,50,000");
    expect(rupees(200_360)).toBe("₹2,003.60");
    expect(rupees(5_000)).toBe("₹50");
  });
});
