import { rupees, type Aside, type Month } from "@acadkit/core/money";
import { formatDate } from "@acadkit/core/dates";
import type { MoneyEntry } from "@/api/money";
import { Button } from "@/components/ui/button";
import { useUpdateMoneyEntry } from "@/hooks/useMoney";
import { dayLabel, dueLabel, nameOf } from "@/lib/money";
import { cn } from "@/lib/utils";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/**
 * The month so far: what's left and a day's share, a bar of the budget split into spent, set aside
 * and left, and those figures under it. Before a budget, what's spent.
 */
export function MonthCard({
  month,
  budget,
  today,
  onBudget,
  onSubscriptions,
  onPeople,
  onGoal,
}: {
  month: Month;
  budget: number | null;
  today: string;
  onBudget: () => void;
  onSubscriptions: () => void;
  onPeople: () => void;
  onGoal: () => void;
}) {
  const { left, perDay, daysLeft, spent, oneOffs, moneyIn, transfers, aside, goals, setAside } = month;
  const saving = goals.filter((g) => g.share > 0).length;
  const keptFor = [
    aside.length > 0 && `${aside.length} monthly payment${aside.length === 1 ? "" : "s"}`,
    saving > 0 && `${saving} goal${saving === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(" and ");
  const moved = [moneyIn > 0 && `${rupees(moneyIn)} in`, transfers > 0 && `${rupees(transfers)} in transfers`].filter(Boolean).join(" · ");
  const name = formatDate(today, { day: undefined, month: "long" });
  const inBudget = spent - oneOffs;
  const share = (paise: number) => `${budget ? Math.min(100, (paise / budget) * 100) : 0}%`;
  const parts = (
    [
      ["bg-ink", inBudget],
      ["bg-line/30", setAside],
      ["bg-brand", Math.max(left ?? 0, 0)],
    ] as const
  ).filter(([, paise]) => paise > 0);

  return (
    <section aria-labelledby="money-month" className="card space-y-3 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="money-month" className="eyebrow text-muted">
          {name}
        </h2>
        {left !== null && <p className="eyebrow text-muted">{days(daysLeft)} to go</p>}
      </div>

      {left === null ? (
        <div>
          <p className="tabular text-4xl leading-none">
            {rupees(spent)}
            <span className="text-sm text-muted"> spent</span>
          </p>
          <p className="mt-2 text-sm text-muted">A budget shows what's left, and what that leaves a day.</p>
        </div>
      ) : (
        <div className="flex items-baseline justify-between gap-3">
          <p className="tabular text-4xl leading-none">
            {rupees(Math.abs(left))}
            <span className="text-sm text-muted"> {left < 0 ? "over" : "left"}</span>
          </p>
          {left >= 0 && (
            <p className="tabular text-2xl leading-none">
              {rupees(perDay!)}
              <span className="text-sm text-muted"> a day</span>
            </p>
          )}
        </div>
      )}

      {budget !== null && parts.length > 0 && (
        <div aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-line/10">
          {parts.map(([colour, paise]) => (
            <span key={colour} className={cn("rounded-full", colour)} style={{ width: share(paise) }} />
          ))}
        </div>
      )}

      <div className="tabular space-y-0.5 text-xs font-semibold text-muted">
        {budget !== null && left !== null ? (
          <p>
            {[`${rupees(inBudget)} spent`, setAside > 0 && `${rupees(setAside)} set aside`, `${rupees(Math.max(left, 0))} left of ${rupees(budget)}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : (
          setAside > 0 && (
            <p>
              {rupees(setAside)} set aside for {keptFor}
            </p>
          )
        )}
        {budget !== null && oneOffs > 0 && <p>{rupees(oneOffs)} in one-offs, outside the budget</p>}
        {moved && <p>{moved}</p>}
      </div>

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
        <Button type="button" variant="ghost" size="sm" onClick={onGoal}>
          New goal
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
