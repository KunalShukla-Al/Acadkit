/** How the Money page writes an entry: its name, the line under it, and the days the list groups by. */

import { categoryOf, hasCategory, type CategoryRule } from "@acadkit/core/money";
import type { Kind } from "@acadkit/core/icici";
import { addDays, formatDate } from "@acadkit/core/dates";
import type { MoneyEntry } from "@/api/money";

type Shown = Pick<MoneyEntry, "account" | "direction" | "kind" | "party" | "category" | "source" | "date">;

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

/** Under the name: a spend's category; for the rest, what it is. */
export function lineOf(e: Shown, rules: CategoryRule[]): string {
  if (hasCategory(e)) return categoryOf(e, rules);
  if (e.direction === "out") return kindOf(e);
  return e.kind === "deposit" || e.kind === "interest" || e.kind === "refund" ? KINDS[e.kind] : "Money in";
}

/** "UPI · Wed, 7 Oct · from a text" */
export function describeEntry(e: Shown): string {
  return [kindOf(e), formatDate(e.date, { weekday: "short" }), SOURCES[e.source]].join(" · ");
}

/** "Today", "Yesterday", "Mon, 5 Oct", or with the year once it isn't this one. */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return formatDate(date, { weekday: "short", ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) });
}

/** Entries grouped by day, newest day first, each day in the order given. */
export function byDay<E extends Pick<MoneyEntry, "date">>(entries: E[]): { date: string; entries: E[] }[] {
  const days = new Map<string, E[]>();
  for (const e of entries) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  return [...days].sort(([a], [b]) => b.localeCompare(a)).map(([date, list]) => ({ date, entries: list }));
}
