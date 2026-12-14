import { rupees, type Aside, type Month } from "@acadkit/core/money";
import { formatDate } from "@acadkit/core/dates";
import type { MoneyEntry } from "@/api/money";
import { Button } from "@/components/ui/button";
import { useUpdateMoneyEntry } from "@/hooks/useMoney";
import { dayLabel, dueLabel, nameOf } from "@/lib/money";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** The month so far: what's left and a day's share, or what was spent before there's a budget. */
export function MonthCard({
  month,
  budget,
  today,
  onBudget,
  onSubscriptions,
  onPeople,
}: {
  month: Month;
  budget: number | null;
  today: string;
  onBudget: () => void;
  onSubscriptions: () => void;
  onPeople: () => void;
}) {
  const { left, perDay, daysLeft, spent, oneOffs, moneyIn, transfers, aside, setAside } = month;
  const moved = [moneyIn > 0 && `${rupees(moneyIn)} in`, transfers > 0 && `${rupees(transfers)} in transfers`].filter(Boolean).join(" · ");
  const name = formatDate(today, { day: undefined, month: "long" });

  return (
    <section aria-labelledby="money-month" className="card space-y-3 p-4">
      <h2 id="money-month" className="text-sm font-bold">
        {name}
      </h2>

      {left === null ? (
        <div>
          <p className="tabular text-3xl font-extrabold tracking-tight">{rupees(spent)} spent</p>
          <p className="mt-1 text-sm text-muted">A budget shows what's left, and what that leaves a day.</p>
        </div>
      ) : (
        <div>
          <p className="tabular text-3xl font-extrabold tracking-tight">{left < 0 ? `${rupees(-left)} over` : `${rupees(left)} left`}</p>
          <p className="tabular mt-1 text-sm font-semibold">
            {left < 0 ? `${days(daysLeft)} to go` : `${rupees(perDay!)} a day for ${days(daysLeft)}`}
          </p>
        </div>
      )}

      {(left !== null || setAside > 0 || moved) && (
        <div className="tabular space-y-0.5 text-sm text-muted">
          {left !== null && (
            <p>
              Spent {rupees(spent)}
              {oneOffs > 0 && `, ${rupees(oneOffs)} of it one-offs`}
            </p>
          )}
          {setAside > 0 && (
            <p>
              {rupees(setAside)} set aside for {aside.length} monthly payment{aside.length === 1 ? "" : "s"}
            </p>
          )}
          {moved && <p>{moved}</p>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onBudget}>
          {budget === null ? "Set a budget" : `Budget ${rupees(budget)}`}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onSubscriptions}>
          Subscriptions
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onPeople}>
          People
        </Button>
      </div>
    </section>
  );
}

/** Spends over ₹15,000 this month, each asked once: a one-off sits outside the budget. */
export function OneOffQuestions({ entries, today }: { entries: MoneyEntry[]; today: string }) {
  const update = useUpdateMoneyEntry();
  if (entries.length === 0) return null;
  const answer = (id: string, one_off: boolean) => update.mutate({ id, patch: { one_off } });

  return (
    <section aria-labelledby="money-one-offs" className="card space-y-3 p-4">
      <h2 id="money-one-offs" className="text-sm font-bold">
        One-off?
      </h2>
      <p className="text-xs text-muted">A one-off counts in spent but stays outside the budget.</p>
      <ul className="space-y-3">
        {entries.map((e) => (
          <li key={e.id} className="space-y-2">
            <p className="tabular text-sm">
              <span className="font-semibold">{rupees(e.amount_paise)}</span> to {nameOf(e)} · {dayLabel(e.date, today)}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => answer(e.id, true)}>
                One-off
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => answer(e.id, false)}>
                Part of the month
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Each monthly payment set aside, then what the bank announced for after this month. */
export function ComingUp({ items, today }: { items: Aside[]; today: string }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="money-coming-up" className="space-y-1.5">
      <h2 id="money-coming-up" className="px-1 text-sm font-bold">
        Coming up
      </h2>
      <ul className="card divide-y px-4">
        {items.map((a) => (
          <li key={`${a.party}:${a.due}`} className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{nameOf(a)}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {sentence(dueLabel(a.due, today))} · {a.announced ? "announced by ICICI" : "last month's amount"}
              </span>
            </span>
            <span className="tabular shrink-0 text-sm font-semibold">{rupees(a.paise)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const sentence = (s: string) => s[0].toUpperCase() + s.slice(1);
