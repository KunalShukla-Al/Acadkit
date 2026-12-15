import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { asksOneOff, month, paidBack, people, recurring, rolesOf } from "@acadkit/core/money";
import { todayISO } from "@acadkit/core/dates";
import { BudgetSheet } from "@/components/money/budget-sheet";
import { ByHandSheet } from "@/components/money/by-hand-sheet";
import { Day } from "@/components/money/day";
import { EntrySheet } from "@/components/money/entry-sheet";
import { Goals, GoalSheet } from "@/components/money/goals";
import { ComingUp, MonthCard, OneOffQuestions } from "@/components/money/month";
import { PeopleSheet } from "@/components/money/people-sheet";
import { Proposals } from "@/components/money/proposals";
import { SubscriptionsSheet } from "@/components/money/subscriptions-sheet";
import { LockScreen } from "@/components/tracker/lock";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useLockGate } from "@/hooks/useLockGate";
import {
  useMoneyCategories,
  useMoneyEntries,
  useMoneyGoals,
  useMoneyRules,
  useMoneySettings,
  useMoneySubscriptions,
  useMoneyUpcoming,
} from "@/hooks/useMoney";
import { byDay } from "@/lib/money";

/** Days the list shows at first, and adds each time it's asked for more. */
const DAYS_SHOWN = 30;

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
  const goals = useMoneyGoals();
  const [openId, setOpenId] = useState<string | null>(null);
  const [goalId, setGoalId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"by hand" | "budget" | "subscriptions" | "people" | "goal" | null>(null);
  const [shown, setShown] = useState(DAYS_SHOWN);
  const today = todayISO();
  const all = useMemo(() => entries.data ?? [], [entries.data]);
  const days = useMemo(() => byDay(all), [all]);
  const roles = useMemo(() => rolesOf(all, rules, cardInUse), [all, rules, cardInUse]);
  const back = useMemo(() => paidBack(all, roles), [all, roles]);
  const thisMonth = useMemo(() => month({ entries: all, upcoming, rules, budget, today, goals, roles }), [all, upcoming, rules, budget, today, goals, roles]);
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
          <MonthCard
            month={thisMonth}
            budget={budget}
            today={today}
            onBudget={() => setSheet("budget")}
            onSubscriptions={() => setSheet("subscriptions")}
            onPeople={() => setSheet("people")}
            onGoal={() => {
              setGoalId(null);
              setSheet("goal");
            }}
          />
          <Proposals today={today} />
          <OneOffQuestions entries={asks} today={today} />
          <ComingUp items={[...thisMonth.aside, ...thisMonth.later]} today={today} />
          <Goals
            goals={thisMonth.goals}
            onOpen={(id) => {
              setGoalId(id);
              setSheet("goal");
            }}
          />
        </>
      )}

      {entries.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : days.length === 0 ? (
        <p className="card p-4 text-sm text-muted">
          Nothing yet. Payments show here once the Mac reads ICICI's texts, emails and statements, and what you pay by hand once you add it.
        </p>
      ) : (
        days.slice(0, shown).map((day) => <Day key={day.date} {...day} today={today} rules={rules} roles={roles} back={back} onOpen={setOpenId} />)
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
      <GoalSheet open={sheet === "goal"} id={goalId} today={today} onClose={close} />
    </div>
  );
}
