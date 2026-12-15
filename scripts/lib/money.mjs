/**
 * ICICI's parsed texts, emails and statement rows, written to the Money tables (migration 074,
 * docs/money.md). ICICI reports one payment up to three times: a text, an email, a statement row.
 * Each copy carries the same key, and a key already stored is skipped, so the first copy stays.
 * A statement row with no reference is a copy when a stored payment matches it within a day. A
 * UPI payment logged by hand is a placeholder the first bank record of its amount fills in.
 */
import { entryKey, parseEmail, parseText, partyKey } from "../../packages/core/src/icici.ts";
import { readEmlx } from "./emlx.mjs";
import { appleTime, messageText } from "./messages.mjs";

/** The day in India for an ISO moment. */
export const indianDay = (at) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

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

const DAY = 86_400_000;
const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/** A key from a reference (`rrn:…`, `neft:…`), not from the account, day, amount and name. */
const hasRef = (row) => !row.key.includes("|");

/**
 * Statement rows the texts and emails missed. One with a reference dedupes by its key on insert;
 * one without is a copy when a stored payment has its account, direction and amount within a
 * day. Each stored payment answers for one row.
 */
export function missed(rows, stored) {
  const free = [...stored];
  return rows.filter((row) => {
    if (hasRef(row)) return true;
    const i = free.findIndex(
      (s) => s.account === row.account && s.direction === row.direction && s.amount_paise === row.amount_paise && daysApart(s.date, row.date) <= 1
    );
    if (i < 0) return true;
    free.splice(i, 1);
    return false;
  });
}

/** A bank record that can stand in for a UPI payment logged by hand. */
const fillsPlaceholder = (row) => row.account === "savings" && row.direction === "out" && row.kind === "upi";

/**
 * Bank records that fill in UPI payments logged by hand. Each placeholder takes the first record
 * of its amount within a day, the nearest day first, and keeps its own category and note. Returns
 * `{ fills: [{ id, row }], rest }`: the placeholders to fill and the rows left to insert.
 */
export function matchPlaceholders(rows, placeholders) {
  const free = [...placeholders].sort((a, b) => (a.logged_at ?? "").localeCompare(b.logged_at ?? ""));
  const fills = [];
  const rest = [];
  for (const row of rows) {
    let best = -1;
    if (fillsPlaceholder(row)) {
      free.forEach((p, i) => {
        if (p.amount_paise !== row.amount_paise || daysApart(p.date, row.date) > 1) return;
        if (best < 0 || daysApart(p.date, row.date) < daysApart(free[best].date, row.date)) best = i;
      });
    }
    if (best < 0) {
      rest.push(row);
      continue;
    }
    fills.push({ id: free[best].id, row });
    free.splice(best, 1);
  }
  return { fills, rest };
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
    const rows = await newRows(supabase, pin, plan.entries, source);
    const { fills, rest } = matchPlaceholders(rows, await nearby(supabase, pin, rows, (q) => q.eq("source", "manual").eq("kind", "upi")));
    for (const { id, row } of fills) {
      const { key, account, kind, date, party, logged_at } = row;
      const { error } = await supabase.from("money_entries").update({ key, account, kind, date, party, source, logged_at }).eq("id", id);
      throwIf(error, "a payment logged by hand");
    }
    added = fills.map((f) => f.row.key);
    if (rest.length) {
      const { data, error } = await supabase
        .from("money_entries")
        .upsert(rest, { onConflict: "device_id,key", ignoreDuplicates: true })
        .select("key");
      throwIf(error, "the payments");
      added.push(...(data ?? []).map((r) => r.key));
    }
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

/** Stored savings and card entries within a day of the rows' dates, narrowed by `where`. */
async function nearby(supabase, pin, rows, where) {
  if (!rows.length) return [];
  const dates = rows.map((r) => r.date).sort();
  const { data, error } = await where(
    supabase
      .from("money_entries")
      .select("id, key, account, direction, kind, amount_paise, date, source, logged_at")
      .eq("device_id", pin)
      .gte("date", shiftDay(dates[0], -1))
      .lte("date", shiftDay(dates.at(-1), 1))
  );
  throwIf(error, "the stored payments");
  return data ?? [];
}

/**
 * The rows not stored yet: a key already stored is a copy, and so is a statement row without a
 * reference that a stored bank payment matches. Keys are looked up a hundred at a time.
 */
async function newRows(supabase, pin, rows, source) {
  const stored = new Set();
  for (let i = 0; i < rows.length; i += 100) {
    const keys = rows.slice(i, i + 100).map((r) => r.key);
    const { data, error } = await supabase.from("money_entries").select("key").eq("device_id", pin).in("key", keys);
    throwIf(error, "the stored payments");
    for (const r of data ?? []) stored.add(r.key);
  }
  const fresh = rows.filter((r) => !stored.has(r.key));
  if (source !== "statement") return fresh;
  return missed(fresh, await nearby(supabase, pin, fresh, (q) => q.neq("source", "manual")));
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
/** When each message no template read came, the last 20; one the model proposed a payment for asks in Money instead. */
export const unreadTimes = (lines) => lines.filter((l) => !l.proposed).map((l) => l.at).slice(-20);
