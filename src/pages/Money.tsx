import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { asksOneOff, month, paidBack, people, recurring, rolesOf, rupees, spent, type Role, type Rule } from "@acadkit/core/money";
import { todayISO } from "@acadkit/core/dates";
import type { MoneyEntry } from "@/api/money";
import { BudgetSheet } from "@/components/money/budget-sheet";
import { ByHandSheet } from "@/components/money/by-hand-sheet";
import { LedgerDay, MonthGauge, MonthLedger, MonthNumber } from "@/components/money/looks";
import { EntrySheet } from "@/components/money/entry-sheet";
import { ComingUp, MonthCard, OneOffQuestions } from "@/components/money/month";
import { PeopleSheet } from "@/components/money/people-sheet";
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
import { cn } from "@/lib/utils";

/** Days the list shows at first, and adds each time it's asked for more. */
const DAYS_SHOWN = 30;

/** The look to show, while one is being picked (src/components/money/looks.tsx). */
function useLook() {
  const look = new URLSearchParams(window.location.search).get("look");
  return look === "number" || look === "gauge" || look === "ledger" ? look : "now";
}

/**
 * Money (docs/money.md): the month against the budget, then every payment by day, logged from
 * ICICI's texts, emails and statements on the Mac, and what's paid by hand. With the tracker's
 * lock on, it opens with Face ID or Touch ID.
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
  const settings = useMoneySettings().data;
  const budget = settings?.budget_paise ?? null;
  const cardInUse = settings?.card_in_use ?? false;
  const categories = useMoneyCategories();
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"by hand" | "budget" | "subscriptions" | "people" | null>(null);
  const [shown, setShown] = useState(DAYS_SHOWN);
  const today = todayISO();
  const look = useLook();
  const all = useMemo(() => entries.data ?? [], [entries.data]);
  const days = useMemo(() => byDay(all), [all]);
  const roles = useMemo(() => rolesOf(all, rules, cardInUse), [all, rules, cardInUse]);
  const back = useMemo(() => paidBack(all, roles), [all, roles]);
  const thisMonth = useMemo(() => month({ entries: all, upcoming, rules, budget, today, roles }), [all, upcoming, rules, budget, today, roles]);
  const lines = useMemo(() => recurring({ subscriptions, entries: all, upcoming, rules, today }), [subscriptions, all, upcoming, rules, today]);
  const persons = useMemo(() => people(all, rules, roles), [all, rules, roles]);
  const asks = all.filter((e) => e.date.slice(0, 7) === today.slice(0, 7) && roles.get(e.id) === "spend" && asksOneOff(e, rules));
  const close = () => setSheet(null);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-3 px-1">
        <h1 className="flex-1 text-2xl font-extrabold tracking-tight lg:text-3xl">Money</h1>
        <Button type="button" variant="secondary" size="sm" onClick={() => setSheet("by hand")}>
          <Plus className="h-4 w-4" aria-hidden /> Add payment
        </Button>
      </div>

      {!entries.isPending && (
        <>
          {look === "now" ? (
            <MonthCard
              month={thisMonth}
              budget={budget}
              today={today}
              onBudget={() => setSheet("budget")}
              onSubscriptions={() => setSheet("subscriptions")}
              onPeople={() => setSheet("people")}
            />
          ) : (
            (() => {
              const Card = look === "number" ? MonthNumber : look === "gauge" ? MonthGauge : MonthLedger;
              return (
                <Card
                  month={thisMonth}
                  budget={budget}
                  today={today}
                  entries={all}
                  rules={rules}
                  roles={roles}
                  onBudget={() => setSheet("budget")}
                  onSubscriptions={() => setSheet("subscriptions")}
                  onPeople={() => setSheet("people")}
                />
              );
            })()
          )}
          <OneOffQuestions entries={asks} today={today} />
          <ComingUp items={[...thisMonth.aside, ...thisMonth.later]} today={today} />
        </>
      )}

      {entries.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : days.length === 0 ? (
        <p className="card p-4 text-sm text-muted">
          Nothing yet. Payments show here once the Mac reads ICICI's texts, emails and statements, and what you pay by hand once you add it.
        </p>
      ) : (
        days.slice(0, shown).map((day) => {
          const Shown = look === "ledger" ? LedgerDay : Day;
          return <Shown key={day.date} {...day} today={today} rules={rules} roles={roles} back={back} onOpen={setOpenId} />;
        })
      )}

      {days.length > shown && (
        <Button type="button" variant="ghost" className="w-full" onClick={() => setShown((n) => n + DAYS_SHOWN)}>
          Show earlier days
        </Button>
      )}

      <EntrySheet
        entry={entries.data?.find((e) => e.id === openId) ?? null}
        entries={all}
        roles={roles}
        rules={rules}
        categories={categories}
        onClose={() => setOpenId(null)}
      />
      <ByHandSheet open={sheet === "by hand"} categories={categories} onClose={close} />
      <BudgetSheet open={sheet === "budget"} budget={budget} cardInUse={cardInUse} onClose={close} />
      <SubscriptionsSheet open={sheet === "subscriptions"} lines={lines} today={today} onClose={close} />
      <PeopleSheet open={sheet === "people"} persons={persons} rules={rules} onClose={close} />
    </div>
  );
}

/** One day's entries under its date and what was spent that day. */
function Day({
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
  /** What credits have paid back of each payment. */
  back: Map<string, number>;
  onOpen: (id: string) => void;
}) {
  const total = spent(entries, roles);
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
                <span className="mt-0.5 block text-xs text-muted">{lineOf(e, rules, roles.get(e.id)!, back.get(e.id))}</span>
              </span>
              <span
                className={cn(
                  "tabular shrink-0 text-sm font-semibold",
                  roles.get(e.id) === "cancelled" && "text-muted line-through",
                  roles.get(e.id) === "card" && "text-muted"
                )}
              >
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
