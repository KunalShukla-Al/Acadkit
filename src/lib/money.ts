/** How the Money page writes an entry: its name, the line under it, and the days the list groups by. */

import { categoryOf, hasCategory, HABIT_CATEGORY, isCardBill, isMonthly, rupees, spendIn, type Recurring, type Role, type Rule } from "@acadkit/core/money";
import type { Kind } from "@acadkit/core/icici";
import { addDays, formatDate } from "@acadkit/core/dates";
import type { MoneyEntry } from "@/api/money";

type Shown = Pick<MoneyEntry, "account" | "direction" | "kind" | "party" | "category" | "source" | "date" | "monthly" | "one_off">;

const KINDS: Record<Kind, string> = {
  upi: "UPI",
  card: "Debit card",
  autopay: "Autopay",
  standing: "Standing instruction",
  bill: "Bill",
  emi: "EMI",
  transfer: "Transfer",
  cash: "Cash",
  deposit: "Deposit",
  interest: "Interest",
  charge: "Bank charge",
  refund: "Refund",
};

const SOURCES: Record<MoneyEntry["source"], string> = {
  text: "from a text",
  email: "from an email",
  statement: "from a statement",
  manual: "logged by hand",
};

/** The name as ICICI writes it, without the card's `VIN*` or `VSI*`. */
export function nameOf(e: Pick<MoneyEntry, "party">): string {
  return e.party.replace(/^V(IN|SI)\*/i, "").trim() || e.party;
}

const kindOf = (e: Pick<MoneyEntry, "account" | "kind">) => (e.kind === "card" && e.account === "credit" ? "Credit card" : KINDS[e.kind]);

const CREDITS: Record<Exclude<Role, "spend" | "transfer" | "cancelled" | "card">, string> = {
  reversal: "Reversal",
  refund: "Refund",
  settles: "Pays back a payment",
  person: "Money in",
  income: "Money in",
};

/**
 * Under the name: a spend's category, for the rest what it is, then whether it's reversed, paid
 * back, monthly or a one-off. `back` is what credits have paid back of a payment.
 */
export function lineOf(e: Shown, rules: Rule[], role: Role, back = 0): string {
  if (role === "income" && (e.kind === "deposit" || e.kind === "interest")) return KINDS[e.kind];
  const what = hasCategory(e) ? categoryOf(e, rules) : kindOf(e);
  if (role === "card") return `${e.direction === "in" ? "Refund" : what} · on the card, not counted`;
  if (role === "transfer" && isCardBill(e)) return "Transfer to the card";
  if (role !== "spend" && role !== "transfer" && role !== "cancelled") return CREDITS[role];
  if (role === "cancelled") return `${what} · reversed`;
  if (back > 0) return `${what} · ${rupees(back)} back`;
  if (e.one_off) return `${what} · one-off`;
  if (e.source === "manual" && e.kind === "upi") return `${what} · until ICICI's record`;
  return isMonthly(e, rules) ? `${what} · monthly` : what;
}

/**
 * ICICI's record of a UPI payment about to be logged by hand: a savings UPI payment of that amount
 * within a day, not yet filed by hand, the nearest day first. The Mac fills placeholders by the
 * same rule (matchPlaceholders in scripts/lib/money.mjs).
 */
export function bankRecordFor<E extends Pick<MoneyEntry, "source" | "account" | "direction" | "kind" | "amount_paise" | "date" | "category">>(
  entries: E[],
  amount_paise: number,
  date: string
): E | null {
  const apart = (e: E) => Math.abs(Date.parse(e.date) - Date.parse(date)) / 86_400_000;
  return (
    entries
      .filter(
        (e) =>
          e.source !== "manual" &&
          e.account === "savings" &&
          e.direction === "out" &&
          e.kind === "upi" &&
          e.amount_paise === amount_paise &&
          e.category === null &&
          apart(e) <= 1
      )
      .sort((a, b) => apart(a) - apart(b))[0] ?? null
  );
}

/** "UPI · Wed, 7 Oct · from a text" */
export function describeEntry(e: Shown): string {
  return [kindOf(e), formatDate(e.date, { weekday: "short" }), SOURCES[e.source]].join(" · ");
}

/** "Today", "Yesterday", "Mon, 5 Oct", or with the year once it isn't this one. */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return shortDay(date, today);
}

/** "Mon, 5 Oct", with the year when it isn't this one. */
const shortDay = (date: string, today: string) =>
  formatDate(date, { weekday: "short", ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) });

/** "due today", "due tomorrow", "due Tue, 20 Oct", or "was due Mon, 5 Oct" once it's passed unpaid. */
export function dueLabel(due: string, today: string): string {
  if (due === today) return "due today";
  if (due === addDays(today, 1)) return "due tomorrow";
  return `${due < today ? "was due" : "due"} ${shortDay(due, today)}`;
}

/** A mandate's ceiling in its own currency: "₹199", "$9.99". */
function ceiling(c: { currency: string; amount: number }): string {
  if (c.currency === "INR") return rupees(c.amount);
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: c.currency }).format(c.amount / 100);
}

/** "₹1,200 a year, ₹100 a month · due Mon, 1 Mar, 2027", or "Up to $9.99 each time" before a first payment. */
export function recurringLine(r: Recurring, today: string): string {
  const cost =
    r.paid === null
      ? r.ceiling && `Up to ${ceiling(r.ceiling)} each time`
      : r.every === "year"
        ? `${rupees(r.paid)} a year, ${rupees(r.perMonth!)} a month`
        : r.every === "month"
          ? `${rupees(r.paid)} a month`
          : `${rupees(r.paid)} last time`;
  return [cost, r.next && dueLabel(r.next, today)].filter(Boolean).join(" · ");
}

/** Entries grouped by day, newest day first, each day in the order given. */
export function byDay<E extends Pick<MoneyEntry, "date">>(entries: E[]): { date: string; entries: E[] }[] {
  const days = new Map<string, E[]>();
  for (const e of entries) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  return [...days].sort(([a], [b]) => b.localeCompare(a)).map(([date, list]) => ({ date, entries: list }));
}

export interface TrackerSpend {
  /** All spending, and Smokes & drinks', less what came back. */
  all: number;
  habit: number;
  /** The same for the days before, while Money has them. */
  before: { all: number; habit: number } | null;
}

/**
 * A tracker week's spending from Money, or null for a week before Money's first entry. This week
 * runs to today and compares with the same days last week, as the tracker's counts do.
 */
export function trackerSpend(entries: MoneyEntry[], rules: Rule[], roles: Map<string, Role>, start: string, today: string): TrackerSpend | null {
  const first = entries.reduce<string | null>((min, e) => (min === null || e.date < min ? e.date : min), null);
  const end = addDays(start, 6) < today ? addDays(start, 6) : today;
  if (first === null || first > end) return null;
  const read = (from: string, to: string) => {
    const s = spendIn(entries, rules, roles, from, to);
    return { all: s.total, habit: s.byCategory.get(HABIT_CATEGORY) ?? 0 };
  };
  return { ...read(start, end), before: first <= addDays(end, -7) ? read(addDays(start, -7), addDays(end, -7)) : null };
}
