import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";
import type { Entry, Event } from "../../packages/core/src/icici.ts";
import { uploadEvents } from "./money.mjs";

/**
 * The Mac's upload against the local Supabase (npm run db:rehearse), as the service role: the
 * unique key and the skipped duplicates are the database's own. The ordinary test run skips it.
 */

const API = process.env.REHEARSAL_API_URL;
const KEY = process.env.REHEARSAL_SERVICE_KEY;
const PIN = `money-${Date.now()}`;
const AT = "2026-12-13T08:00:00.000Z";

const cafe: Entry = { account: "savings", direction: "out", kind: "upi", date: "2026-12-13", paise: 25_000, party: "A Cafe", ref: "rrn:111111111111" };
const items = (...events: Event[]) => events.map((event) => ({ event, at: AT }));
const entry = (e: Entry): Event => ({ type: "entry", entry: e });

describe.skipIf(!API || !KEY)("uploadEvents on the local database", () => {
  const supabase = createClient(API ?? "http://127.0.0.1:54321", KEY ?? "none", { auth: { persistSession: false } });
  const rows = async () =>
    (await supabase.from("money_entries").select("key, kind, party, source").eq("device_id", PIN).order("key")).data ?? [];

  afterAll(async () => {
    for (const table of ["money_entries", "money_upcoming", "money_subscriptions"])
      await supabase.from(table).delete().eq("device_id", PIN);
  });

  it("stores one payment once, by text, then email, then a re-read", async () => {
    expect((await uploadEvents({ supabase, pin: PIN, items: items(entry(cafe)), source: "text" })).added).toEqual(["rrn:111111111111"]);
    const email = entry({ ...cafe, party: "A CAFE PRIVATE LIMITED" });
    expect((await uploadEvents({ supabase, pin: PIN, items: items(email), source: "email" })).added).toEqual([]);
    expect((await uploadEvents({ supabase, pin: PIN, items: items(entry(cafe)), source: "text" })).added).toEqual([]);
    expect(await rows()).toEqual([{ key: "rrn:111111111111", kind: "upi", party: "A Cafe", source: "text" }]);
  });

  it("turns a card bill paid by net banking into one EMI", async () => {
    const paid: Entry = { account: "savings", direction: "out", kind: "transfer", date: "2026-11-25", paise: 1_785_786, party: "Net banking transfer", ref: null };
    const received: Event = { type: "confirm", kind: "emi", date: "2026-11-25", paise: 1_785_786, party: "Credit card bill" };
    const { waiting } = await uploadEvents({ supabase, pin: PIN, items: items(entry(paid), received), source: "text" });
    expect(waiting).toEqual([]);
    expect((await rows()).filter((r) => r.kind !== "upi")).toEqual([
      { key: "savings|out|2026-11-25|1785786|NET BANK", kind: "emi", party: "Credit card bill", source: "text" },
    ]);
  });

  it("holds a bill's name until its debit arrives", async () => {
    const named: Event = { type: "confirm", kind: "bill", date: "2026-12-02", paise: 29_900, party: "A Telco" };
    const first = await uploadEvents({ supabase, pin: PIN, items: items(named), source: "text" });
    expect(first.waiting).toHaveLength(1);
    const debit: Entry = { account: "savings", direction: "out", kind: "bill", date: "2026-12-02", paise: 29_900, party: "Bill pay", ref: null };
    await uploadEvents({ supabase, pin: PIN, items: [...items(entry(debit)), ...first.waiting], source: "text" });
    expect((await rows()).find((r) => r.kind === "bill")).toMatchObject({ party: "A Telco" });
  });

  it("keeps one announced payment, and a subscription with its end", async () => {
    const soon: Event = { type: "upcoming", due: "2026-12-20", paise: 19_900, party: "An App" };
    const start: Event = { type: "subscription", party: "An App", currency: "INR", max: 1_500_000, frequency: "yearly", starts: "2026-12-09", ends: null, ref: "si:Abc123Def4" };
    await uploadEvents({ supabase, pin: PIN, items: items(soon, start), source: "text" });
    await uploadEvents({ supabase, pin: PIN, items: items(soon, { type: "subscriptionEnd", party: "An App", ref: "si:Abc123Def4" }), source: "email" });
    const upcoming = await supabase.from("money_upcoming").select("key").eq("device_id", PIN);
    const subs = await supabase.from("money_subscriptions").select("ref, ended_on").eq("device_id", PIN);
    expect(upcoming.data).toHaveLength(1);
    expect(subs.data).toEqual([{ ref: "si:Abc123Def4", ended_on: "2026-12-13" }]);
  });
});
