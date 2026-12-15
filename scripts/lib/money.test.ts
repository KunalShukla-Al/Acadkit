import { describe, expect, it } from "vitest";
import type { Entry, Event } from "../../packages/core/src/icici.ts";
import { emlx } from "./fixtures/emlx.ts";
import { keepWaiting, matchConfirm, matchPlaceholders, missed, planUpload, readEmails, readTexts, shiftDay, unreadTimes } from "./money.mjs";

const AT = "2026-12-13T08:00:00.000Z";

const cafe: Entry = { account: "savings", direction: "out", kind: "upi", date: "2026-12-13", paise: 25_000, party: "A Cafe", ref: "rrn:111111111111" };
const entry = (e: Entry, at = AT) => ({ event: { type: "entry", entry: e } as Event, at });

describe("planUpload", () => {
  it("turns a payment into a row keyed like every other copy of it", () => {
    expect(planUpload("1234", [entry(cafe)], "text").entries).toEqual([
      {
        device_id: "1234",
        key: "rrn:111111111111",
        account: "savings",
        direction: "out",
        kind: "upi",
        date: "2026-12-13",
        amount_paise: 25_000,
        party: "A Cafe",
        reverses: null,
        source: "text",
        logged_at: AT,
      },
    ]);
  });

  it("keeps the first copy of a payment the batch holds twice", () => {
    const later = entry({ ...cafe, party: "A CAFE PRIVATE LIMITED" }, "2026-12-13T08:01:00.000Z");
    expect(planUpload("1234", [entry(cafe), later], "email").entries.map((r) => r.party)).toEqual(["A Cafe"]);
  });

  it("keys a payment without a reference on its account, day, amount and name", () => {
    const card: Entry = { account: "savings", direction: "out", kind: "card", date: "2026-12-13", paise: 9_900, party: "VIN*APPLESERV", ref: null };
    expect(planUpload("1234", [entry(card)], "text").entries[0].key).toBe("savings|out|2026-12-13|9900|APPLESER");
  });

  it("keeps a reversal's link to the payment it undoes", () => {
    const back: Entry = { ...cafe, direction: "in", kind: "refund", ref: "reversal:111111111111", reverses: "rrn:111111111111" };
    expect(planUpload("1234", [entry(back)], "text").entries[0]).toMatchObject({ key: "reversal:111111111111", reverses: "rrn:111111111111" });
  });

  it("writes an announced payment once however often it's announced", () => {
    const soon = { event: { type: "upcoming", due: "2026-12-20", paise: 19_900, party: "An App" } as Event, at: AT };
    expect(planUpload("1234", [soon, soon], "text").upcoming).toEqual([
      { device_id: "1234", key: "2026-12-20|19900|AN APP", due: "2026-12-20", amount_paise: 19_900, party: "An App" },
    ]);
  });

  it("writes a subscription, and its end on the day in India", () => {
    const start: Event = { type: "subscription", party: "An App", currency: "USD", max: 15_000, frequency: "as presented", starts: "2026-12-09", ends: null, ref: "si:Abc123Def4" };
    const stop: Event = { type: "subscriptionEnd", party: "An App", ref: "si:Abc123Def4" };
    const plan = planUpload("1234", [{ event: start, at: AT }, { event: stop, at: "2026-12-13T20:00:00.000Z" }], "text");
    expect(plan.subscriptions[0]).toMatchObject({ ref: "si:Abc123Def4", currency: "USD", max_amount: 15_000, ends: null });
    expect(plan.ends).toEqual([{ ref: "si:Abc123Def4", ended_on: "2026-12-14" }]);
  });

  it("writes nothing for a notice or a standing instruction's repeat", () => {
    const plan = planUpload(
      "1234",
      [
        { event: { type: "notice" }, at: AT },
        { event: { type: "confirm", kind: "standing", date: "2026-12-02", paise: 7_500, party: "An App" }, at: AT },
      ],
      "text"
    );
    expect(plan).toEqual({ entries: [], upcoming: [], subscriptions: [], ends: [], confirms: [] });
  });

  it("holds a bill's or card bill's confirmation for the entry it names", () => {
    const named = { event: { type: "confirm", kind: "bill", date: "2026-12-02", paise: 29_900, party: "A Telco" } as Event, at: AT };
    expect(planUpload("1234", [named], "text").confirms).toEqual([named]);
  });
});

describe("matchConfirm", () => {
  const bill = { kind: "bill" as const, date: "2026-12-02", paise: 29_900, party: "A Telco" };

  it("picks the entry of the right kind nearest the confirmation's day", () => {
    const rows = [
      { id: "a", date: "2026-12-01", kind: "bill" },
      { id: "b", date: "2026-12-02", kind: "upi" },
      { id: "c", date: "2026-12-02", kind: "bill" },
    ];
    expect(matchConfirm(bill, rows)?.id).toBe("c");
  });

  it("takes a card bill paid by net banking as the EMI it is", () => {
    const emi = { kind: "emi" as const, date: "2026-11-25", paise: 1_785_786, party: "Credit card bill" };
    expect(matchConfirm(emi, [{ id: "t", date: "2026-11-25", kind: "transfer" }])?.id).toBe("t");
  });

  it("finds nothing before the debit itself is stored", () => {
    expect(matchConfirm(bill, [{ id: "x", date: "2026-12-02", kind: "card" }])).toBeNull();
  });
});

describe("shiftDay", () => {
  it("crosses months and years", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("readTexts", () => {
  // 13 Dec 2026, 13:30 in India, as Messages counts it: nanoseconds from 2001.
  const DATE = 818_841_600_000_000_000;
  const RENT = "ICICI Bank Acct XX000 debited for Rs 17250.00 on 01-Dec-26; A LANDLORD credited. UPI:111111111111. Call 1800XXXX for dispute.";

  it("parses each new text, keeps the ones it can't, and gives the newest row", () => {
    const { items, unknown, last } = readTexts([
      { id: 41, date: DATE, text: RENT, body: "" },
      { id: 42, date: DATE, text: "ICICI Bank: a wording nobody has seen", body: "" },
      { id: 44, date: DATE, text: null, body: "" },
    ]);
    expect(items).toEqual([
      {
        at: "2026-12-13T08:00:00.000Z",
        event: {
          type: "entry",
          entry: { account: "savings", direction: "out", kind: "upi", date: "2026-12-01", paise: 1_725_000, party: "A LANDLORD", ref: "rrn:111111111111" },
        },
      },
    ]);
    expect(unknown).toEqual([
      { at: "2026-12-13T08:00:00.000Z", text: "ICICI Bank: a wording nobody has seen" },
      { at: "2026-12-13T08:00:00.000Z", text: null },
    ]);
    expect(last).toBe(44);
  });

  it("reads nothing from no rows", () => {
    expect(readTexts([])).toEqual({ items: [], unknown: [], last: 0 });
  });
});

describe("readEmails", () => {
  const upi = emlx({
    subject: "Alert for transaction through ICICI Bank iMobile",
    plain:
      "Dear Customer, You have successfully made a UPI payment of ₹ 630.0 using the iMobile app to A FRIEND . The payment was initiated from your ICICI bank account XXXXXXXX0000 through transaction ID 999999999999 on Aug 07, 2025 at 11:06 PM .",
  });

  it("parses each email, sent at its Date", () => {
    expect(readEmails([upi]).items).toEqual([
      {
        at: "2026-12-13T08:35:00.000Z",
        event: {
          type: "entry",
          entry: { account: "savings", direction: "out", kind: "upi", date: "2025-08-07", paise: 63_000, party: "A FRIEND", ref: "rrn:999999999999" },
        },
      },
    ]);
  });

  it("reads Gmail's second copy of an email once", () => {
    expect(readEmails([upi, upi]).items).toHaveLength(1);
  });

  it("keeps a payment email it can't read, with its subject", () => {
    const odd = emlx({ subject: "Transaction alert", id: "<2@icicibank.com>", date: "not a date", plain: "A wording nobody has seen." });
    expect(readEmails([odd], "2026-12-13T09:00:00.000Z")).toEqual({
      items: [],
      unknown: [{ at: "2026-12-13T09:00:00.000Z", text: "Transaction alert | A wording nobody has seen." }],
    });
  });
});

describe("keepWaiting", () => {
  it("drops a confirmation two days old", () => {
    const now = Date.parse("2026-12-13T12:00:00Z");
    const waiting = [{ at: "2026-12-11T13:00:00Z" }, { at: "2026-12-11T11:00:00Z" }];
    expect(keepWaiting(waiting, now)).toEqual([{ at: "2026-12-11T13:00:00Z" }]);
  });
});

describe("unreadTimes", () => {
  it("keeps the latest 20 arrival times and no text", () => {
    const lines = Array.from({ length: 25 }, (_, i) => ({ at: `t${i}`, text: "secret", source: "text" }));
    expect(unreadTimes(lines)).toEqual(lines.slice(5).map((l) => l.at));
  });

  it("leaves out a message the model proposed a payment for", () => {
    const lines = [
      { at: "t1", text: "secret", source: "text" },
      { at: "t2", text: "secret", source: "email", proposed: "payment:aaaa" },
    ];
    expect(unreadTimes(lines)).toEqual(["t1"]);
  });
});

/** A stored or new row, as the upload compares them. */
const stored = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  key: "rrn:111111111111",
  account: "savings",
  direction: "out",
  kind: "upi",
  amount_paise: 5_000,
  date: "2026-12-13",
  source: "text",
  logged_at: "2026-12-13T09:00:00Z",
  ...over,
});

describe("missed", () => {
  it("keeps a statement row with a reference: its key dedupes it", () => {
    expect(missed([stored({ key: "rrn:222222222222" })], [stored()])).toHaveLength(1);
  });

  it("drops a row without one that a stored payment matches within a day, each payment once", () => {
    const card = (date: string) => stored({ key: `savings|out|${date}|5000|ASHOPMAR`, kind: "card", date });
    const rows = [card("2026-12-14"), card("2026-12-14"), card("2026-12-20")];
    expect(missed(rows, [stored({ kind: "card", key: "savings|out|2026-12-13|5000|ASHOP" })])).toEqual([rows[1], rows[2]]);
  });

  it("matches only the same account, direction and amount", () => {
    const row = stored({ key: "savings|out|2026-12-13|5000|FEE" });
    expect(missed([row], [stored({ account: "credit" }), stored({ direction: "in" }), stored({ amount_paise: 5_001 })])).toEqual([row]);
  });
});

describe("matchPlaceholders", () => {
  const placeholder = (id: string, date: string, over: Record<string, unknown> = {}) =>
    stored({ id, key: `manual:${id}`, source: "manual", date, ...over });

  it("fills a UPI payment logged by hand with the first bank record of its amount within a day", () => {
    const row = stored({ date: "2026-12-14" });
    expect(matchPlaceholders([row], [placeholder("p1", "2026-12-13")])).toEqual({ fills: [{ id: "p1", row }], rest: [] });
  });

  it("takes the nearest day, and fills each placeholder once", () => {
    const rows = [stored({ key: "rrn:1", date: "2026-12-13" }), stored({ key: "rrn:2", date: "2026-12-13" }), stored({ key: "rrn:3", date: "2026-12-13" })];
    const { fills, rest } = matchPlaceholders(rows, [placeholder("far", "2026-12-12"), placeholder("near", "2026-12-13")]);
    expect(fills).toEqual([
      { id: "near", row: rows[0] },
      { id: "far", row: rows[1] },
    ]);
    expect(rest).toEqual([rows[2]]);
  });

  it("leaves other amounts, days, kinds and money in alone", () => {
    const rows = [
      stored({ amount_paise: 6_000 }),
      stored({ date: "2026-12-16" }),
      stored({ kind: "card" }),
      stored({ direction: "in" }),
    ];
    expect(matchPlaceholders(rows, [placeholder("p1", "2026-12-13")])).toEqual({ fills: [], rest: rows });
  });
});
