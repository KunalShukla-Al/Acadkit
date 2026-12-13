import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { DayList } from "@/components/tracker/day-list";
import { Heatmap } from "@/components/tracker/heatmap";
import { PrivacyCard } from "@/components/tracker/lock";
import { compare, COUNTS, hours, METRICS, MIN_DAYS, PATTERN_DAYS, spanLabel, triggers, type CountKey, type Metric, type TrackerData } from "@/lib/tracker";
import { useTracker } from "@/lib/trackerStore";
import { cn } from "@/lib/utils";
import { addDays, todayISO } from "@acadkit/core/dates";
import type { TrackerOutlet } from "@/pages/tracker/Tracker";

/** Triggers listed, at most. */
const TOP_TRIGGERS = 5;

const isCount = (m: Metric): m is CountKey => COUNTS.some((c) => c.key === m);

/** When the +1 taps came, in three-hour spans. */
function TimeOfDay({ data, metric, label, from, to }: { data: TrackerData; metric: CountKey; label: string; from: string; to: string }) {
  const { spans, timed, total } = hours(data, metric, from, to);
  const top = Math.max(1, ...spans);
  const busiest = spans.indexOf(Math.max(...spans));
  return (
    <section aria-labelledby="hours-title" className="card p-4">
      <h2 id="hours-title" className="text-sm font-bold">
        When it happens
      </h2>
      {timed === 0 ? (
        <p className="mt-1 text-sm text-muted">Each +1 tapped on the day itself keeps its time. Nothing timed yet.</p>
      ) : (
        <>
          <p className="tabular mt-1 text-sm">
            {label}, most often {spanLabel(busiest)}: {spans[busiest]} of {timed}.
          </p>
          <ul className="tabular mt-3 space-y-1 text-xs text-muted">
            {spans.map((n, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="w-24 shrink-0">{spanLabel(i)}</span>
                <span className="h-2.5 flex-1">
                  <span className="block h-full rounded-r-[4px] bg-muted/70" style={{ width: `${(n / top) * 100}%` }} />
                </span>
                <span className="w-6 text-right">{n}</span>
              </li>
            ))}
          </ul>
          {timed < total && <p className="mt-2 text-xs text-muted">{total - timed} more {total - timed === 1 ? "was" : "were"} typed in or logged later, so {total - timed === 1 ? "it has" : "they have"} no time.</p>}
        </>
      )}
    </section>
  );
}

/** The metric's daily average on days that differ one way, against the rest. */
function GoesWith({ data, metric, label, unit, from, to }: { data: TrackerData; metric: Metric; label: string; unit: string; from: string; to: string }) {
  const rows = compare(data, metric, from, to);
  const a = (n: number) => `${n.toLocaleString("en-IN")}${unit} a day`;
  return (
    <section aria-labelledby="goes-title" className="card p-4">
      <h2 id="goes-title" className="text-sm font-bold">
        {label}, by kind of day
      </h2>
      {rows.length === 0 ? (
        <p className="mt-1 text-sm text-muted">This shows once there are {MIN_DAYS} logged days on each side of a comparison.</p>
      ) : (
        <ul className="tabular mt-2 divide-y text-sm">
          {rows.map(({ yes, no }) => (
            <li key={yes.label} className="py-2">
              <span className="block">
                {yes.label}: {a(yes.average)} <span className="text-muted">({yes.days} days)</span>
              </span>
              <span className="block">
                {no.label}: {a(no.average)} <span className="text-muted">({no.days} days)</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted">These show what goes together, not what causes what.</p>
    </section>
  );
}

/**
 * The longer view: a year of days; over the last 12 weeks when the taps
 * came, what kind of days go with more, and the triggers written most; then
 * every day logged, the CSV, and the lock.
 */
export default function TrackerPatterns() {
  const { data, lock } = useTracker();
  const { keepOpen } = useOutletContext<TrackerOutlet>();
  const [metric, setMetric] = useState<Metric>("habit");
  const today = todayISO();
  const from = addDays(today, 1 - PATTERN_DAYS);
  const { label, unit = "" } = METRICS.find((m) => m.key === metric)!;
  const top = triggers(data, from, today).slice(0, TOP_TRIGGERS);

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5 px-1">
        {METRICS.map((m) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={m.key === metric}
            onClick={() => setMetric(m.key)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              m.key === metric ? "bg-ink text-bg" : "bg-surface-2 text-muted hover:text-ink"
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      <Heatmap data={data} metric={metric} label={label} today={today} />
      <p className="px-1 text-xs text-muted">Below: the last 12 weeks.</p>
      {isCount(metric) && <TimeOfDay data={data} metric={metric} label={label} from={from} to={today} />}
      <GoesWith data={data} metric={metric} label={label} unit={unit} from={from} to={today} />

      <section aria-labelledby="triggers-title" className="card p-4">
        <h2 id="triggers-title" className="text-sm font-bold">
          Triggers written most
        </h2>
        {top.length === 0 ? (
          <p className="mt-1 text-sm text-muted">None written yet.</p>
        ) : (
          <ul className="tabular mt-2 space-y-1 text-sm">
            {top.map((t) => (
              <li key={t.text} className="flex gap-3">
                <span className="min-w-0 flex-1 truncate">{t.text}</span>
                <span className="text-muted">
                  {t.days} day{t.days === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <DayList data={data} today={today} />
      <PrivacyCard lock={lock} onLockSet={keepOpen} />
    </div>
  );
}
