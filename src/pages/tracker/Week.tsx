import { toast } from "sonner";
import { WeightField } from "@/components/tracker/fields";
import { HabitChart } from "@/components/tracker/habit-chart";
import { change, saveWeight, totalLine, weeks, type Totals, type WeekSummary } from "@/lib/tracker";
import { trackerStore, useTracker } from "@/lib/trackerStore";
import { addDays, formatDate, parseISODate, todayISO } from "@acadkit/core/dates";

const LINES: { key: keyof Totals; label: string; unit?: string }[] = [
  { key: "habit", label: "Habit" },
  { key: "cigarettes", label: "Cigarettes" },
  { key: "softDrinks", label: "Soft drinks" },
  { key: "studyMin", label: "Study", unit: " min" },
  { key: "exerciseMin", label: "Walk/exercise", unit: " min" },
];

/** "7–13 Dec", or "28 Dec–3 Jan" across a month. */
function weekRange(start: string): string {
  const end = addDays(start, 6);
  const sameMonth = parseISODate(start).getMonth() === parseISODate(end).getMonth();
  return `${sameMonth ? parseISODate(start).getDate() : formatDate(start)}–${formatDate(end)}`;
}

function WeekCard({ week }: { week: WeekSummary }) {
  return (
    <section aria-label={`Week of ${formatDate(week.start)}`} className="card p-4">
      <h2 className="text-base font-bold">{week.current ? "This week" : weekRange(week.start)}</h2>
      <p className="mt-0.5 text-xs text-muted">
        {week.current
          ? `${weekRange(week.start)}, so far. Compared with the same days last week.`
          : week.before
            ? "Compared with the week before."
            : "Nothing logged the week before."}
      </p>
      <ul className="tabular mt-3 space-y-1.5 text-sm">
        {LINES.map(({ key, label, unit }) => (
          <li key={key}>{totalLine(label, week.totals[key], week.before ? week.before[key] : null, unit)}</li>
        ))}
      </ul>
      <div className="mt-3 border-t pt-3">
        <WeightField
          label={`Weight, week of ${formatDate(week.start)}, kg`}
          value={week.weight}
          onSave={(kg) =>
            void trackerStore()
              .update((d) => saveWeight(d, week.start, kg))
              .catch(() => toast.error("Couldn't save on this device"))
          }
        />
        {week.weight !== null && week.weightBefore !== null && (
          <p className="tabular mt-1 text-right text-xs text-muted">{change(week.weight, week.weightBefore, " kg")} from the week before</p>
        )}
      </div>
    </section>
  );
}

/** Weekly totals, newest first, with Habit's on a chart above them. */
export default function TrackerWeek() {
  const { data } = useTracker();
  const list = weeks(data, todayISO());
  return (
    <div className="space-y-4">
      <HabitChart weeks={list} />
      {list.map((w) => (
        <WeekCard key={w.start} week={w} />
      ))}
    </div>
  );
}
