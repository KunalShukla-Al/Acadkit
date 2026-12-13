import { useRef, type ChangeEvent } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { PrivacyCard } from "@/components/tracker/lock";
import { Button } from "@/components/ui/button";
import { useDialog } from "@/hooks/useDialog";
import { saveFile } from "@/lib/saveFile";
import { fromCsv, importCsv, toCsv, type DayEntry } from "@/lib/tracker";
import { trackerStore, useTracker } from "@/lib/trackerStore";
import { formatDate, todayISO } from "@acadkit/core/dates";
import type { TrackerOutlet } from "@/pages/tracker/Tracker";

/** "Habit 3 · Urges 2 · Cigarettes 4 · Soft drinks 0 · Study 90 min · Walk 30 min · slept 23:40" */
function numbers(e: DayEntry): string {
  const parts = [`Habit ${e.habit}`, `Urges ${e.urges}`, `Cigarettes ${e.cigarettes}`, `Soft drinks ${e.softDrinks}`, `Study ${e.studyMin} min`, `Walk ${e.exerciseMin} min`];
  if (e.sleptAt) parts.push(`slept ${e.sleptAt}`);
  return parts.join(" · ");
}

/**
 * Every day logged, newest first; a day opens to edit. The CSV goes out
 * and comes back in here, and the lock sits below.
 */
export default function TrackerHistory() {
  const { data, lock } = useTracker();
  const { keepOpen } = useOutletContext<TrackerOutlet>();
  const dialog = useDialog();
  const fileInput = useRef<HTMLInputElement>(null);
  const today = todayISO();
  const list = Object.values(data.days).sort((a, b) => b.date.localeCompare(a.date));

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const parsed = fromCsv(await file.text());
    if (!parsed) return void toast.error("That isn't a tracker export");
    const clash = parsed.days.filter((d) => data.days[d.date]).length;
    const ok = await dialog.confirm({
      title: `Import ${parsed.days.length} day${parsed.days.length === 1 ? "" : "s"}?`,
      body:
        clash === 0
          ? "Nothing logged here is replaced."
          : `${clash === 1 ? "One of them is" : `${clash} of them are`} already logged here, and the file's ${clash === 1 ? "entry replaces it" : "entries replace them"}.`,
      confirmLabel: "Import",
    });
    if (!ok) return;
    trackerStore()
      .update((d) => importCsv(d, parsed))
      .then(() => toast.success("Imported"))
      .catch(() => toast.error("Couldn't save on this device"));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 px-1">
        <p className="flex-1 text-sm text-muted">
          {list.length} day{list.length === 1 ? "" : "s"} logged
        </p>
        <input ref={fileInput} type="file" accept="text/csv,.csv" className="hidden" aria-label="CSV to import" onChange={onFile} />
        <Button type="button" variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
          <Upload className="h-4 w-4" aria-hidden /> Import
        </Button>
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
