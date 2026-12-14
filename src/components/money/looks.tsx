/**
 * Three looks for the Money page, to pick one (docs/money.md, step 11). `?look=number`, `gauge` or
 * `ledger` switches the month card and the day list; no parameter keeps the page as it is. The
 * pick becomes the page and this switch goes.
 */

import { categoryOf, rupees, spendIn, spent, type Month, type Role, type Rule } from "@acadkit/core/money";
import { formatDate } from "@acadkit/core/dates";
import type { MoneyEntry } from "@/api/money";
import { Button } from "@/components/ui/button";
import { Dot } from "@/components/ui/misc";
import { ProgressRing } from "@/components/viz/progress-ring";
import { dayLabel, lineOf, nameOf } from "@/lib/money";
import { cn } from "@/lib/utils";

/** A colour per category, for the dots. */
const COLOURS: Record<string, string> = {
  "Food out": "#fb923c",
  Groceries: "#4ade80",
  Travel: "#22d3ee",
  Shopping: "#f472b6",
  "Bills & subscriptions": "#a78bfa",
  "Smokes & drinks": "#f87171",
  People: "#60a5fa",
  Study: "#facc15",
};
const colourOf = (category: string) => COLOURS[category] ?? "#a3a3a3";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

interface MonthProps {
  month: Month;
  budget: number | null;
  today: string;
  entries: MoneyEntry[];
  rules: Rule[];
  roles: Map<string, Role>;
  onBudget: () => void;
  onSubscriptions: () => void;
  onPeople: () => void;
}

/** This month's spending by category, the largest four. */
function byCategory({ entries, rules, roles, today }: Pick<MonthProps, "entries" | "rules" | "roles" | "today">) {
  return [...spendIn(entries, rules, roles, `${today.slice(0, 7)}-01`, today).byCategory]
    .filter(([, p]) => p > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
}

/** "₹3,200 in · ₹5,000 in transfers", or nothing. */
function Moved({ month, className }: { month: Month; className?: string }) {
  const moved = [month.moneyIn > 0 && `${rupees(month.moneyIn)} in`, month.transfers > 0 && `${rupees(month.transfers)} in transfers`].filter(Boolean).join(" · ");
  return moved ? <p className={cn("tabular text-sm font-semibold text-muted", className)}>{moved}</p> : null;
}

function Buttons({ budget, onBudget, onSubscriptions, onPeople }: Pick<MonthProps, "budget" | "onBudget" | "onSubscriptions" | "onPeople">) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" size="sm" onClick={onBudget}>
        {budget === null ? "Set a budget" : "Budget"}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onSubscriptions}>
        Subscriptions
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onPeople}>
        People
      </Button>
    </div>
  );
}

/** Chips of this month's categories, like Attendance's subjects. */
function CategoryChips({ cats }: { cats: [string, number][] }) {
  if (cats.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {cats.map(([category, paise]) => (
        <li key={category} className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold">
          <Dot color={colourOf(category)} />
          {category}
          <span className="tabular">{rupees(Math.round(paise / 100) * 100)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Look A: a day's share as the page's biggest number, the month under it, categories as chips. */
export function MonthNumber(props: MonthProps) {
  const { month, budget, today } = props;
  const { left, perDay, daysLeft, spent: total, setAside } = month;
  return (
    <section aria-labelledby="money-month" className="card space-y-4 p-5">
      <p id="money-month" className="eyebrow text-muted">
        {formatDate(today, { day: undefined, month: "long" })}
      </p>
      {left === null ? (
        <p className="tabular text-6xl leading-none">{rupees(total)}</p>
      ) : (
        <div>
          <p className="tabular text-7xl leading-none">{left < 0 ? rupees(-left) : rupees(perDay!)}</p>
          <p className="mt-2 eyebrow text-muted">{left < 0 ? "over the month" : `a day for ${days(daysLeft)}`}</p>
        </div>
      )}
      {left !== null && budget !== null && (
        <div className="tabular space-y-0.5 text-sm font-semibold text-muted">
          <p>
            {rupees(Math.max(left, 0))} left of {rupees(budget)}
          </p>
          <p>
            {rupees(total)} spent · {rupees(setAside)} set aside
          </p>
        </div>
      )}
      <Moved month={month} className="-mt-2" />
      <CategoryChips cats={byCategory(props)} />
      <Buttons {...props} />
    </section>
  );
}

/** Look B: the month as Attendance's gauge, a day's share inside it. */
export function MonthGauge(props: MonthProps) {
  const { month, budget, today } = props;
  const { left, perDay, daysLeft, spent: total, setAside } = month;
  const kept = budget && left !== null ? (Math.max(left, 0) / budget) * 100 : 0;
  return (
    <section aria-labelledby="money-month" className="card space-y-4 p-5">
      <p id="money-month" className="eyebrow text-center text-muted">
        {formatDate(today, { day: undefined, month: "long" })}
      </p>
      <div className="flex justify-center">
        <ProgressRing value={kept} size={210} strokeWidth={16} sweep={270} color={left !== null && left < 0 ? "var(--color-bad)" : "var(--color-brand)"}>
          <span className="flex flex-col items-center">
            <span className="tabular text-5xl leading-none">{left === null ? rupees(total) : left < 0 ? rupees(-left) : rupees(perDay!)}</span>
            <span className="mt-2 eyebrow text-muted">{left === null ? "spent" : left < 0 ? "over" : "a day"}</span>
          </span>
        </ProgressRing>
      </div>
      {left !== null && (
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            ["spent", total],
            ["set aside", setAside],
            [`left · ${days(daysLeft)}`, Math.max(left, 0)],
          ].map(([label, paise]) => (
            <div key={label as string} className="rounded-2xl border px-2 py-2.5">
              <dd className="tabular text-lg leading-none">{rupees(paise as number)}</dd>
              <dt className="mt-1.5 text-[11px] font-semibold text-muted">{label}</dt>
            </div>
          ))}
        </dl>
      )}
      <Moved month={month} className="text-center" />
      <div className="flex justify-center">
        <Buttons {...props} />
      </div>
    </section>
  );
}

/** Look C: one line for the month, a thin bar of the budget, and the days as a passbook. */
export function MonthLedger(props: MonthProps) {
  const { month, budget, today } = props;
  const { left, perDay, daysLeft, spent: total, oneOffs, setAside } = month;
  const share = (paise: number) => `${budget ? Math.max(0, Math.min(100, (paise / budget) * 100)) : 0}%`;
  return (
    <section aria-labelledby="money-month" className="card space-y-3 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p id="money-month" className="eyebrow text-muted">
          {formatDate(today, { day: undefined, month: "long" })}
        </p>
        {left !== null && <p className="eyebrow text-muted">{days(daysLeft)} left</p>}
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="tabular text-4xl leading-none">{left === null ? rupees(total) : left < 0 ? `−${rupees(-left)}` : rupees(left)}</p>
        {left !== null && <p className="tabular text-2xl leading-none">{left < 0 ? "₹0" : rupees(perDay!)}<span className="text-sm text-muted"> /day</span></p>}
      </div>
      {budget !== null && (
        <div aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-line/10">
          <span className="rounded-full bg-ink" style={{ width: share(total - oneOffs) }} />
          <span className="rounded-full bg-line/30" style={{ width: share(setAside) }} />
          <span className="rounded-full bg-brand" style={{ width: share(Math.max(left ?? 0, 0)) }} />
        </div>
      )}
      {budget !== null && (
        <p className="tabular text-xs font-semibold text-muted">
          {rupees(total - oneOffs)} spent · {rupees(setAside)} set aside · {rupees(Math.max(left ?? 0, 0))} left of {rupees(budget)}
        </p>
      )}
      <Moved month={month} className="-mt-2 text-xs" />
      <Buttons {...props} />
    </section>
  );
}

/** Look C's day: a passbook block, each row with its category's dot. */
export function LedgerDay({
  date,
  entries,
  today,
  rules,
  roles,
  back,
  onOpen,
}: {
  date: string;
  entries: MoneyEntry[];
  today: string;
  rules: Rule[];
  roles: Map<string, Role>;
  back: Map<string, number>;
  onOpen: (id: string) => void;
}) {
  const total = spent(entries, roles);
  return (
    <section aria-labelledby={`day-${date}`} className="card overflow-hidden">
      <div className="flex items-baseline gap-3 border-b px-4 py-2.5">
        <h2 id={`day-${date}`} className="eyebrow flex-1 text-muted">
          {dayLabel(date, today)}
        </h2>
        {total > 0 && <span className="tabular text-base">{rupees(total)}</span>}
      </div>
      <ul className="divide-y px-4">
        {entries.map((e) => {
          const role = roles.get(e.id)!;
          const counts = role === "spend";
          return (
            <li key={e.id}>
              <button type="button" onClick={() => onOpen(e.id)} className="flex w-full items-center gap-3 py-2.5 text-left">
                <Dot color={counts ? colourOf(categoryOf(e, rules)) : "transparent"} className={cn(!counts && "border border-line/30")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{nameOf(e)}</span>
                  <span className="block truncate text-xs text-muted">{lineOf(e, rules, role, back.get(e.id))}</span>
                </span>
                <span className={cn("tabular shrink-0 text-base", role === "cancelled" && "text-muted line-through", role === "card" && "text-muted", e.direction === "in" && role !== "card" && "text-good-deep")}>
                  {e.direction === "in" && "+"}
                  {rupees(e.amount_paise)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
