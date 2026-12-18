/** The Money tool, there only while the key's Money switch is on (feed_tokens.money, migration 082). */
import { readGoals } from "../../../packages/core/src/goals.ts";
import { addMonths, categoryOf, month, recurring, rolesOf, rupees, spendIn, type Announced, type MoneyRow, type Rule, type Subscription } from "../../../packages/core/src/money.ts";
import { ToolError, type Args } from "./args.ts";
import type { Context, Tool } from "./tools.ts";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

interface MoneySettings {
  budget_paise: number | null;
  card_in_use: boolean;
  goals: unknown;
}

async function money(args: Args, { reader, day }: Context) {
  const thisMonth = day.slice(0, 7);
  const asked = (args.month as string | undefined) ?? thisMonth;
  if (!MONTH.test(asked)) throw new ToolError('"month" must look like 2026-12');
  if (asked > thisMonth) throw new ToolError(`${asked} hasn't started yet`);
  const current = asked === thisMonth;
  const start = `${asked}-01`;
  const end = current ? day : new Date(Date.parse(`${addMonths(start, 1)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const [entries, rules, upcoming, subscriptions, settings] = await Promise.all([
    reader.rows<MoneyRow>("money_entries"),
    reader.rows<Rule>("money_rules"),
    reader.rows<Announced>("money_upcoming"),
    reader.rows<Subscription>("money_subscriptions"),
    reader.rows<MoneySettings>("money_settings"),
  ]);
  const cardInUse = settings[0]?.card_in_use ?? false;
  const roles = rolesOf(entries, rules, cardInUse);
  const { total, byCategory } = spendIn(entries, rules, roles, start, end);
  const payments = entries.filter((e) => e.date >= start && e.date <= end).sort((a, b) => b.date.localeCompare(a.date));
  const limit = (args.limit as number | undefined) ?? 30;
  const summary = {
    month: asked,
    spent: rupees(total),
    by_category: [...byCategory].sort((a, b) => b[1] - a[1]).map(([category, paise]) => ({ category, spent: rupees(paise) })),
    payments_in_all: payments.length,
    payments: payments.slice(0, limit).map((e) => ({ date: e.date, to_or_from: e.party, amount: rupees(e.amount_paise), direction: e.direction, category: categoryOf(e, rules), counts_as: roles.get(e.id) })),
  };
  if (!current) return summary;
  const budget = settings[0]?.budget_paise ?? null;
  const m = month({ entries, upcoming, rules, budget, today: day, goals: readGoals(settings[0]?.goals), roles });
  return {
    ...summary,
    budget: budget === null ? null : rupees(budget),
    left: m.left === null ? null : rupees(m.left),
    can_spend_a_day: m.perDay === null ? null : rupees(m.perDay),
    days_left: m.daysLeft,
    coming_up: [...m.aside, ...m.later].map((a) => ({ to: a.party, amount: rupees(a.paise), due: a.due })),
    subscriptions: recurring({ subscriptions, entries, upcoming, rules, today: day }).map((r) => ({ to: r.party, amount: r.paid === null ? null : rupees(r.paid), every: r.every, next: r.next })),
  };
}

export const moneyTools: Tool[] = [
  {
    name: "money",
    title: "Money",
    description: "A month's spending: the total, the categories, the payments and, for this month, what's left of the budget and what's coming up.",
    params: {
      month: { type: "string", description: "The month, as YYYY-MM. Leave it out for this month." },
      limit: { type: "integer", description: "How many payments to list. 30 when left out.", min: 1, max: 200 },
    },
    run: money,
  },
];
