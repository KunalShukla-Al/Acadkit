import { describe, expect, it } from "vitest";
import type { Entry, Event } from "../../packages/core/src/icici.ts";
import { keepWaiting, matchConfirm, planUpload, readTexts, shiftDay, unreadTimes } from "./money.mjs";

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
});
