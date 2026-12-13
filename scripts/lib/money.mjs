/**
 * ICICI's parsed texts, emails and statement rows, written to the Money tables (migration 074,
 * docs/money.md). ICICI reports one payment up to three times: a text, an email, a statement row.
 * Each copy carries the same key, and a key already stored is skipped, so the first copy stays.
 */
import { entryKey, parseEmail, parseText, partyKey } from "../../packages/core/src/icici.ts";
import { readEmlx } from "./emlx.mjs";
import { appleTime, messageText } from "./messages.mjs";

/** The day in India for an ISO moment. */
const indianDay = (at) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** YYYY-MM-DD moved by `n` days. */
export function shiftDay(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * What a batch of parsed events writes. `items` are `{ event, at }`, `at` being when the text or
 * email arrived; `source` is text, email or statement. Notices write nothing. A standing
 * instruction's "processed" text repeats a debit that has its own text, so it writes nothing too.
 */
export function planUpload(pin, items, source) {
  const entries = new Map();
  const upcoming = new Map();
  const subscriptions = new Map();
  const ends = [];
  const confirms = [];
  for (const { event, at } of items) {
    if (event.type === "entry") {
      const e = event.entry;
      const key = entryKey(e);
      if (entries.has(key)) continue;
      entries.set(key, {
        device_id: pin,
        key,
        account: e.account,
        direction: e.direction,
        kind: e.kind,
        date: e.date,
        amount_paise: e.paise,
        party: e.party,
        reverses: e.reverses ?? null,
        source,
        logged_at: at,
      });
    } else if (event.type === "upcoming") {
      const key = [event.due, event.paise, partyKey(event.party).slice(0, 8)].join("|");
      upcoming.set(key, { device_id: pin, key, due: event.due, amount_paise: event.paise, party: event.party });
    } else if (event.type === "subscription") {
      subscriptions.set(event.ref, {
        device_id: pin,
        ref: event.ref,
        party: event.party,
        currency: event.currency,
        max_amount: event.max,
        frequency: event.frequency,
        starts: event.starts,
        ends: event.ends,
      });
    } else if (event.type === "subscriptionEnd") {
      ends.push({ ref: event.ref, ended_on: indianDay(at) });
    } else if (event.type === "confirm" && event.kind !== "standing") {
      confirms.push({ event, at });
    }
  }
  return { entries: [...entries.values()], upcoming: [...upcoming.values()], subscriptions: [...subscriptions.values()], ends, confirms };
}

/** The kinds a confirmation renames: a bill paid through bill pay, a card bill paid by net banking. */
const CONFIRMS = { bill: ["bill"], emi: ["transfer", "emi"] };

/**
 * The entry a confirmation names, from savings debits of its amount within a day of it: the one
 * of the right kind nearest its date, the earlier on a tie. Null when there's none yet.
 */
export function matchConfirm(confirm, rows) {
  const far = (r) => Math.abs(Date.parse(r.date) - Date.parse(confirm.date));
  return (
    rows
      .filter((r) => CONFIRMS[confirm.kind].includes(r.kind))
      .sort((a, b) => far(a) - far(b) || a.date.localeCompare(b.date))[0] ?? null
  );
}

const throwIf = (error, what) => {
  if (error) throw new Error(`Couldn't write ${what}: ${error.message}`);
};

/**
 * Write a batch with the Mac's service-role client. Returns the keys of the entries it added,
 * and the confirmations whose debit isn't stored yet, for the caller to try again next time.
 */
export async function uploadEvents({ supabase, pin, items, source }) {
  const plan = planUpload(pin, items, source);
  let added = [];
  if (plan.entries.length) {
    const { data, error } = await supabase
      .from("money_entries")
      .upsert(plan.entries, { onConflict: "device_id,key", ignoreDuplicates: true })
      .select("key");
    throwIf(error, "the payments");
    added = (data ?? []).map((r) => r.key);
  }
  if (plan.upcoming.length) {
    const { error } = await supabase
      .from("money_upcoming")
      .upsert(plan.upcoming, { onConflict: "device_id,key", ignoreDuplicates: true });
    throwIf(error, "the upcoming payments");
  }
  if (plan.subscriptions.length) {
    const { error } = await supabase.from("money_subscriptions").upsert(plan.subscriptions, { onConflict: "device_id,ref" });
    throwIf(error, "the subscriptions");
  }
  for (const end of plan.ends) {
    const { error } = await supabase
      .from("money_subscriptions")
      .update({ ended_on: end.ended_on })
      .eq("device_id", pin)
      .eq("ref", end.ref);
    throwIf(error, "a subscription's end");
  }

  const waiting = [];
  for (const item of plan.confirms) {
    const c = item.event;
    const { data, error } = await supabase
      .from("money_entries")
      .select("id, date, kind")
      .eq("device_id", pin)
      .eq("account", "savings")
      .eq("direction", "out")
      .eq("amount_paise", c.paise)
      .gte("date", shiftDay(c.date, -1))
      .lte("date", shiftDay(c.date, 1));
    throwIf(error, "a confirmation");
    const hit = matchConfirm(c, data ?? []);
    if (!hit) {
      waiting.push(item);
      continue;
    }
    const { error: e } = await supabase
      .from("money_entries")
      .update({ party: c.party, ...(c.kind === "emi" ? { kind: "emi" } : {}) })
      .eq("id", hit.id);
    throwIf(e, "a confirmation");
  }
  return { added, waiting };
}

/**
 * New rows from Messages (scripts/mac/money.sh) as upload items, the texts no template
 * matches, and the newest row read. A row without text is one I can't read either.
 */
export function readTexts(rows) {
  const items = [];
  const unknown = [];
  let last = 0;
  for (const row of rows) {
    last = Math.max(last, Number(row.id));
    const at = appleTime(row.date);
    const text = messageText(row);
    const event = text ? parseText(text) : null;
    if (event) items.push({ event, at });
    else unknown.push({ at, text });
  }
  return { items, unknown, last };
}

/**
 * New emails, as .emlx bytes, as upload items and the ones no template matches. Gmail's inbox and
 * All Mail hold one email twice in Mail's store: the second copy, by Message-ID, is skipped.
 */
export function readEmails(files, now = new Date().toISOString()) {
  const items = [];
  const unknown = [];
  const seen = new Set();
  for (const file of files) {
    const mail = readEmlx(file);
    if (mail.messageId && seen.has(mail.messageId)) continue;
    seen.add(mail.messageId);
    const at = mail.at ?? now;
    const event = parseEmail(mail.subject, mail.body);
    if (event) items.push({ event, at });
    else unknown.push({ at, text: `${mail.subject} | ${mail.body}` });
  }
  return { items, unknown };
}

/** Confirmations wait two days for their debit: past that, the statement fills in what's missing. */
export const keepWaiting = (waiting, now = Date.now()) => waiting.filter((w) => now - Date.parse(w.at) < 2 * 86_400_000);

/** The arrival times the phone hears about (`<pin>/money-unread.json`): the latest 20, never the text. */
export const unreadTimes = (lines) => lines.map((l) => l.at).slice(-20);
