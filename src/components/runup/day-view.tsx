import { useMemo } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronLeft, ChevronRight, Sunrise, Trophy } from "lucide-react";
import { TaskRow } from "@/components/runup/task-row";
import { caption, SubjectTag, TargetText } from "@/components/runup/shared";
import { useRunupTarget, useSubjectByCode } from "@/components/runup/lookup";
import { useSettings } from "@/hooks/useData";
import { getDayInfo, semesterWindow } from "@acadkit/core/calendar";
import { formatDateLong } from "@acadkit/core/dates";
import {
  dayProgress,
  eventsOn,
  formatMinutes,
  itemsFor,
  phase,
  relativeDay,
  totalMinutes,
  type RunupData,
} from "@/lib/runup";
import { cn } from "@/lib/utils";

/** What the calendar says about a day: its Day Order, or why there is none. */
function useDayInfo(date: string) {
  const { data: settings } = useSettings();
  const declared = settings?.declared_holidays;
  const semStart = settings?.sem_start ?? null;
  const semEnd = settings?.sem_end ?? null;
  return useMemo(
    () => getDayInfo(date, declared ?? [], semesterWindow({ sem_start: semStart, sem_end: semEnd })),
    [date, declared, semStart, semEnd]
  );
}

export function DayView({
  plan,
  done,
  today,
  date,
  onToggle,
  prev,
  next,
}: {
  plan: RunupData;
  done: ReadonlySet<string>;
  today: string;
  date: string;
  onToggle: (taskId: string, done: boolean) => void;
  prev: string | null;
  next: string | null;
}) {
  const subjectByCode = useSubjectByCode();
  const targetFor = useRunupTarget();
  const info = useDayInfo(date);
  const day = plan.days.find((d) => d.date === date);
  const { planned, carried } = itemsFor(plan, date, done, today);
  const progress = dayProgress(plan, date, done);
  const events = eventsOn(plan, date);
  const minutes = formatMinutes(totalMinutes([...planned, ...carried].filter((i) => !i.done)));
  const where = phase(plan, today);

  const dayLine =
    info.kind === "working"
      ? `Day Order ${info.dayOrder}`
      : info.kind === "weekend"
        ? "Weekend"
        : info.kind === "official-holiday" || info.kind === "declared-holiday"
          ? (info.holidayName ?? "Holiday")
          : "No classes";

  return (
    <div className="space-y-4">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className={caption}>
            {relativeDay(today, date)} · {dayLine}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight lg:text-3xl">
            {formatDateLong(date)}
          </h1>
          {day?.focus && <p className="mt-1 text-sm font-semibold text-accent-deep">{day.focus}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <DayButton to={prev} label="Previous day" keys="ArrowLeft">
            <ChevronLeft className="h-5 w-5" />
          </DayButton>
          {date !== today && where === "during" && (
            <Link to="/desk" className="rounded-xl bg-surface-2 px-3 py-2 text-xs font-bold hover:bg-surface-2/70">
              Today
            </Link>
          )}
          <DayButton to={next} label="Next day" keys="ArrowRight">
            <ChevronRight className="h-5 w-5" />
          </DayButton>
        </div>
      </header>

      {where === "before" && date === plan.start && (
        <Banner icon={Sunrise}>The run-up starts {relativeDay(today, plan.start)}. Here's its first day.</Banner>
      )}
      {where === "after" && date === plan.end && (
        <Banner icon={Trophy}>The run-up is over. This was its last day - well done getting through it.</Banner>
      )}

      {events.map((e) => (
        <Link
          key={e.id}
          to={`/desk/event/${encodeURIComponent(e.id)}`}
          className="card flex items-center gap-3 border-accent/40 bg-accent/10 px-4 py-3"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-accent" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold">
              {date === today ? "Today" : relativeDay(today, date)}: {e.title}
            </span>
            <span className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-muted">
              <SubjectTag subject={subjectByCode(e.subject_code)} />
              {e.weight && <span>{e.weight}</span>}
            </span>
          </span>
          <TargetText target={targetFor(e)} className="shrink-0 text-sm" />
        </Link>
      ))}

      {/* A board checklist: the count and a thin lime bar on top, a lime tick and a strikethrough per task done. */}
      <section className="card overflow-hidden p-0" aria-labelledby="runup-tasks">
        <div className="border-b px-4 pb-3 pt-4">
          <div className="flex items-end justify-between gap-3">
            <h2 id="runup-tasks" className={caption}>
              Targets for the day
            </h2>
            {progress.total > 0 ? (
              <p className="flex shrink-0 items-baseline gap-1.5">
                <span className={caption}>done</span>{" "}
                <span className="text-lg font-extrabold leading-none tabular">
                  {progress.done}/{progress.total}
                </span>
              </p>
            ) : (
              <span className="text-xs font-semibold text-muted">nothing planned</span>
            )}
          </div>
          {progress.total > 0 && (
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div className="h-full bg-brand transition-[width]" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
          )}
          {minutes && <p className="mt-1.5 text-right text-[11px] font-semibold text-muted tabular">{minutes} left</p>}
        </div>
        {planned.length > 0 ? (
          <ul className="divide-y">
            {planned.map((item) => (
              <TaskRow key={item.task.id} item={item} plan={plan} ticked={done} onToggle={onToggle} />
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-sm text-muted">
            {carried.length ? "Nothing new for today - clear what's carried below." : "Nothing planned for this day."}
          </p>
        )}
        {carried.length > 0 && (
          <>
            <p className={cn(caption, "border-t bg-surface-2/40 px-4 py-2")}>
              Carried from earlier · {carried.length}
            </p>
            <ul className="divide-y">
              {carried.map((item) => (
                <TaskRow key={item.task.id} item={item} plan={plan} ticked={done} onToggle={onToggle} showFrom />
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function DayButton({ to, label, keys, children }: { to: string | null; label: string; keys: string; children: React.ReactNode }) {
  if (!to)
    return (
      <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-xl text-muted/40">
        {children}
      </span>
    );
  return (
    <Link to={`/desk/${to}`} replace aria-label={label} aria-keyshortcuts={keys} className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-2 hover:bg-surface-2/70">
      {children}
    </Link>
  );
}

function Banner({ icon: Icon, children }: { icon: typeof Sunrise; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-2xl bg-accent/10 px-4 py-3 text-sm font-semibold">
      <Icon className="h-4 w-4 shrink-0 text-accent" aria-hidden />
      {children}
    </p>
  );
}
