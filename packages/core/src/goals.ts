/**
 * Money's savings goals: each sets its monthly amount aside on the 1st, like a monthly payment,
 * until it reaches its target. Apart from money.ts so the data import can check goals without
 * loading the rest of Money.
 */

const firstOf = (day: string) => `${day.slice(0, 7)}-01`;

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
