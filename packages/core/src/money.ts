/**
 * Money's categories (docs/money.md): what decides an entry's category, and what one tap teaches.
 * A rule names a merchant by its normalised name (partyKey) and covers every spelling that starts
 * the same, so moving one Zepto payment moves `ZEPTO`, `ZEPTO MAR` and `VIN*Zepto` with it.
 */

import { partyKey, sameParty, type Account, type Direction, type Kind } from "./icici.ts";

/** The bank's two accounts, and the wallet: cash logged by hand. */
export type MoneyAccount = Account | "cash";
/** Where an entry came from. */
export type MoneySource = "text" | "email" | "statement" | "manual";

export const DEFAULT_CATEGORIES = [
  "Food out",
  "Groceries",
  "Travel",
  "Shopping",
  "Bills & subscriptions",
  "Smokes & drinks",
  "People",
  "Study",
  "Other",
];

/** Where a spend no rule covers goes. */
export const CATCH_ALL = "Other";

/** Merchants every account starts with, matched on the start of a word. Instamart comes before Swiggy, whose name it shares. */
const SEEDED: [string, string][] = [
  ["INSTAMART", "Groceries"],
  ["BLINKIT", "Groceries"],
  ["ZEPTO", "Groceries"],
  ["ZOMATO", "Food out"],
  ["SWIGGY", "Food out"],
  ["DISTRICT", "Food out"],
  ["IRCTC", "Travel"],
  ["CONFIRMTKT", "Travel"],
  ["MAKEMYTRIP", "Travel"],
];

export interface CategoryRule {
  party_key: string;
  category: string | null;
}

/** Spends sort into categories. Transfers, EMIs, charges and money in each have a line of their own. */
export function hasCategory(e: { direction: Direction; kind: Kind }): boolean {
  return e.direction === "out" && e.kind !== "transfer" && e.kind !== "emi" && e.kind !== "charge";
}

/** The rule that names a party's category: this spelling's own, else the longest spelling that starts the same. */
export function ruleFor<R extends CategoryRule>(party: string, rules: R[]): R | null {
  const key = partyKey(party);
  let best: R | null = null;
  for (const r of rules) {
    if (!r.category || !sameParty(r.party_key, key)) continue;
    if (r.party_key === key) return r;
    if (!best || r.party_key.length > best.party_key.length) best = r;
  }
  return best;
}

function seeded(party: string): string | null {
  const words = ` ${partyKey(party)}`;
  return SEEDED.find(([name]) => words.includes(` ${name}`))?.[1] ?? null;
}

/** A spend's category: its own, else its name's rule, else a seeded merchant's, else Other. */
export function categoryOf(entry: { party: string; category: string | null }, rules: CategoryRule[]): string {
  return entry.category ?? ruleFor(entry.party, rules)?.category ?? seeded(entry.party) ?? CATCH_ALL;
}

/**
 * The rule rows one tap writes: this spelling's, and every spelling a rule already covers that
 * starts the same, so no older rule for the merchant outranks the new one.
 */
export function teach(party: string, category: string, rules: CategoryRule[]): { party_key: string; category: string }[] {
  const key = partyKey(party);
  const keys = new Set([key, ...rules.filter((r) => sameParty(r.party_key, key)).map((r) => r.party_key)]);
  return [...keys].map((party_key) => ({ party_key, category }));
}

/** Money out, transfers aside: what a day's spending adds up to. */
export function spent(entries: { direction: Direction; kind: Kind; amount_paise: number }[]): number {
  return entries.reduce((sum, e) => (e.direction === "out" && e.kind !== "transfer" ? sum + e.amount_paise : sum), 0);
}

/** "₹1,50,000", or "₹2,003.60" when there are paise. */
export function rupees(paise: number): string {
  const whole = paise % 100 === 0;
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}
