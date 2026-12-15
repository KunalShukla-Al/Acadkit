import { describe, expect, it } from "vitest";
import { notYetSent } from "./jobq.ts";
import type { Goal, MoneyRow } from "./money-core.generated.js";
import { cardSpends, paceNudge, proposedPayments, statementReminder, unreadMessages, weekSummary, type Ledger } from "./money.ts";

const NOW = Date.parse("2026-12-13T20:00:00+05:30");

describe("proposedPayments", () => {
  it("asks once a payment the Mac's model read, with its amount and name, and lets older ones be", () => {
    const rows = [
      { key: "payment:aaaa", created_at: "2026-12-13T08:35:00.000Z", payload: { paise: 125_050, party: "A CAFE", direction: "out" as const } },
      { key: "payment:bbbb", created_at: "2026-12-11T08:35:00.000Z", payload: { paise: 50_000, party: "A FRIEND", direction: "in" as const } },
    ];
    expect(proposedPayments("1234", rows, NOW)).toEqual([
      {
        device_id: "1234",
        kind: "money_proposal",
        ref: "money_proposal|payment:aaaa",
        title: "A payment to confirm",
        body: "₹1,251 to A CAFE, from a message no rule could read. Add it in Money if it's right.",
        url: "/money",
      },
    ]);
    expect(proposedPayments("1234", [{ ...rows[1], created_at: "2026-12-13T10:00:00.000Z" }], NOW)[0].body).toMatch(/^₹500 from A FRIEND,/);
  });
});

describe("unreadMessages", () => {
  it("says when each unread message came, and nothing of what it said", () => {
    expect(unreadMessages("1234", { version: 1, at: ["2026-12-13T08:35:00.000Z"] }, NOW)).toEqual([
      {
        device_id: "1234",
        kind: "money_unread",
        ref: "money_unread|2026-12-13T08:35:00.000Z",
        title: "A message from ICICI wasn't read",
        body: "It came at 14:05, so no payment was logged from it. It's kept on your Mac.",
        url: "/",
      },
    ]);
  });

  it("names the day for one that came yesterday", () => {
    const [msg] = unreadMessages("1234", { at: ["2026-12-12T17:00:00.000Z"] }, NOW);
    expect(msg.body).toMatch(/^It came at Sat 22:30,/);
  });

  it("leaves out texts past a day, and a file that isn't there", () => {
    expect(unreadMessages("1234", { at: ["2026-12-11T08:35:00.000Z", "not a time"] }, NOW)).toEqual([]);
    expect(unreadMessages("1234", null, NOW)).toEqual([]);
  });
});

describe("statementReminder", () => {
  it("asks once on Sunday morning, while Money has entries", () => {
    expect(statementReminder("1234", "2026-12-20", 0, 9, true)).toEqual([
      {
        device_id: "1234",
        kind: "money_statement",
        ref: "money_statement|2026-12-20",
        title: "This week's statement",
        body: "Download it in iMobile and save it to Downloads on the Mac. Money adds what texts and emails missed.",
        url: "/money",
      },
    ]);
  });

  it("says nothing on other days, other hours, or before Money is used", () => {
    expect(statementReminder("1234", "2026-12-19", 6, 9, true)).toEqual([]);
    expect(statementReminder("1234", "2026-12-20", 0, 8, true)).toEqual([]);
    expect(statementReminder("1234", "2026-12-20", 0, 12, true)).toEqual([]);
    expect(statementReminder("1234", "2026-12-20", 0, 9, false)).toEqual([]);
  });
});

let made = 0;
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

describe("paceNudge", () => {
  // ₹9,300 a month and nothing spent before today: ₹300 a day for the 31 days of October.
  const ledger = (entries: MoneyRow[], budget: number | null = 930_000, goals: Goal[] = []): Ledger => ({ entries, rules: [], upcoming: [], budget, cardInUse: false, goals });

  it("goes once today's spend passes this morning's a day, under one ref for the day", () => {
    expect(paceNudge("1234", "2026-10-01", ledger([row("ZEPTO", 25_000, "2026-10-01")]))).toEqual([]);
    expect(paceNudge("1234", "2026-10-01", ledger([row("ZEPTO", 25_000, "2026-10-01"), row("A CAFE", 12_050, "2026-10-01")]))).toEqual([
      {
        device_id: "1234",
        kind: "money_pace",
        ref: "money_pace|2026-10-01",
        title: "Over today's pace",
        body: "₹371 spent today, against ₹300 a day.",
        url: "/money",
      },
    ]);
  });

  it("counts a goal's share before the day's pace", () => {
    // ₹9,300 less ₹3,100 for a goal leaves ₹200 a day, so ₹250 today is over it.
    const goal: Goal = { id: "g1", name: "Laptop", target_paise: 6_000_000, monthly_paise: 310_000, from: "2026-10-01", saved_paise: 0 };
    expect(paceNudge("1234", "2026-10-01", ledger([row("ZEPTO", 25_000, "2026-10-01")], 930_000, [goal]))[0]?.body).toBe("₹250 spent today, against ₹200 a day.");
  });

  it("sends none for a second payment that day, once the first nudge went", () => {
    const today = [row("ZEPTO", 25_000, "2026-10-01"), row("A CAFE", 12_050, "2026-10-01")];
    const sent = paceNudge("1234", "2026-10-01", ledger(today));
    const later = paceNudge("1234", "2026-10-01", ledger([...today, row("A SHOP", 40_000, "2026-10-01")]));
    expect(notYetSent(later, sent)).toEqual([]);
    expect(notYetSent(paceNudge("1234", "2026-10-02", ledger([row("ZEPTO", 32_000, "2026-10-02")])), sent)).toHaveLength(1);
  });

  it("says when nothing is left, and nothing without a budget", () => {
    const spree = [row("A SHOP", 930_000, "2026-09-30"), row("A SHOP", 931_000, "2026-10-01"), row("ZEPTO", 5_000, "2026-10-02")];
    expect(paceNudge("1234", "2026-10-02", ledger(spree))[0].body).toBe("₹50 spent today, with nothing left this month.");
    expect(paceNudge("1234", "2026-10-02", ledger(spree, null))).toEqual([]);
  });
});

describe("weekSummary", () => {
  const entries = [row("A SHOP", 100_000, "2026-10-04"), row("ZEPTO", 43_200, "2026-10-07"), row("ZOMATO", 30_000, "2026-10-10")];
  const ledger: Ledger = { entries, rules: [], upcoming: [], budget: null, cardInUse: false, goals: [] };

  it("sends the week against the last on Sunday evening, with the biggest category", () => {
    expect(weekSummary("1234", "2026-10-11", 0, 20, ledger)).toEqual([
      {
        device_id: "1234",
        kind: "money_week",
        ref: "money_week|2026-10-11",
        title: "This week",
        body: "₹732 spent, ₹268 less than last week. Most on Groceries: ₹432.",
        url: "/money",
      },
    ]);
  });

  it("reads a first week, and says nothing for two empty ones or before Sunday 20:00", () => {
    expect(weekSummary("1234", "2026-10-11", 0, 21, { ...ledger, entries: entries.slice(1) })[0].body).toBe(
      "₹732 spent, nothing the week before. Most on Groceries: ₹432."
    );
    expect(weekSummary("1234", "2026-10-25", 0, 20, ledger)).toEqual([]);
    expect(weekSummary("1234", "2026-10-11", 0, 19, ledger)).toEqual([]);
    expect(weekSummary("1234", "2026-10-10", 6, 20, ledger)).toEqual([]);
  });
});

describe("cardSpends", () => {
  const now = Date.parse("2026-10-07T12:00:00Z");
  const spends = [
    { id: "c1", amount_paise: 25_000, logged_at: "2026-10-07T09:00:00Z" },
    { id: "c2", amount_paise: 9_900, logged_at: "2026-10-05T09:00:00Z" },
  ];

  it("tells each card spend of the last day while the card isn't in use, by amount alone", () => {
    expect(cardSpends("1234", spends, false, now)).toEqual([
      {
        device_id: "1234",
        kind: "money_card",
        ref: "money_card|c1",
        title: "A credit card payment",
        body: "₹250 went on the credit card, which Money has as not in use, so it isn't counted. Using the card again? Switch it on under Budget.",
        url: "/money",
      },
    ]);
  });

  it("says nothing while the card is in use", () => {
    expect(cardSpends("1234", spends, true, now)).toEqual([]);
  });
});
