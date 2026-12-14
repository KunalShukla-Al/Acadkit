/**
 * Money's categories (docs/money.md): what decides an entry's category, and what one tap teaches.
 * A rule names a merchant by its normalised name (partyKey) and covers every spelling that starts
 * the same, so moving one Zepto payment moves `ZEPTO`, `ZEPTO MAR` and `VIN*Zepto` with it.
 */

import { partyKey, sameParty, type Account, type Direction, type Frequency, type Kind } from "./icici.ts";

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

/** What one tap taught about a name: its category, and whether it's paid monthly (rent). Null is untaught. */
export interface Rule {
  party_key: string;
  category: string | null;
  monthly?: boolean | null;
}

/** An entry as the rules read it. */
export interface MoneyRow {
  direction: Direction;
  kind: Kind;
  date: string;
  amount_paise: number;
  party: string;
  category: string | null;
  monthly: boolean | null;
  one_off: boolean | null;
}

/** A payment the bank announced but hasn't taken yet. */
export interface Announced {
  due: string;
  amount_paise: number;
  party: string;
}

/** Spends sort into categories. Transfers, EMIs, charges and money in each have a line of their own. */
export function hasCategory(e: { direction: Direction; kind: Kind }): boolean {
  return e.direction === "out" && e.kind !== "transfer" && e.kind !== "emi" && e.kind !== "charge";
}

/** The rule that sets `field` for a party: this spelling's own, else the longest spelling that starts the same. */
export function ruleFor<R extends Rule>(party: string, rules: R[], field: "category" | "monthly" = "category"): R | null {
  const key = partyKey(party);
  let best: R | null = null;
  for (const r of rules) {
    if (r[field] == null || !sameParty(r.party_key, key)) continue;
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
export function categoryOf(entry: { party: string; category: string | null }, rules: Rule[]): string {
  return entry.category ?? ruleFor(entry.party, rules)?.category ?? seeded(entry.party) ?? CATCH_ALL;
}

/** What one tap teaches: a category, or whether the name is paid monthly. */
export type Lesson = { category: string } | { monthly: boolean };

/**
 * The rule rows one tap writes: this spelling's, and every spelling a rule already covers that
 * starts the same, so no older rule for the merchant outranks the new one.
 */
export function teach<L extends Lesson>(party: string, lesson: L, rules: Rule[]): (L & { party_key: string })[] {
  const key = partyKey(party);
  const keys = new Set([key, ...rules.filter((r) => sameParty(r.party_key, key)).map((r) => r.party_key)]);
  return [...keys].map((party_key) => ({ party_key, ...lesson }));
}

/** Kinds that come back every month without being told: autopays, standing instructions, EMIs. */
const MONTHLY_KINDS: Kind[] = ["autopay", "standing", "emi"];

/** A spend paid every month: as marked on it, else as its name's rule says, else by its kind. A one-off never is. */
export function isMonthly(e: Pick<MoneyRow, "direction" | "kind" | "party" | "monthly" | "one_off">, rules: Rule[]): boolean {
  if (e.direction !== "out" || e.kind === "transfer" || e.one_off) return false;
  return e.monthly ?? ruleFor(e.party, rules, "monthly")?.monthly ?? MONTHLY_KINDS.includes(e.kind);
}

/** Money out, transfers aside: what a day's spending adds up to. */
export function spent(entries: { direction: Direction; kind: Kind; amount_paise: number }[]): number {
  return entries.reduce((sum, e) => (e.direction === "out" && e.kind !== "transfer" ? sum + e.amount_paise : sum), 0);
}

// ---------- the month ----------

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** `n` months on from `day`, kept inside the month it lands in: 31 Jan + 1 is 28 Feb. */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return ymd(new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))));
}

const firstOf = (day: string) => `${day.slice(0, 7)}-01`;
const lastOf = (day: string) => ymd(new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** One monthly payment not yet paid this month, and what's kept back for it. */
export interface Aside {
  party: string;
  paise: number;
  /** The day the bank gave, or for last month's, the same day this month. */
  due: string;
  announced: boolean;
}

/** A payment counts as the announced one when it lands within this many days before the due day, or a few after. */
const EARLY_DAYS = 15;
const LATE_DAYS = 5;

/** Each announcement once, however many texts and emails carried it. */
function announcedOnce(upcoming: Announced[]): Announced[] {
  const once: Announced[] = [];
  for (const u of upcoming) {
    if (!once.some((o) => sameParty(o.party, u.party) && o.amount_paise === u.amount_paise && o.due === u.due)) once.push(u);
  }
  return once;
}

/**
 * Set aside on the 1st: each monthly payment not yet paid this month. An announced amount stands
 * where the bank gave one ("to be debited", "is due on"); else last month's.
 */
export function setAside(entries: MoneyRow[], upcoming: Announced[], rules: Rule[], today: string): Aside[] {
  const start = firstOf(today);
  const end = lastOf(today);
  const lastStart = addMonths(start, -1);
  const out = (e: MoneyRow) => e.direction === "out" && e.kind !== "transfer";
  const thisMonth = entries.filter((e) => out(e) && e.date >= start && e.date <= today);

  const items: Aside[] = [];
  for (const u of announcedOnce(upcoming)) {
    if (u.due < start || u.due > end) continue;
    const paid = thisMonth.some((e) => sameParty(e.party, u.party) && daysBetween(e.date, u.due) <= EARLY_DAYS && daysBetween(u.due, e.date) <= LATE_DAYS);
    if (!paid) items.push({ party: u.party, paise: u.amount_paise, due: u.due, announced: true });
  }

  // Last month's monthly payments, one per name, however ICICI spelled it.
  const payees: { party: string; paise: number; date: string }[] = [];
  for (const e of entries) {
    if (e.date < lastStart || e.date >= start || !isMonthly(e, rules)) continue;
    const had = payees.find((p) => sameParty(p.party, e.party));
    if (!had) payees.push({ party: e.party, paise: e.amount_paise, date: e.date });
    else {
      had.paise += e.amount_paise;
      if (e.date > had.date) had.date = e.date;
    }
  }
  for (const p of payees) {
    if (items.some((i) => sameParty(i.party, p.party))) continue;
    if (thisMonth.some((e) => sameParty(e.party, p.party) && isMonthly(e, rules))) continue;
    items.push({ party: p.party, paise: p.paise, due: addMonths(p.date, 1), announced: false });
  }
  return items.sort((a, b) => a.due.localeCompare(b.due) || a.party.localeCompare(b.party));
}

/** The month so far, as the Money page heads it. */
export interface Month {
  /** Money out from the 1st to today, transfers aside, one-offs included. */
  spent: number;
  oneOffs: number;
  aside: Aside[];
  setAside: number;
  /** Announced for after this month: shown as coming up, not set aside yet. */
  later: Aside[];
  /** The budget, less spent without one-offs, less set aside; null without a budget. */
  left: number | null;
  /** Left ÷ the days remaining, in whole rupees; 0 once nothing is left. */
  perDay: number | null;
  /** Today included. */
  daysLeft: number;
}

export function month(args: { entries: MoneyRow[]; upcoming: Announced[]; rules: Rule[]; budget: number | null; today: string }): Month {
  const { entries, upcoming, rules, budget, today } = args;
  const start = firstOf(today);
  const thisMonth = entries.filter((e) => e.date >= start && e.date <= today);
  const total = spent(thisMonth);
  const oneOffs = spent(thisMonth.filter((e) => e.one_off === true));
  const aside = setAside(entries, upcoming, rules, today);
  const kept = aside.reduce((sum, a) => sum + a.paise, 0);
  const daysLeft = daysBetween(today, lastOf(today)) + 1;
  const left = budget === null ? null : budget - (total - oneOffs) - kept;
  const perDay = left === null ? null : left > 0 ? Math.floor(left / daysLeft / 100) * 100 : 0;
  const later = announcedOnce(upcoming)
    .filter((u) => u.due > lastOf(today))
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((u) => ({ party: u.party, paise: u.amount_paise, due: u.due, announced: true }));
  return { spent: total, oneOffs, aside, setAside: kept, later, left, perDay, daysLeft };
}

/** Over this, a spend asks once whether it's a one-off. */
export const ASK_OVER = 1_500_000;

/** A spend over ₹15,000 that isn't monthly and hasn't been answered yet. */
export function asksOneOff(e: MoneyRow, rules: Rule[]): boolean {
  return e.direction === "out" && e.kind !== "transfer" && e.amount_paise > ASK_OVER && e.one_off === null && !isMonthly(e, rules);
}

// ---------- subscriptions ----------

/** A standing instruction or mandate, as `money_subscriptions` keeps it. */
export interface Subscription {
  ref: string;
  party: string;
  currency: string;
  max_amount: number | null;
  frequency: Frequency;
  starts: string | null;
  ends: string | null;
  ended_on: string | null;
}

/** One line of the subscriptions list. */
export interface Recurring {
  party: string;
  /** The last payment, else the mandate's ceiling in rupees; null when neither is known. */
  paid: number | null;
  every: "month" | "year" | null;
  /** What it costs a month: a yearly one spread over twelve. */
  perMonth: number | null;
  next: string | null;
  /** The most the mandate lets them take, in its own currency. */
  ceiling: { currency: string; amount: number } | null;
}

/**
 * Every standing instruction and mandate still running, and every payment marked monthly that
 * no mandate covers, each with its monthly cost and next due day.
 */
export function recurring(args: { subscriptions: Subscription[]; entries: MoneyRow[]; upcoming: Announced[]; rules: Rule[]; today: string }): Recurring[] {
  const { subscriptions, entries, upcoming, rules, today } = args;
  const latest = (party: string, monthlyOnly: boolean) =>
    entries
      .filter((e) => e.direction === "out" && sameParty(e.party, party) && (!monthlyOnly || isMonthly(e, rules)))
      .reduce<MoneyRow | null>((a, e) => (!a || e.date > a.date ? e : a), null);
  const announced = (party: string) =>
    upcoming.filter((u) => u.due >= today && sameParty(u.party, party)).reduce<string | null>((a, u) => (!a || u.due < a ? u.due : a), null);
  /** After the last payment, the first due day from this month on: one this month stays, paid or not. */
  const after = (last: MoneyRow | null, every: Recurring["every"]) => {
    if (!last || !every) return null;
    let next = addMonths(last.date, every === "year" ? 12 : 1);
    while (next < firstOf(today)) next = addMonths(next, every === "year" ? 12 : 1);
    return next;
  };

  const lines: Recurring[] = [];
  for (const s of subscriptions) {
    if (s.ended_on || (s.ends && s.ends < today)) continue;
    const last = latest(s.party, false);
    const every = s.frequency === "yearly" ? "year" : s.frequency === "monthly" ? "month" : null;
    const paid = last?.amount_paise ?? (s.currency === "INR" ? s.max_amount : null);
    lines.push({
      party: s.party,
      paid,
      every,
      perMonth: paid === null ? null : every === "year" ? Math.round(paid / 12) : paid,
      next: announced(s.party) ?? after(last, every) ?? (s.starts && s.starts >= today ? s.starts : null),
      ceiling: s.max_amount === null ? null : { currency: s.currency, amount: s.max_amount },
    });
  }

  for (const e of entries) {
    if (!isMonthly(e, rules) || lines.some((l) => sameParty(l.party, e.party))) continue;
    const last = latest(e.party, true)!;
    lines.push({ party: e.party, paid: last.amount_paise, every: "month", perMonth: last.amount_paise, next: announced(e.party) ?? after(last, "month"), ceiling: null });
  }
  return lines.sort((a, b) => (a.next ?? "9999").localeCompare(b.next ?? "9999") || a.party.localeCompare(b.party));
}

/** "₹1,50,000", or "₹2,003.60" when there are paise. */
export function rupees(paise: number): string {
  const whole = paise % 100 === 0;
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}
