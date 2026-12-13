import { describe, expect, it } from "vitest";
import type { Entry, Event } from "../../packages/core/src/icici.ts";
import { matchConfirm, planUpload, shiftDay } from "./money.mjs";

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
