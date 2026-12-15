/**
 * Money's pushes (docs/money.md):
 * - a text or email from ICICI that Money couldn't read. The Mac keeps it and writes only when it
 *   arrived, to <pin>/money-unread.json (scripts/money.mjs): one push each, within a day of
 *   arriving, saying when and never what;
 * - Sunday morning, a reminder to save the week's statement;
 * - today's spend passing its pace, once that day;
 * - Sunday evening, the week against the week before;
 * - a credit card spend while the card is set as not in use, so it isn't counted.
 * The numbers come from core Money's bundled copy. No Deno or npm imports, so Vitest can load it.
 */

import { addMonths, overPace, rupees, week, type Announced, type Goal, type MoneyRow, type Rule } from "./money-core.generated.js";

/** The entry columns the numbers read. */
export const LEDGER_COLUMNS = "id, key, account, direction, kind, date, amount_paise, party, category, monthly, one_off, reverses, settles";

/** The 1st of last month: far enough back for last month's payments and the week before. */
export const ledgerSince = (date: string) => addMonths(`${date.slice(0, 7)}-01`, -1);

/** What the pace and the week read: entries from ledgerSince, and what they need. */
export interface Ledger {
  entries: MoneyRow[];
  rules: Rule[];
  upcoming: Announced[];
  budget: number | null;
  cardInUse: boolean;
  /** Each one's share comes off the month before the pace is worked out. */
  goals: Goal[];
}

/** To the rupee: a push has no room for paise. */
const whole = (paise: number) => rupees(Math.round(Math.max(paise, 0) / 100) * 100);

export interface UnreadFile {
  version?: number;
  at?: string[];
}

/** "14:05", or "Sun 14:05" when it came on another day. */
function arrived(at: string, now: number): string {
  const ist = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const time = new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  if (ist(Date.parse(at)) === ist(now)) return time;
  return `${new Date(at).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", weekday: "short" })} ${time}`;
}

export function unreadMessages(pin: string, file: UnreadFile | null, now: number) {
  return (file?.at ?? [])
    .filter((at) => !Number.isNaN(Date.parse(at)) && now - Date.parse(at) < 86_400_000)
    .map((at) => ({
      device_id: pin,
      kind: "money_unread",
      ref: `money_unread|${at}`,
      title: "A message from ICICI wasn't read",
      body: `It came at ${arrived(at, now)}, so no payment was logged from it. It's kept on your Mac.`,
      url: "/",
    }));
}

/** A payment this Mac's model read from a message no rule could (scripts/lib/moneyModel.mjs), as the suggestion holds it. */
export interface Proposed {
  key: string;
  created_at: string;
  payload: { paise: number; party: string; direction: "out" | "in" };
}

/** Each payment the model proposed in the last day, once: confirming it is Money's. */
export function proposedPayments(pin: string, rows: Proposed[], now: number) {
  return rows
    .filter((r) => now - Date.parse(r.created_at) < 86_400_000)
    .map((r) => ({
      device_id: pin,
      kind: "money_proposal",
      ref: `money_proposal|${r.key}`,
      title: "A payment to confirm",
      body: `${whole(r.payload.paise)} ${r.payload.direction === "in" ? "from" : "to"} ${r.payload.party}, from a message no rule could read. Add it in Money if it's right.`,
      url: "/money",
    }));
}

/** Sunday from 09:00 IST, once, while Money has entries: save the week's statement to Downloads on the Mac. */
export function statementReminder(pin: string, date: string, weekday: number, hour: number, inUse: boolean) {
  if (!inUse || weekday !== 0 || hour < 9 || hour >= 12) return [];
  return [
    {
      device_id: pin,
      kind: "money_statement",
      ref: `money_statement|${date}`,
      title: "This week's statement",
      body: "Download it in iMobile and save it to Downloads on the Mac. Money adds what texts and emails missed.",
      url: "/money",
    },
  ];
}

/** Once a day, when today's spend passes what "a day" allowed this morning. */
export function paceNudge(pin: string, date: string, ledger: Ledger) {
  const over = overPace({ ...ledger, today: date });
  if (!over) return [];
  return [
    {
      device_id: pin,
      kind: "money_pace",
      ref: `money_pace|${date}`,
      title: "Over today's pace",
      body: over.allowed
        ? `${whole(over.spent)} spent today, against ${whole(over.allowed)} a day.`
        : `${whole(over.spent)} spent today, with nothing left this month.`,
      url: "/money",
    },
  ];
}

/** Sunday from 20:00 IST, once: the week against the week before, and where most of it went. */
export function weekSummary(pin: string, date: string, weekday: number, hour: number, ledger: Ledger) {
  if (weekday !== 0 || hour < 20) return [];
  const w = week(ledger.entries, ledger.rules, date, ledger.cardInUse);
  if (w.spent <= 0 && w.before <= 0) return [];
  const diff = Math.round(w.spent / 100) - Math.round(w.before / 100);
  const against =
    w.before <= 0 ? "nothing the week before" : diff === 0 ? "the same as last week" : `${whole(Math.abs(diff) * 100)} ${diff > 0 ? "more" : "less"} than last week`;
  return [
    {
      device_id: pin,
      kind: "money_week",
      ref: `money_week|${date}`,
      title: "This week",
      body: `${whole(w.spent)} spent, ${against}.${w.top ? ` Most on ${w.top.category}: ${whole(w.top.paise)}.` : ""}`,
      url: "/money",
    },
  ];
}

/**
 * Each spend on the credit card while it's set as not in use, within a day of logging: it counts
 * nowhere until the switch under Budget is on. Says the amount, never the name.
 */
export function cardSpends(pin: string, spends: { id: string; amount_paise: number; logged_at: string }[], cardInUse: boolean, now: number) {
  if (cardInUse) return [];
  return spends
    .filter((e) => now - Date.parse(e.logged_at) < 86_400_000)
    .map((e) => ({
      device_id: pin,
      kind: "money_card",
      ref: `money_card|${e.id}`,
      title: "A credit card payment",
      body: `${rupees(e.amount_paise)} went on the credit card, which Money has as not in use, so it isn't counted. Using the card again? Switch it on under Budget.`,
      url: "/money",
    }));
}
