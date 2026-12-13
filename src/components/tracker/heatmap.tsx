import { Link } from "react-router-dom";
import { formatDate } from "@acadkit/core/dates";
import { heatmap, type Metric, type TrackerData } from "@/lib/tracker";
import { cn } from "@/lib/utils";

/** Weeks a phone shows; wider screens show the whole year. */
const PHONE_WEEKS = 26;

/** One grey, lighter to darker; a logged zero is the faintest fill. */
const LEVELS = ["bg-muted/15", "bg-muted/35", "bg-muted/55", "bg-muted/75", "bg-muted"];

const unitOf = (metric: Metric) => (metric === "studyMin" || metric === "exerciseMin" ? " min" : "");

/**
 * A square a day, Monday on top, this week on the right; darker is more.
 * A day not logged is an outline, so a gap never reads as a zero. A square
 * opens its day. A screen reader hears the summary instead, and History
 * lists the same days.
 */
export function Heatmap({ data, metric, label, today }: { data: TrackerData; metric: Metric; label: string; today: string }) {
  const { weeks, max } = heatmap(data, metric, today);
  const unit = unitOf(metric);
  const cells = weeks.flat().filter((c) => c && !c.before);
  const logged = cells.filter((c) => c?.value !== null).length;
  const firstShown = (n: number) => weeks[weeks.length - n][0]!.date;

  return (
    <figure className="card p-4">
      <figcaption className="text-sm font-bold">{label}, each day</figcaption>
      <p className="sr-only">
        {label} each day. {logged} days logged in the last year{logged ? `, the most in a day ${max}${unit}` : ""}.
      </p>
      <div aria-hidden className="mt-4 flex gap-[2px]">
        {weeks.map((week, w) => (
          <div key={week[0]!.date} className={cn("flex min-w-0 flex-1 flex-col gap-[2px]", w < weeks.length - PHONE_WEEKS && "hidden sm:flex")}>
            {week.map((cell, i) =>
              !cell ? (
                <span key={i} className="aspect-square" />
              ) : cell.before ? (
                <span key={cell.date} className="aspect-square rounded-[2px] bg-muted/5" />
              ) : (
                <Link
                  key={cell.date}
                  to={cell.date === today ? "/tracker" : `/tracker/day/${cell.date}`}
                  tabIndex={-1}
                  title={`${formatDate(cell.date, { weekday: "short" })}: ${cell.value === null ? "not logged" : `${cell.value}${unit}`}`}
                  className={cn("aspect-square rounded-[2px]", cell.value === null ? "border border-muted/40" : LEVELS[cell.level])}
                />
              )
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-3 text-[11px] text-muted">
        <span className="sm:hidden">{formatDate(firstShown(PHONE_WEEKS))}</span>
        <span className="hidden sm:inline">{formatDate(firstShown(weeks.length))}</span>
        <span className="ml-auto flex items-center gap-1" aria-hidden>
          <span className="h-2.5 w-2.5 rounded-[2px] border border-muted/40" /> not logged
          <span className="ml-2">0</span>
          {LEVELS.map((c) => (
            <span key={c} className={cn("h-2.5 w-2.5 rounded-[2px]", c)} />
          ))}
          <span className="tabular">{max || ""}{max ? unit : ""}</span>
        </span>
      </div>
    </figure>
  );
}
