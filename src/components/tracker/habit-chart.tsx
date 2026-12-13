import { formatDate } from "@acadkit/core/dates";
import type { WeekSummary } from "@/lib/tracker";
import { cn } from "@/lib/utils";

/** Weeks the chart shows, at most. */
const SHOWN = 12;

/**
 * Habit's weekly totals as plain bars, oldest on the left. The week still
 * running is paler and labelled "so far"; the list below the chart has
 * every number, so only the last two bars carry theirs.
 */
export function HabitChart({ weeks }: { weeks: WeekSummary[] }) {
  const shown = weeks.slice(0, SHOWN).reverse();
  const top = Math.max(1, ...shown.map((w) => w.totals.habit));
  const labelled = new Set(shown.slice(-2).map((w) => w.start));
  const summary = shown.map((w) => `${formatDate(w.start)}: ${w.totals.habit}${w.current ? " so far" : ""}`).join(", ");

  return (
    <figure className="card p-4">
      <figcaption className="text-sm font-bold">Habit, weekly totals</figcaption>
      <div role="img" aria-label={`Habit by week. ${summary}`} className="mt-6 flex h-32 items-end gap-[2px] border-b border-muted/40">
        {shown.map((w) => (
          <div
            key={w.start}
            title={`Week of ${formatDate(w.start)}: ${w.totals.habit}${w.current ? " so far" : ""}`}
            className="flex h-full min-w-0 flex-1 items-end justify-center"
          >
            <div
              className={cn("relative w-full max-w-8 rounded-t-[4px]", w.current ? "bg-muted/35" : "bg-muted/80")}
              style={{ height: `${(w.totals.habit / top) * 100}%` }}
            >
              {labelled.has(w.start) && (
                <span className="tabular absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-xs text-muted">{w.totals.habit}</span>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted">
        <span>{formatDate(shown[0].start)}</span>
        {shown.length > 1 && <span>{shown[shown.length - 1].current ? "This week, so far" : formatDate(shown[shown.length - 1].start)}</span>}
      </div>
    </figure>
  );
}
