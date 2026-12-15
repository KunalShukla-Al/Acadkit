/**
 * Money's rules (docs/money.md): what each entry counts as, its category, what one tap teaches,
 * and the month's numbers. A rule names a merchant or a person by its normalised name (partyKey)
 * and covers every spelling that starts the same, so moving one Zepto payment moves `ZEPTO`,
 * `ZEPTO MAR` and `VIN*Zepto` with it.
 */

import type { Account, Direction, Frequency, Kind } from "./icici.ts";
import { addDays } from "./dates.ts";
import { partyKey, sameParty } from "./party.ts";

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
/** Where a payment to a person goes, unless it's filed elsewhere. */
const PEOPLE = "People";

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

/** What one tap taught about a name: its category, whether it's paid monthly (rent), and the person it is. Null is untaught. */
export interface Rule {
  party_key: string;
  category: string | null;
  monthly?: boolean | null;
  person?: string | null;
}

/** An entry as the rules read it. */
export interface MoneyRow {
  id: string;
  key: string;
  account: MoneyAccount;
  direction: Direction;
  kind: Kind;
  date: string;
  amount_paise: number;
  party: string;
  category: string | null;
  monthly: boolean | null;
  one_off: boolean | null;
  /** A reversal names the key of the payment it undoes. */
  reverses: string | null;
  /** A credit can pay back one payment, named by its id. */
  settles: string | null;
}

/** A payment the bank announced but hasn't taken yet. */
export interface Announced {
  due: string;
  amount_paise: number;
  party: string;
}

type Counted = Pick<MoneyRow, "direction" | "kind" | "account" | "category">;

/** Money sent to an account, or cash taken out at a branch: a transfer until it's given a category. */
export function isTransferKind(e: Pick<MoneyRow, "kind" | "account">): boolean {
  return e.kind === "transfer" || (e.kind === "cash" && e.account === "savings");
}

/** Money moved rather than spent: outside spent and the budget. A category of its own makes it a spend. */
export function isTransfer(e: Counted): boolean {
  return e.direction === "out" && isTransferKind(e) && e.category === null;
}

/** Spends sort into categories. Transfers, EMIs, charges and money in each have a line of their own. */
export function hasCategory(e: Counted): boolean {
  return e.direction === "out" && !isTransfer(e) && e.kind !== "emi" && e.kind !== "charge";
}

/** The rule that sets `field` for a party: this spelling's own, else the longest spelling that starts the same. */
export function ruleFor<R extends Rule>(party: string, rules: R[], field: "category" | "monthly" | "person" = "category"): R | null {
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

/** The person a name belongs to, once a tap has said it's a person. */
export function personOf(party: string, rules: Rule[]): string | null {
  return ruleFor(party, rules, "person")?.person ?? null;
}

/** A spend's category: its own, else its name's rule, else People for a person, else a seeded merchant's, else Other. */
export function categoryOf(entry: { party: string; category: string | null }, rules: Rule[]): string {
  return (
    entry.category ??
    ruleFor(entry.party, rules)?.category ??
    (personOf(entry.party, rules) ? PEOPLE : null) ??
    seeded(entry.party) ??
    CATCH_ALL
  );
}

/** What one tap teaches about a name: its category, whether it's paid monthly, or the person it is. */
export type Lesson = { category: string | null } | { monthly: boolean } | { person: string | null };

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
export function isMonthly(e: Counted & Pick<MoneyRow, "party" | "monthly" | "one_off">, rules: Rule[]): boolean {
  if (e.direction !== "out" || isTransfer(e) || e.one_off) return false;
  return e.monthly ?? ruleFor(e.party, rules, "monthly")?.monthly ?? MONTHLY_KINDS.includes(e.kind);
}

// ---------- what each entry counts as ----------

/**
 * What an entry does to the numbers. Out: a spend, a transfer, or cancelled by a reversal.
 * In: the reversal itself (counts nowhere), a refund or a paid-back payment (each comes off
 * spending), money from a person (their balance), or income. And either way, on the credit card
 * while it isn't in use: its bill counts instead.
 */
export type Role = "spend" | "transfer" | "cancelled" | "reversal" | "refund" | "settles" | "person" | "income" | "card";

/** The savings account paying the credit card's bill (the parser names it). */
export function isCardBill(e: Pick<MoneyRow, "account" | "direction" | "kind" | "party">): boolean {
  return e.account === "savings" && e.direction === "out" && e.kind === "emi" && partyKey(e.party).startsWith("CREDIT CARD BILL");
}

/**
 * Each entry's role, by id. A credit from a name already paid is a refund from that merchant,
 * unless a tap has said the name is a person. While the card isn't in use, its own entries count
 * nowhere and its bill is the spend (an EMI); in use, its spends count and the bill is a transfer.
 */
export function rolesOf(entries: MoneyRow[], rules: Rule[], cardInUse = false): Map<string, Role> {
  const reversed = new Set(entries.flatMap((e) => (e.reverses ? [e.reverses] : [])));
  const paid = entries.filter((e) => e.direction === "out" && !reversed.has(e.key) && !isTransfer(e)).map((e) => e.party);
  const role = (e: MoneyRow): Role => {
    if (e.account === "credit" && !cardInUse) return "card";
    if (cardInUse && isCardBill(e)) return reversed.has(e.key) ? "cancelled" : "transfer";
    if (e.direction === "out") return reversed.has(e.key) ? "cancelled" : isTransfer(e) ? "transfer" : "spend";
    if (e.reverses) return "reversal";
    if (e.settles) return "settles";
    if (personOf(e.party, rules)) return "person";
    if (e.kind === "refund" || (e.kind === "upi" && paid.some((p) => sameParty(p, e.party)))) return "refund";
    return "income";
  };
  return new Map(entries.map((e) => [e.id, role(e)]));
}

/** Spending, less what came back to it: refunds and paid-back payments. */
export function spent(entries: Pick<MoneyRow, "id" | "amount_paise">[], roles: Map<string, Role>): number {
  return entries.reduce((sum, e) => {
    const role = roles.get(e.id);
    if (role === "spend") return sum + e.amount_paise;
    return role === "refund" || role === "settles" ? sum - e.amount_paise : sum;
  }, 0);
}

/** What credits have paid back of each payment, by the payment's id. */
export function paidBack(entries: MoneyRow[], roles: Map<string, Role>): Map<string, number> {
  const back = new Map<string, number>();
  for (const e of entries) if (e.settles && roles.get(e.id) === "settles") back.set(e.settles, (back.get(e.settles) ?? 0) + e.amount_paise);
  return back;
}

/** One person, under every name of theirs: what I paid them and what they sent back. */
export interface Person {
  name: string;
  paid: number;
  received: number;
}

/**
 * Each person's running balance since install: paid to them (spends and transfers alike), less
 * received from them. A credit that pays back one payment stays out of it.
 */
export function people(entries: MoneyRow[], rules: Rule[], roles: Map<string, Role>): Person[] {
  const byName = new Map<string, Person>();
  for (const e of entries) {
    const name = personOf(e.party, rules);
    const role = roles.get(e.id);
    if (!name || role === "cancelled") continue;
    const p = byName.get(name) ?? { name, paid: 0, received: 0 };
    if (e.direction === "out") p.paid += e.amount_paise;
    else if (role === "person") p.received += e.amount_paise;
    byName.set(name, p);
  }
  return [...byName.values()].sort((a, b) => Math.abs(b.paid - b.received) - Math.abs(a.paid - a.received) || a.name.localeCompare(b.name));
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
  const out = (e: MoneyRow) => e.direction === "out" && !isTransfer(e);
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

// ---------- goals ----------

/** A savings goal: `monthly_paise` set aside on each 1st from `from`, until it reaches its target. */
export interface Goal {
  id: string;
  name: string;
  target_paise: number;
  monthly_paise: number;
  /** The first month it sets aside from, YYYY-MM-01. */
  from: string;
  /** What it had saved before `from`: changing the monthly amount starts it over from that month. */
  saved_paise: number;
}

/** A goal this month: its share set aside on the 1st, and saved with it. */
export interface GoalMonth {
  goal: Goal;
  share: number;
  saved: number;
}

const monthsFrom = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));

/** Saved before this month: each month since `from` at its monthly amount, up to the target. */
function savedBefore(goal: Goal, today: string): number {
  return Math.min(goal.target_paise, goal.saved_paise + Math.max(0, monthsFrom(goal.from, today)) * goal.monthly_paise);
}

export function goalMonth(goal: Goal, today: string): GoalMonth {
  const before = savedBefore(goal, today);
  const share = monthsFrom(goal.from, today) < 0 ? 0 : Math.min(goal.monthly_paise, goal.target_paise - before);
  return { goal, share, saved: before + share };
}

/** A new monthly amount from this month on, keeping what the old one saved. */
export function retimeGoal(goal: Goal, monthly_paise: number, today: string): Goal {
  return { ...goal, monthly_paise, saved_paise: savedBefore(goal, today), from: firstOf(today) };
}

/** Goals as stored, keeping only the ones whole enough to count. */
export function readGoals(raw: unknown): Goal[] {
  if (!Array.isArray(raw)) return [];
  const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
  return raw.flatMap((g: Partial<Goal>) =>
    g &&
    typeof g.id === "string" &&
    typeof g.name === "string" &&
    g.name.trim() &&
    whole(g.target_paise) &&
    g.target_paise > 0 &&
    whole(g.monthly_paise) &&
    g.monthly_paise > 0 &&
    typeof g.from === "string" &&
    /^\d{4}-\d{2}-01$/.test(g.from) &&
    whole(g.saved_paise)
      ? [{ id: g.id, name: g.name.trim().slice(0, 40), target_paise: g.target_paise, monthly_paise: g.monthly_paise, from: g.from, saved_paise: g.saved_paise }]
      : []
  );
}

/** The month so far, as the Money page heads it. */
export interface Month {
  /** Spending from the 1st to today, one-offs included, less refunds and paid-back payments. */
  spent: number;
  oneOffs: number;
  /** Income and money from people this month; refunds and paybacks are in spent instead. */
  moneyIn: number;
  /** Money moved this month: transfers out and cash taken out at a branch. */
  transfers: number;
  aside: Aside[];
  goals: GoalMonth[];
  /** Kept back on the 1st: the monthly payments, and each goal's share. */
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

export function month(args: {
  entries: MoneyRow[];
  upcoming: Announced[];
  rules: Rule[];
  budget: number | null;
  today: string;
  cardInUse?: boolean;
  goals?: Goal[];
  /** From rolesOf, when the page has them already. */
  roles?: Map<string, Role>;
}): Month {
  const { entries, upcoming, rules, budget, today } = args;
  const roles = args.roles ?? rolesOf(entries, rules, args.cardInUse);
  const start = firstOf(today);
  const thisMonth = entries.filter((e) => e.date >= start && e.date <= today);
  const sum = (role: Role) => thisMonth.reduce((total, e) => (roles.get(e.id) === role ? total + e.amount_paise : total), 0);
  const total = spent(thisMonth, roles);
  const oneOffs = spent(thisMonth.filter((e) => e.one_off === true), roles);
  // Only spends set aside: a cancelled payment was never paid, and a card bill paid while the
  // card is in use is a transfer.
  const aside = setAside(entries.filter((e) => roles.get(e.id) === "spend"), upcoming, rules, today);
  const goals = (args.goals ?? []).map((g) => goalMonth(g, today));
  const kept = aside.reduce((sum, a) => sum + a.paise, 0) + goals.reduce((sum, g) => sum + g.share, 0);
  const daysLeft = daysBetween(today, lastOf(today)) + 1;
  const left = budget === null ? null : budget - (total - oneOffs) - kept;
  const perDay = left === null ? null : left > 0 ? Math.floor(left / daysLeft / 100) * 100 : 0;
  const later = announcedOnce(upcoming)
    .filter((u) => u.due > lastOf(today))
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((u) => ({ party: u.party, paise: u.amount_paise, due: u.due, announced: true }));
  return { spent: total, oneOffs, moneyIn: sum("income") + sum("person"), transfers: sum("transfer"), aside, goals, setAside: kept, later, left, perDay, daysLeft };
}

// ---------- pushes ----------

/** Kinds that never count against a day's pace, with monthly payments and one-offs. */
const OFF_PACE: Kind[] = ["emi", "charge"];

/**
 * Today's spend, once it passes what "a day" allowed this morning: no monthly payments, EMIs,
 * charges or one-offs, less what came back today. Null within pace, or without a budget.
 */
export function overPace(args: {
  entries: MoneyRow[];
  upcoming: Announced[];
  rules: Rule[];
  budget: number | null;
  today: string;
  cardInUse?: boolean;
  goals?: Goal[];
}): { spent: number; allowed: number } | null {
  const { entries, upcoming, rules, budget, today, cardInUse, goals } = args;
  const allowed = month({ entries: entries.filter((e) => e.date < today), upcoming, rules, budget, today, cardInUse, goals }).perDay;
  if (allowed === null) return null;
  const counted = entries.filter((e) => e.date === today && !e.one_off && !isMonthly(e, rules) && !OFF_PACE.includes(e.kind));
  const total = spent(counted, rolesOf(entries, rules, cardInUse));
  return total > allowed ? { spent: total, allowed } : null;
}

/** The category the habit tracker reads its spending from. */
export const HABIT_CATEGORY = "Smokes & drinks";

/** Spending from one day to another, both included, less what came back: in all, and by category. */
export function spendIn(entries: MoneyRow[], rules: Rule[], roles: Map<string, Role>, from: string, to: string): { total: number; byCategory: Map<string, number> } {
  const these = entries.filter((e) => e.date >= from && e.date <= to);
  const byCategory = new Map<string, number>();
  for (const e of these) {
    const role = roles.get(e.id);
    const sign = role === "spend" ? 1 : role === "refund" || role === "settles" ? -1 : 0;
    if (!sign) continue;
    // A paid-back payment comes off the category of the payment it pays back.
    const filed = role === "settles" ? (entries.find((p) => p.id === e.settles) ?? e) : e;
    const category = categoryOf(filed, rules);
    byCategory.set(category, (byCategory.get(category) ?? 0) + sign * e.amount_paise);
  }
  return { total: spent(these, roles), byCategory };
}

export interface Week {
  /** The 7 days to today, less what came back. */
  spent: number;
  /** The 7 days before those. */
  before: number;
  /** The category spent on most this week, less what came back to it. */
  top: { category: string; paise: number } | null;
}

/** The week to today against the week before, and where most of it went. */
export function week(entries: MoneyRow[], rules: Rule[], today: string, cardInUse = false): Week {
  const roles = rolesOf(entries, rules, cardInUse);
  const these = spendIn(entries, rules, roles, addDays(today, -6), today);
  const [top] = [...these.byCategory].filter(([, paise]) => paise > 0).sort((a, b) => b[1] - a[1]);
  return {
    spent: these.total,
    before: spendIn(entries, rules, roles, addDays(today, -13), addDays(today, -7)).total,
    top: top ? { category: top[0], paise: top[1] } : null,
  };
}

/** Over this, a spend asks once whether it's a one-off. */
export const ASK_OVER = 1_500_000;

/** A spend over ₹15,000 that isn't monthly and hasn't been answered yet. */
export function asksOneOff(e: MoneyRow, rules: Rule[]): boolean {
  return e.direction === "out" && !isTransfer(e) && e.amount_paise > ASK_OVER && e.one_off === null && !isMonthly(e, rules);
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
