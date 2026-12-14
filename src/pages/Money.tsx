import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { asksOneOff, month, recurring, rupees, spent, type Rule } from "@acadkit/core/money";
import { todayISO } from "@acadkit/core/dates";
import type { MoneyEntry } from "@/api/money";
import { BudgetSheet } from "@/components/money/budget-sheet";
import { CashSheet } from "@/components/money/cash-sheet";
import { EntrySheet } from "@/components/money/entry-sheet";
import { ComingUp, MonthCard, OneOffQuestions } from "@/components/money/month";
import { SubscriptionsSheet } from "@/components/money/subscriptions-sheet";
import { LockScreen } from "@/components/tracker/lock";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useLockGate } from "@/hooks/useLockGate";
import {
  useMoneyCategories,
  useMoneyEntries,
  useMoneyRules,
  useMoneySettings,
  useMoneySubscriptions,
  useMoneyUpcoming,
} from "@/hooks/useMoney";
import { byDay, dayLabel, lineOf, nameOf } from "@/lib/money";

/** Days the list shows at first, and adds each time it's asked for more. */
const DAYS_SHOWN = 30;

/**
 * Money (docs/money.md): the month against the budget, then every payment by day, logged from
 * ICICI's texts and emails on the Mac and cash added by hand. With the tracker's lock on, it
 * opens with Face ID or Touch ID.
 */
export default function Money() {
  const { ready, lock, locked } = useLockGate();
  if (!ready) return <Skeleton className="mx-auto h-64 max-w-2xl" />;
  if (lock && locked) return <LockScreen lock={lock} title="Money" />;
  return <Entries />;
}

function Entries() {
  const entries = useMoneyEntries();
  const { data: rules = [] } = useMoneyRules();
  const { data: upcoming = [] } = useMoneyUpcoming();
  const { data: subscriptions = [] } = useMoneySubscriptions();
  const budget = useMoneySettings().data?.budget_paise ?? null;
  const categories = useMoneyCategories();
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"cash" | "budget" | "subscriptions" | null>(null);
  const [shown, setShown] = useState(DAYS_SHOWN);
  const today = todayISO();
  const all = useMemo(() => entries.data ?? [], [entries.data]);
  const days = useMemo(() => byDay(all), [all]);
  const thisMonth = useMemo(() => month({ entries: all, upcoming, rules, budget, today }), [all, upcoming, rules, budget, today]);
  const lines = useMemo(() => recurring({ subscriptions, entries: all, upcoming, rules, today }), [subscriptions, all, upcoming, rules, today]);
  const asks = all.filter((e) => e.date.slice(0, 7) === today.slice(0, 7) && asksOneOff(e, rules));
  const close = () => setSheet(null);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-3 px-1">
        <h1 className="flex-1 text-2xl font-extrabold tracking-tight lg:text-3xl">Money</h1>
        <Button type="button" variant="secondary" size="sm" onClick={() => setSheet("cash")}>
          <Plus className="h-4 w-4" aria-hidden /> Add cash
        </Button>
      </div>

      {!entries.isPending && (
        <>
          <MonthCard
            month={thisMonth}
            budget={budget}
            today={today}
            onBudget={() => setSheet("budget")}
            onSubscriptions={() => setSheet("subscriptions")}
          />
          <OneOffQuestions entries={asks} today={today} />
          <ComingUp items={[...thisMonth.aside, ...thisMonth.later]} today={today} />
        </>
      )}

      {entries.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : days.length === 0 ? (
        <p className="card p-4 text-sm text-muted">
          Nothing yet. Payments show here once the Mac reads ICICI's texts and emails, and cash shows once you add it.
        </p>
      ) : (
        days.slice(0, shown).map((day) => <Day key={day.date} {...day} today={today} rules={rules} onOpen={setOpenId} />)
      )}

      {days.length > shown && (
        <Button type="button" variant="ghost" className="w-full" onClick={() => setShown((n) => n + DAYS_SHOWN)}>
          Show earlier days
        </Button>
      )}

      <EntrySheet
        entry={entries.data?.find((e) => e.id === openId) ?? null}
        rules={rules}
        categories={categories}
        onClose={() => setOpenId(null)}
      />
      <CashSheet open={sheet === "cash"} categories={categories} onClose={close} />
      <BudgetSheet open={sheet === "budget"} budget={budget} onClose={close} />
      <SubscriptionsSheet open={sheet === "subscriptions"} lines={lines} today={today} onClose={close} />
    </div>
  );
}

/** One day's entries under its date and what was spent that day. */
function Day({
  date,
  entries,
  today,
  rules,
  onOpen,
}: {
  date: string;
  entries: MoneyEntry[];
  today: string;
  rules: Rule[];
  onOpen: (id: string) => void;
}) {
  const total = spent(entries);
  return (
    <section aria-labelledby={`day-${date}`} className="space-y-1.5">
      <div className="flex items-baseline gap-3 px-1">
        <h2 id={`day-${date}`} className="flex-1 text-sm font-bold">
          {dayLabel(date, today)}
        </h2>
        {total > 0 && <span className="tabular text-sm text-muted">{rupees(total)}</span>}
      </div>
      <ul className="card divide-y px-4">
        {entries.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => onOpen(e.id)} className="flex w-full items-center gap-3 py-3 text-left">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{nameOf(e)}</span>
                <span className="mt-0.5 block text-xs text-muted">{lineOf(e, rules)}</span>
              </span>
              <span className="tabular shrink-0 text-sm font-semibold">
                {e.direction === "in" && "+"}
                {rupees(e.amount_paise)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
