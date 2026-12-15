import { describe, expect, it } from "vitest";
import { partyKey } from "./icici.ts";
import {
  addMonths,
  asksOneOff,
  categoryOf,
  goalMonth,
  hasCategory,
  isMonthly,
  isTransfer,
  month,
  overPace,
  paidBack,
  people,
  readGoals,
  recurring,
  retimeGoal,
  rolesOf,
  ruleFor,
  rupees,
  setAside,
  spent,
  teach,
  week,
  type Goal,
  type MoneyRow,
} from "./money.ts";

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
    expect(teach("VIN*Zepto", { category: "Shopping" }, rules)).toEqual([
      { party_key: "ZEPTO", category: "Shopping" },
      { party_key: "ZEPTO MAR", category: "Shopping" },
      { party_key: "ZEPTO MARKETPLA", category: "Shopping" },
    ]);
  });

  it("leaves no older spelling outranking the new rule", () => {
    const rules = [rule("ZEPTO MARKETPLA", "Groceries")];
    const after = [...rules.filter((r) => r.party_key !== "ZEPTO MARKETPLA"), ...teach("ZEPTO", { category: "Shopping" }, rules)];
    for (const party of ["ZEPTO", "ZEPTO MAR", "ZEPTO MARKETPLA"]) expect(categoryOf({ party, category: null }, after)).toBe("Shopping");
  });
});

let made = 0;
/** A spend, as the Mac writes it from a text. */
const row = (party: string, amount_paise: number, date: string, extra: Partial<MoneyRow> = {}): MoneyRow => {
  made += 1;
  return {
    id: `e${made}`,
    key: `rrn:${made}`,
    account: "savings",
    direction: "out",
    kind: "upi",
    date,
    amount_paise,
    party,
    category: null,
    monthly: null,
    one_off: null,
    reverses: null,
    settles: null,
    ...extra,
  };
};

describe("hasCategory and isTransfer", () => {
  const day = "2026-10-07";

  it("sorts spends into categories and gives the rest their own lines", () => {
    expect(hasCategory(row("A CAFE", 1, day))).toBe(true);
    expect(hasCategory(row("Cash", 1, day, { account: "cash", kind: "cash" }))).toBe(true);
    for (const kind of ["transfer", "emi", "charge"] as const) expect(hasCategory(row("A NAME", 1, day, { kind }))).toBe(false);
    expect(hasCategory(row("A FRIEND", 1, day, { direction: "in" }))).toBe(false);
  });

  it("holds money sent to an account, or taken out at a branch, as a transfer until it's given a category", () => {
    expect(isTransfer(row("Acct XX1234", 1, day, { kind: "transfer" }))).toBe(true);
    expect(isTransfer(row("Cash at a branch", 1, day, { kind: "cash" }))).toBe(true);
    expect(isTransfer(row("Cash", 1, day, { account: "cash", kind: "cash" }))).toBe(false);
    const counted = row("Acct XX1234", 1, day, { kind: "transfer", category: "Travel" });
    expect(isTransfer(counted)).toBe(false);
    expect(hasCategory(counted)).toBe(true);
  });
});

describe("rolesOf, spent and paidBack", () => {
  const cafe = row("A CAFE", 80_000, "2026-10-06");
  const zepto = row("ZEPTO", 43_200, "2026-10-07");
  const entries = [
    cafe,
    zepto,
    row("Acct XX1234", 500_000, "2026-10-06", { kind: "transfer" }),
    row("UPI reversal", 43_200, "2026-10-07", { direction: "in", kind: "refund", reverses: zepto.key }),
    row("A CAFE BANDRA", 12_000, "2026-10-07", { direction: "in" }),
    row("A STRANGER", 100_000, "2026-10-07", { direction: "in" }),
    row("A ROOMMATE", 40_000, "2026-10-07", { direction: "in", settles: cafe.id }),
    row("A PARENT", 1_000_000, "2026-10-05", { direction: "in", kind: "transfer" }),
  ];
  const roles = rolesOf(entries, []);

  it("says what each entry does: a reversal cancels its payment, and money from a name already paid is a refund", () => {
    expect(entries.map((e) => roles.get(e.id))).toEqual(["spend", "cancelled", "transfer", "reversal", "refund", "income", "settles", "income"]);
  });

  it("adds up spending, less refunds and paid-back payments", () => {
    // 800 at the cafe, less its 120 refund and the 400 paid back; the reversed Zepto order counts nowhere.
    expect(spent(entries, roles)).toBe(28_000);
    expect(paidBack(entries, roles)).toEqual(new Map([[cafe.id, 40_000]]));
  });

  it("takes money from a person as theirs, not a refund", () => {
    const pair = [row("A FRIEND", 30_000, "2026-10-06"), row("A FRIEND", 10_000, "2026-10-07", { direction: "in" })];
    expect(rolesOf(pair, []).get(pair[1].id)).toBe("refund");
    expect(rolesOf(pair, [{ party_key: "A FRIEND", category: null, person: "A FRIEND" }]).get(pair[1].id)).toBe("person");
  });
});

describe("the credit card in use or not", () => {
  const coffee = row("A CAFE", 25_000, "2026-10-03", { account: "credit" });
  const back = row("A CAFE", 5_000, "2026-10-04", { account: "credit", direction: "in", kind: "refund" });
  const bill = row("Credit card bill", 20_000, "2026-10-05", { kind: "emi" });
  const loan = row("Loan EMI", 300_000, "2026-10-05", { kind: "emi" });
  const entries = [coffee, back, bill, loan];

  it("off: the card's own entries count nowhere, and its bill is the spend", () => {
    const roles = rolesOf(entries, []);
    expect([coffee, back, bill, loan].map((e) => roles.get(e.id))).toEqual(["card", "card", "spend", "spend"]);
    expect(spent(entries, roles)).toBe(320_000);
  });

  it("in use: the card's spends and refunds count, and its bill is a transfer", () => {
    const roles = rolesOf(entries, [], true);
    expect([coffee, back, bill, loan].map((e) => roles.get(e.id))).toEqual(["spend", "refund", "transfer", "spend"]);
    expect(spent(entries, roles)).toBe(320_000);
  });

  it("sets last month's bill aside only while the card is off", () => {
    const september = [row("Credit card bill", 20_000, "2026-09-05", { kind: "emi" })];
    const aside = (cardInUse: boolean) => month({ entries: september, upcoming: [], rules: [], budget: 1_000_000, today: "2026-10-01", cardInUse }).setAside;
    expect(aside(false)).toBe(20_000);
    expect(aside(true)).toBe(0);
  });
});

describe("people", () => {
  it("keeps one balance under every name of a person: paid to them, less what they sent", () => {
    const lent = row("RAHUL K", 10_000, "2026-10-01");
    const entries = [
      row("RAHUL K", 30_000, "2026-10-02"),
      row("Acct XX1234", 200_000, "2026-10-03", { kind: "transfer" }),
      row("RAHUL KUMAR", 50_000, "2026-10-04", { direction: "in" }),
      // Paid back one payment: it comes off that payment instead.
      row("RAHUL K", 20_000, "2026-10-05", { direction: "in", settles: lent.id }),
      // Reversed: never paid.
      row("RAHUL K", 5_000, "2026-10-06", { key: "rrn:rev-me" }),
      row("UPI reversal", 5_000, "2026-10-06", { direction: "in", kind: "refund", reverses: "rrn:rev-me" }),
      lent,
      row("A CAFE", 12_000, "2026-10-06"),
    ];
    const rules = [
      { party_key: "RAHUL K", category: null, person: "Rahul" },
      { party_key: partyKey("Acct XX1234"), category: null, person: "Rahul" },
    ];
    expect(people(entries, rules, rolesOf(entries, rules))).toEqual([{ name: "Rahul", paid: 240_000, received: 50_000 }]);
  });
});

describe("rupees", () => {
  it("writes Indian grouping, with paise only when there are some", () => {
    expect(rupees(15_000_000)).toBe("₹1,50,000");
    expect(rupees(200_360)).toBe("₹2,003.60");
    expect(rupees(5_000)).toBe("₹50");
  });
});

describe("isMonthly", () => {
  it("counts autopays, standing instructions and EMIs without being told", () => {
    for (const kind of ["autopay", "standing", "emi"] as const) expect(isMonthly(row("AN APP", 1, "2026-10-01", { kind }), [])).toBe(true);
    expect(isMonthly(row("A CAFE", 1, "2026-10-01"), [])).toBe(false);
  });

  it("takes the name's rule, and the entry's own mark over that", () => {
    const rules = [{ party_key: "A LANDLORD", category: null, monthly: true }];
    expect(isMonthly(row("A LANDLORD", 1, "2026-10-01"), rules)).toBe(true);
    expect(isMonthly(row("A LANDLORD", 1, "2026-10-01", { monthly: false }), rules)).toBe(false);
    expect(isMonthly(row("AN APP", 1, "2026-10-01", { kind: "autopay" }), [{ party_key: "AN APP", category: null, monthly: false }])).toBe(false);
  });

  it("never counts a transfer, money in or a one-off", () => {
    expect(isMonthly(row("A FRIEND", 1, "2026-10-01", { kind: "transfer", monthly: true }), [])).toBe(false);
    expect(isMonthly(row("A LENDER", 1, "2026-10-01", { kind: "emi", one_off: true }), [])).toBe(false);
    expect(isMonthly(row("AN APP", 1, "2026-10-01", { kind: "autopay", direction: "in" }), [])).toBe(false);
  });
});

describe("addMonths", () => {
  it("keeps the day inside the month it lands in", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-10-05", 1)).toBe("2026-11-05");
    expect(addMonths("2026-12-20", 1)).toBe("2027-01-20");
    expect(addMonths("2026-10-01", -1)).toBe("2026-09-01");
  });
});

describe("setAside", () => {
  const rules = [{ party_key: "A LANDLORD", category: null, monthly: true }];
  const september = [row("A LANDLORD", 800_000, "2026-09-05"), row("AN APP", 19_900, "2026-09-20", { kind: "autopay" }), row("A CAFE", 12_000, "2026-09-12")];

  it("keeps back last month's monthly payments until they're paid, from the 1st", () => {
    expect(setAside(september, [], rules, "2026-10-01")).toEqual([
      { party: "A LANDLORD", paise: 800_000, due: "2026-10-05", announced: false },
      { party: "AN APP", paise: 19_900, due: "2026-10-20", announced: false },
    ]);
  });

  it("takes the announced amount and day over last month's", () => {
    const upcoming = [{ due: "2026-10-20", amount_paise: 24_900, party: "AN APP" }];
    expect(setAside(september, upcoming, rules, "2026-10-07")).toContainEqual({ party: "AN APP", paise: 24_900, due: "2026-10-20", announced: true });
    expect(setAside(september, upcoming, rules, "2026-10-07")).toHaveLength(2);
  });

  it("lets a payment go once it's paid, under any spelling", () => {
    const paid = [...september, row("A LANDLORD BAN", 800_000, "2026-10-04")];
    expect(setAside(paid, [], rules, "2026-10-07").map((a) => a.party)).toEqual(["AN APP"]);
    const announced = [{ due: "2026-10-20", amount_paise: 19_900, party: "AN APP" }];
    expect(setAside([...september, row("AN APP", 19_900, "2026-10-20", { kind: "autopay" })], announced, [], "2026-10-21")).toEqual([]);
  });

  it("counts an announcement once, however many texts carry it, and only this month's", () => {
    const upcoming = [
      { due: "2026-10-12", amount_paise: 53_218, party: "A POWER CO" },
      { due: "2026-10-12", amount_paise: 53_218, party: "A POWER CO LTD" },
      { due: "2026-11-02", amount_paise: 10_000, party: "NEXT MONTH" },
    ];
    expect(setAside([], upcoming, [], "2026-10-07")).toEqual([{ party: "A POWER CO", paise: 53_218, due: "2026-10-12", announced: true }]);
  });
});

describe("month", () => {
  // Rent and an autopay from September, a one-off and a transfer in October.
  const entries = [
    row("A LANDLORD", 800_000, "2026-09-05"),
    row("AN APP", 19_900, "2026-09-20", { kind: "autopay" }),
    row("ZEPTO", 43_200, "2026-10-07"),
    row("A CAFE", 12_000, "2026-10-07"),
    row("A SHOP", 1_800_000, "2026-10-03", { one_off: true }),
    row("A FRIEND", 500_000, "2026-10-06", { kind: "transfer" }),
  ];
  const rules = [{ party_key: "A LANDLORD", category: null, monthly: true }];
  const upcoming = [{ due: "2026-10-20", amount_paise: 19_900, party: "AN APP" }];

  it("reads a known month: rent and the autopay set aside, the one-off outside, the transfer apart", () => {
    const m = month({ entries, upcoming, rules, budget: 1_500_000, today: "2026-10-07" });
    expect(m).toMatchObject({ spent: 1_855_200, oneOffs: 1_800_000, setAside: 819_900, daysLeft: 25, transfers: 500_000, moneyIn: 0 });
    // 15,000 - 552 - 8,199 = 6,249 left, over 25 days with today
    expect(m.left).toBe(624_900);
    expect(m.perDay).toBe(24_900);
  });

  it("goes over when spending passes the budget, with nothing a day", () => {
    const m = month({ entries: entries.map((e) => ({ ...e, one_off: null })), upcoming, rules, budget: 1_500_000, today: "2026-10-07" });
    expect(m.left).toBe(1_500_000 - 1_855_200 - 819_900);
    expect(m.perDay).toBe(0);
  });

  it("shows what's announced for next month without setting it aside", () => {
    const next = [...upcoming, { due: "2026-11-02", amount_paise: 50_000, party: "A GYM" }, { due: "2026-11-02", amount_paise: 50_000, party: "A GYM LTD" }];
    const m = month({ entries, upcoming: next, rules, budget: 1_500_000, today: "2026-10-07" });
    expect(m.later).toEqual([{ party: "A GYM", paise: 50_000, due: "2026-11-02", announced: true }]);
    expect(m.setAside).toBe(819_900);
  });

  it("gives no left or a day without a budget, and counts the last day as one", () => {
    expect(month({ entries, upcoming, rules, budget: null, today: "2026-10-07" })).toMatchObject({ left: null, perDay: null });
    expect(month({ entries: [], upcoming: [], rules: [], budget: 100_000, today: "2026-10-31" })).toMatchObject({ daysLeft: 1, perDay: 100_000 });
  });
});

describe("goals", () => {
  const laptop: Goal = { id: "g1", name: "Laptop", target_paise: 6_000_000, monthly_paise: 2_000_000, from: "2026-10-01", saved_paise: 0 };

  it("sets a goal's share aside on the 1st, until the last share tops it up to its target", () => {
    expect(goalMonth(laptop, "2026-09-30")).toMatchObject({ share: 0, saved: 0 });
    expect(goalMonth(laptop, "2026-10-07")).toMatchObject({ share: 2_000_000, saved: 2_000_000 });
    expect(goalMonth({ ...laptop, target_paise: 5_000_000 }, "2026-12-01")).toMatchObject({ share: 1_000_000, saved: 5_000_000 });
    expect(goalMonth(laptop, "2027-01-15")).toMatchObject({ share: 0, saved: 6_000_000 });
  });

  it("keeps what's saved when the monthly amount changes, and goes on from this month", () => {
    const changed = retimeGoal(laptop, 1_000_000, "2026-11-20");
    expect(changed).toMatchObject({ from: "2026-11-01", saved_paise: 2_000_000, monthly_paise: 1_000_000 });
    expect(goalMonth(changed, "2026-11-20")).toMatchObject({ share: 1_000_000, saved: 3_000_000 });
    expect(goalMonth(changed, "2026-12-01")).toMatchObject({ share: 1_000_000, saved: 4_000_000 });
  });

  it("takes each goal's share out of the month like a monthly payment", () => {
    const m = month({ entries: [], upcoming: [], rules: [], budget: 5_000_000, today: "2026-10-07", goals: [laptop] });
    expect(m).toMatchObject({ setAside: 2_000_000, left: 3_000_000 });
    expect(m.goals.map((g) => g.goal.name)).toEqual(["Laptop"]);
  });

  it("reads only whole goals back", () => {
    expect(readGoals([laptop, { ...laptop, id: "g2", monthly_paise: 0 }, { ...laptop, id: "g3", from: "2026-10-07" }, null, "x"])).toEqual([laptop]);
    expect(readGoals({ goals: [] })).toEqual([]);
  });
});

describe("overPace", () => {
  // The month above, this morning: ₹6,801 left over 25 days is ₹272 a day.
  const before = [
    row("A LANDLORD", 800_000, "2026-09-05"),
    row("AN APP", 19_900, "2026-09-20", { kind: "autopay" }),
    row("A SHOP", 1_800_000, "2026-10-03", { one_off: true }),
  ];
  const rules = [{ party_key: "A LANDLORD", category: null, monthly: true }];
  const upcoming = [{ due: "2026-10-20", amount_paise: 19_900, party: "AN APP" }];
  const today = "2026-10-07";
  const pace = (entries: MoneyRow[], budget: number | null = 1_500_000) => overPace({ entries: [...before, ...entries], upcoming, rules, budget, today });

  it("counts a goal's share before working out the day's pace", () => {
    const goal: Goal = { id: "g1", name: "Laptop", target_paise: 6_000_000, monthly_paise: 250_000, from: "2026-10-01", saved_paise: 0 };
    // ₹6,801 - ₹2,500 = ₹4,301 left over 25 days is ₹172 a day.
    expect(overPace({ entries: [...before, row("ZEPTO", 20_000, today)], upcoming, rules, budget: 1_500_000, today, goals: [goal] })).toEqual({ spent: 20_000, allowed: 17_200 });
  });

  it("passes this morning's a day once today's spend is over it", () => {
    expect(pace([row("ZEPTO", 20_000, today)])).toBeNull();
    expect(pace([row("ZEPTO", 20_000, today), row("A CAFE", 12_000, today)])).toEqual({ spent: 32_000, allowed: 27_200 });
  });

  it("leaves out monthly payments, EMIs, charges and one-offs, and takes off today's refunds", () => {
    expect(
      pace([
        row("A LANDLORD", 800_000, today),
        row("A LENDER", 900_000, today, { kind: "emi" }),
        row("A BANK", 50_000, today, { kind: "charge" }),
        row("A JEWELLER", 100_000, today, { one_off: true }),
      ])
    ).toBeNull();
    expect(pace([row("ZEPTO", 32_000, today), row("ZEPTO", 10_000, today, { direction: "in", kind: "refund" })])).toBeNull();
  });

  it("says nothing without a budget", () => {
    expect(pace([row("ZEPTO", 900_000, today)], null)).toBeNull();
  });
});

describe("week", () => {
  const today = "2026-10-11";
  const entries = [
    row("A SHOP", 100_000, "2026-10-04"),
    row("A SHOP", 999_000, "2026-09-27"),
    row("A FRIEND", 500_000, "2026-10-06", { kind: "transfer" }),
    row("ZEPTO", 43_200, "2026-10-07"),
    row("A CAFE", 12_000, "2026-10-07"),
    row("ZOMATO", 30_000, "2026-10-10"),
    row("ZOMATO", 10_000, "2026-10-11", { direction: "in", kind: "refund" }),
  ];

  it("totals the 7 days to today against the 7 before, transfers apart and refunds off", () => {
    expect(week(entries, [], today)).toEqual({ spent: 75_200, before: 100_000, top: { category: "Groceries", paise: 43_200 } });
  });

  it("takes what came back off its category, a paid-back payment off the payment's", () => {
    const dinner = row("A RESTAURANT", 90_000, "2026-10-09", { category: "Food out" });
    const back = row("A FRIEND", 45_000, "2026-10-10", { direction: "in", settles: dinner.id });
    expect(week([...entries, dinner, back], [], today).top).toEqual({ category: "Food out", paise: 65_000 });
  });

  it("has no top category in a week with nothing spent", () => {
    expect(week([], [], today)).toEqual({ spent: 0, before: 0, top: null });
  });
});

describe("asksOneOff", () => {
  it("asks once about a spend over ₹15,000 that isn't monthly", () => {
    expect(asksOneOff(row("A SHOP", 1_500_001, "2026-10-03"), [])).toBe(true);
    expect(asksOneOff(row("A SHOP", 1_500_000, "2026-10-03"), [])).toBe(false);
    expect(asksOneOff(row("A SHOP", 1_800_000, "2026-10-03", { one_off: false }), [])).toBe(false);
    expect(asksOneOff(row("A LENDER", 1_800_000, "2026-10-03", { kind: "emi" }), [])).toBe(false);
    expect(asksOneOff(row("A FRIEND", 1_800_000, "2026-10-03", { kind: "transfer" }), [])).toBe(false);
  });
});

describe("recurring", () => {
  const sub = (ref: string, party: string, frequency: "monthly" | "yearly" | "as presented", extra = {}) => ({
    ref,
    party,
    currency: "INR",
    max_amount: 19_900,
    frequency,
    starts: null,
    ends: null,
    ended_on: null,
    ...extra,
  });

  it("lists running mandates and monthly payments with their monthly cost and next due day", () => {
    const lines = recurring({
      subscriptions: [
        sub("si:1", "AN APP", "monthly"),
        sub("mandate:A CLOUD", "A CLOUD", "yearly", { max_amount: 120_000 }),
        sub("si:2", "AN OLD APP", "monthly", { ended_on: "2026-09-01" }),
        sub("mandate:A US APP", "A US APP", "as presented", { currency: "USD", max_amount: 999 }),
      ],
      entries: [
        row("VSI*AN APP", 19_900, "2026-09-20", { kind: "standing" }),
        row("A CLOUD", 120_000, "2026-03-01", { kind: "autopay" }),
        row("A LANDLORD", 800_000, "2026-09-05"),
        row("A LANDLORD", 800_000, "2026-08-05"),
      ],
      upcoming: [{ due: "2026-10-20", amount_paise: 19_900, party: "AN APP" }],
      rules: [{ party_key: "A LANDLORD", category: null, monthly: true }],
      today: "2026-10-07",
    });
    expect(lines).toEqual([
      { party: "A LANDLORD", paid: 800_000, every: "month", perMonth: 800_000, next: "2026-10-05", ceiling: null },
      { party: "AN APP", paid: 19_900, every: "month", perMonth: 19_900, next: "2026-10-20", ceiling: { currency: "INR", amount: 19_900 } },
      { party: "A CLOUD", paid: 120_000, every: "year", perMonth: 10_000, next: "2027-03-01", ceiling: { currency: "INR", amount: 120_000 } },
      { party: "A US APP", paid: null, every: null, perMonth: null, next: null, ceiling: { currency: "USD", amount: 999 } },
    ]);
  });
});
