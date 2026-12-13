import { Navigate, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CountRow, NumberField } from "@/components/tracker/fields";
import { ReviewCard } from "@/components/tracker/review-card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useDialog } from "@/hooks/useDialog";
import { bump, COUNTS, emptyDay, LIMITS, removeDay, reviewDue, saveDay, type DayEntry, type TrackerData } from "@/lib/tracker";
import { trackerStore, useTracker } from "@/lib/trackerStore";
import { formatDate, todayISO } from "@acadkit/core/dates";

const MINUTES = [
  { key: "studyMin", label: "Study" },
  { key: "exerciseMin", label: "Walk/exercise" },
] as const;

/** Saves `change`, saying so if this device refuses to keep it. */
function save(change: (data: TrackerData) => TrackerData) {
  trackerStore()
    .update(change)
    .catch(() => toast.error("Couldn't save on this device"));
}

/**
 * One day's entry: today's at /tracker, any earlier day's at
 * /tracker/day/<date>. Every change is saved as it's made.
 */
export default function TrackerDay() {
  const { date: param } = useParams();
  const navigate = useNavigate();
  const dialog = useDialog();
  const { data } = useTracker();
  const today = todayISO();

  if (param !== undefined && !(/^\d{4}-\d{2}-\d{2}$/.test(param) && param < today)) return <Navigate to="/tracker" replace />;
  const date = param ?? today;
  const logged = data.days[date];
  const entry = logged ?? emptyDay(date);
  const review = date === today ? reviewDue(data, today) : null;
  const set = (patch: Partial<DayEntry>) => save((d) => saveDay(d, { ...patch, date }));

  return (
    <div className="space-y-4">
      {review && <ReviewCard review={review} onDone={() => save((d) => ({ ...d, reviewedAt: today }))} />}

      <div className="card flex items-end gap-3 p-4">
        <Field label="Date" className="flex-1">
          <Input
            type="date"
            value={date}
            max={today}
            onChange={(e) => {
              const to = e.target.value;
              if (/^\d{4}-\d{2}-\d{2}$/.test(to) && to <= today) navigate(to === today ? "/tracker" : `/tracker/day/${to}`);
            }}
          />
        </Field>
        <p className="pb-3 text-sm text-muted">{logged ? "Logged" : "Not logged yet"}</p>
      </div>

      <div className="card divide-y px-4 py-1.5">
        {COUNTS.map(({ key, label }) => (
          <CountRow
            key={key}
            label={label}
            value={entry[key]}
            max={LIMITS.count}
            onStep={(by) => save((d) => bump(d, date, key, by))}
            onSet={(n) => set({ [key]: n })}
          />
        ))}
      </div>

      <div className="card space-y-4 p-4">
        {MINUTES.map(({ key, label }) => (
          <div key={key} className="flex items-center gap-2">
            <span className="flex-1 text-sm font-semibold">{label}</span>
            <NumberField label={`${label}, minutes`} value={entry[key]} max={LIMITS.minutes} onChange={(n) => set({ [key]: n })} className="w-20" />
            <span className="w-8 text-sm text-muted">min</span>
          </div>
        ))}
        <Field label="Slept at">
          <Input type="time" value={entry.sleptAt} onChange={(e) => set({ sleptAt: e.target.value })} />
        </Field>
        <Field label="Trigger">
          <Input
            type="text"
            autoComplete="off"
            maxLength={LIMITS.trigger}
            placeholder="e.g. bored after class"
            value={entry.trigger}
            onChange={(e) => set({ trigger: e.target.value })}
          />
        </Field>
        <Field label="Note">
          <Input type="text" autoComplete="off" maxLength={LIMITS.note} value={entry.note} onChange={(e) => set({ note: e.target.value })} />
        </Field>
      </div>

      {logged && date !== today && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full text-bad-deep"
          onClick={async () => {
            const ok = await dialog.confirm({ title: `Delete ${formatDate(date, { weekday: "short" })}?`, body: "This day's entry is removed.", confirmLabel: "Delete", destructive: true });
            if (!ok) return;
            save((d) => removeDay(d, date));
            navigate("/tracker/history");
          }}
        >
          Delete this day
        </Button>
      )}
    </div>
  );
}
