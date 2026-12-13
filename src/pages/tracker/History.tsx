import { Link, useOutletContext } from "react-router-dom";
import { Download } from "lucide-react";
import { PrivacyCard } from "@/components/tracker/lock";
import { Button } from "@/components/ui/button";
import { saveFile } from "@/lib/saveFile";
import { toCsv, type DayEntry } from "@/lib/tracker";
import { useTracker } from "@/lib/trackerStore";
import { formatDate, todayISO } from "@acadkit/core/dates";
import type { TrackerOutlet } from "@/pages/tracker/Tracker";

/** "Habit 3 · Cigarettes 4 · Soft drinks 0 · Study 90 min · Walk 30 min · slept 23:40" */
function numbers(e: DayEntry): string {
  const parts = [`Habit ${e.habit}`, `Cigarettes ${e.cigarettes}`, `Soft drinks ${e.softDrinks}`, `Study ${e.studyMin} min`, `Walk ${e.exerciseMin} min`];
  if (e.sleptAt) parts.push(`slept ${e.sleptAt}`);
  return parts.join(" · ");
}

/** Every day logged, newest first; a day opens to edit. Export and the PIN sit below. */
export default function TrackerHistory() {
  const { data, lock } = useTracker();
  const { keepOpen } = useOutletContext<TrackerOutlet>();
  const today = todayISO();
  const list = Object.values(data.days).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 px-1">
        <p className="flex-1 text-sm text-muted">
          {list.length} day{list.length === 1 ? "" : "s"} logged
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={list.length === 0}
          onClick={() => saveFile(new Blob(["\uFEFF", toCsv(data)], { type: "text/csv" }), `tracker-${today}.csv`)}
        >
          <Download className="h-4 w-4" aria-hidden /> Export CSV
        </Button>
      </div>

      {list.length === 0 ? (
        <p className="card p-4 text-sm text-muted">Nothing logged yet. Today's entry starts the history.</p>
      ) : (
        <ul className="card divide-y px-4" aria-label="Days logged">
          {list.map((e) => (
            <li key={e.date}>
              <Link to={e.date === today ? "/tracker" : `/tracker/day/${e.date}`} className="block py-3">
                <span className="block text-sm font-semibold">{formatDate(e.date, { weekday: "short", year: "numeric" })}</span>
                <span className="tabular mt-0.5 block text-xs text-muted">{numbers(e)}</span>
                {(e.trigger || e.note) && (
                  <span className="mt-0.5 block truncate text-xs text-muted">{[e.trigger, e.note].filter(Boolean).join(" · ")}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <PrivacyCard lock={lock} onLockSet={keepOpen} />
    </div>
  );
}
