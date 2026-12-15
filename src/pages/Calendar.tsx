import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CalendarCheck2,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  NotebookPen,
  PartyPopper,
  Plus,
  School,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useDialog } from "@/hooks/useDialog";
import { Button } from "@/components/ui/button";
import { GrowCard } from "@/components/ui/grow-card";
import { Link } from "react-router-dom";
import { Badge, Dot } from "@/components/ui/misc";
import { MarkDaySheet } from "@/components/sheets/mark-day-sheet";
import { MarkRangeSheet } from "@/components/sheets/mark-range-sheet";
import { DeadlineSheet } from "@/components/sheets/deadline-sheet";
import { useDeadlines, useSettings, useSubjects, useTimetable, useUpdateSettings } from "@/hooks/useData";
import { useDeskIndex } from "@/hooks/useDesk";
import { useRunup } from "@/hooks/useRunup";
import { inWindow } from "@/lib/desk";
import { COPY } from "@/lib/copy";
import { deadlineLabel } from "@/lib/deadlines";
import { getDayInfo, isClassDay, semesterWindow } from "@acadkit/core/calendar";
import { formatTime, parseISODate, toISODate, todayISO } from "@acadkit/core/dates";
import { cn, haptic } from "@/lib/utils";
import type { Deadline } from "@acadkit/core/types";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function monthLabel(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

/** The portal check's calendar card, loaded only while the check runs. */
const PortalCalendarCard = lazy(() => import("@/components/portal-calendar-card"));

export default function Calendar() {
  const { promptText } = useDialog();
  const { data: settings } = useSettings();
  // Depend on the two fields, not the settings object: React Query
  // hands back a new object on every refetch, so listing `settings`
  // would satisfy the linter by defeating the memo.
  const semStart = settings?.sem_start ?? null;
  const semEnd = settings?.sem_end ?? null;
  const semWindow = useMemo(
    () => semesterWindow({ sem_start: semStart, sem_end: semEnd }),
    [semStart, semEnd]
  );

  const today = todayISO();
  const startOfSem = parseISODate(semWindow.start);
  const initial = parseISODate(today) < startOfSem ? startOfSem : parseISODate(today);

  const [year, setYear] = useState(initial.getFullYear());
  const [month, setMonth] = useState(initial.getMonth());
  const [dir, setDir] = useState(0);
  // The open day, the tile its card grew from, and whether it is shrinking back.
  const [selected, setSelected] = useState<string | null>(null);
  const [origin, setOrigin] = useState<HTMLElement | null>(null);
  const [closing, setClosing] = useState(false);
  const [markDate, setMarkDate] = useState<string | null>(null);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [deadlineOpen, setDeadlineOpen] = useState(false);

  const { data: deadlines } = useDeadlines();
  const { data: subjects } = useSubjects();
  const { data: timetable } = useTimetable();
  const updateSettings = useUpdateSettings();

  const declared = useMemo(() => settings?.declared_holidays ?? [], [settings]);

  // The Desk's test windows and semester dates beside classes and deadlines. The plan has tasks
  // nearly every day, so it marks no date; a day's sheet lists its tasks.
  const { windows } = useDeskIndex();
  const { plan } = useRunup();
  const planDays = useMemo(() => new Map((plan.data?.days ?? []).filter((d) => d.tasks.length).map((d) => [d.date, d])), [plan.data]);

  const cells = useMemo(() => {
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7; // Monday-first offset
    const result: Array<string | null> = Array(lead).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      result.push(toISODate(new Date(year, month, d)));
    }
    while (result.length % 7 !== 0) result.push(null);
    return result;
  }, [year, month]);

  const deadlinesByDate = useMemo(() => {
    const map = new Map<string, Deadline[]>();
    for (const d of deadlines ?? []) {
      const key = toISODate(new Date(d.due_date));
      const list = map.get(key) ?? [];
      list.push(d);
      map.set(key, list);
    }
    return map;
  }, [deadlines]);

  function openDay(date: string, tile: HTMLElement) {
    setOrigin(tile);
    setClosing(false);
    setSelected(date);
  }
  const closeDay = useCallback(() => setClosing(true), []);
  // Gone at once: after it shrinks, or when a sheet it opened closes. Focus goes back to its tile.
  const closedDay = useCallback(() => {
    setSelected(null);
    setClosing(false);
    origin?.focus({ preventScroll: true });
  }, [origin]);

  function shiftMonth(delta: number) {
    haptic();
    if (selected) closedDay();
    setDir(delta);
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
  }

  const selectedInfo = selected ? getDayInfo(selected, declared, semWindow) : null;
  const selectedWindows = selected ? windows.filter((w) => inWindow(w, selected)) : [];
  const selectedPlan = selected ? planDays.get(selected) ?? null : null;
  const selectedDeadlines = selected ? deadlinesByDate.get(selected) ?? [] : [];
  const selectedClasses =
    selectedInfo?.dayOrder != null
      ? (timetable ?? [])
          .filter((t) => t.day_order === selectedInfo.dayOrder)
          .sort((a, b) => a.start_time.localeCompare(b.start_time))
      : [];
  const declaredHit = selected ? declared.find((h) => h.date === selected) : undefined;
  const classDay = declaredHit && isClassDay(declaredHit) ? declaredHit : undefined;
  const inSemester = selected !== null && selected >= semWindow.start && selected <= semWindow.end;
  const canDeclare = selectedInfo?.kind === "working" && !classDay && inSemester;
  const dayDescription =
    selectedInfo?.kind === "working"
      ? `Day Order ${selectedInfo.dayOrder}${classDay ? ` · ${classDay.name}` : ""}`
      : selectedInfo?.kind === "declared-holiday"
        ? `${selectedInfo.holidayName} · day order ${declaredHit?.cancels ? "cancelled" : "shifted forward"}`
        : (selectedInfo?.holidayName ??
          (selectedInfo?.kind === "weekend"
            ? "Weekend"
            : selectedInfo?.kind === "pre-semester"
              ? "Before semester start"
              : selectedInfo?.kind === "post-semester"
                ? "After semester end"
                : "No day order"));

  // A weekend or official holiday the college turns into a class day.
  const canAddClassDay =
    inSemester && (selectedInfo?.kind === "weekend" || selectedInfo?.kind === "official-holiday");

  async function declareHoliday(cancels: boolean) {
    if (!selected) return;
    const name = await promptText({
      title: COPY.holidayPromptTitle(),
      body: cancels
        ? "Only this day order is skipped - the rest of the week keeps its orders."
        : "Remaining day orders shift forward from here.",
      defaultValue: "Declared holiday",
      placeholder: "Declared holiday",
    });
    if (name === null) return;
    const holiday = { date: selected, name: name || "Declared holiday", ...(cancels && { cancels: true }) };
    updateSettings.mutate({ declared_holidays: [...declared, holiday] });
    toast.success(COPY.holidayDeclared());
    closeDay();
  }

  function addClassDay(dayOrder: number) {
    if (!selected) return;
    const weekday = parseISODate(selected).toLocaleDateString("en-IN", { weekday: "long" });
    updateSettings.mutate({
      declared_holidays: [
        ...declared,
        { date: selected, name: `Working ${weekday}`, day_order: dayOrder },
      ],
    });
    toast.success(COPY.classDayAdded(dayOrder));
    closeDay();
  }

  function undeclare() {
    if (!selected) return;
    updateSettings.mutate({
      declared_holidays: declared.filter((h) => h.date !== selected),
    });
    toast.success(classDay ? COPY.classDayRemoved() : COPY.holidayRemoved());
    closeDay();
  }

  return (
    <div className="space-y-4">
      <div className="px-1">
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">
          {COPY.titleCalendar()}
        </h1>
      </div>

      {(settings?.portal_check ?? "off") !== "off" && (
        <Suspense fallback={null}>
          <PortalCalendarCard />
        </Suspense>
      )}

      <section className="card p-4 lg:p-6">
        <div className="mb-4 flex items-center justify-between">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <AnimatePresence mode="wait">
            <motion.p
              key={`${year}-${month}`}
              initial={false}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="text-lg font-extrabold"
            >
              {monthLabel(year, month)}
            </motion.p>
          </AnimatePresence>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => shiftMonth(1)}>
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>

        {/* The month and the open day's card share one cell: the card grows over the month from its tile. */}
        <div className="grid grid-cols-1">
          <div inert={selected !== null} className="[grid-area:1/1]">
            <div className="grid grid-cols-7 gap-1.5 text-center">
              {WEEKDAYS.map((d) => (
                <span key={d} className="pb-2 eyebrow text-muted">
                  {d}
                </span>
              ))}
            </div>

            <div className="overflow-hidden">
              <AnimatePresence mode="popLayout" custom={dir} initial={false}>
                <motion.div
                  key={`${year}-${month}`}
                  custom={dir}
                  drag="x"
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.15}
                  onDragEnd={(_, info) => {
                    if (info.offset.x < -60) shiftMonth(1);
                    else if (info.offset.x > 60) shiftMonth(-1);
                  }}
                  variants={{
                    enter: (d: number) => ({ x: d >= 0 ? 70 : -70, opacity: 0 }),
                    center: { x: 0, opacity: 1 },
                    exit: (d: number) => ({ x: d >= 0 ? -70 : 70, opacity: 0 }),
                  }}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ type: "spring", stiffness: 320, damping: 32 }}
                  className="grid touch-pan-y grid-cols-7 gap-1.5 text-center"
                >
                  {cells.map((date, i) => {
                    if (!date) return <span key={`pad-${i}`} />;
                    const info = getDayInfo(date, declared, semWindow);
                    const isToday = date === today;
                    const dayDeadlines = deadlinesByDate.get(date) ?? [];
                    const isHoliday = info.kind === "official-holiday" || info.kind === "declared-holiday";
                    const inWindowDay = windows.some((w) => inWindow(w, date));
                    return (
                      <button
                        key={date}
                        onClick={(e) => openDay(date, e.currentTarget)}
                        className={cn(
                          "relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm font-semibold transition-transform active:scale-95",
                          isToday
                            ? "bg-brand text-brand-ink"
                            : isHoliday
                              ? "bg-warn/15 text-warn-deep"
                              : info.kind === "working"
                                ? "bg-surface-2"
                                : "text-muted"
                        )}
                      >
                        <span className="tabular">{parseISODate(date).getDate()}</span>
                        {info.dayOrder !== null && (
                          <span
                            className={cn(
                              "text-[11px] font-extrabold leading-none",
                              isToday ? "text-brand-ink/80" : "text-accent-deep"
                            )}
                          >
                            D{info.dayOrder}
                          </span>
                        )}
                        {isHoliday && <PartyPopper className="h-3 w-3" aria-label="Holiday" />}
                        {inWindowDay && <span aria-hidden className="absolute inset-x-2 bottom-1 h-0.5 rounded-full bg-accent" />}
                        {dayDeadlines.length > 0 && (
                          <span className="absolute right-1.5 top-1.5 flex gap-0.5">
                            {dayDeadlines.slice(0, 3).map((d) => (
                              <span
                                key={d.id}
                                className={cn(
                                  "h-1.5 w-1.5 rounded-[2px]",
                                  // A past deadline is history even if it was never ticked off, so it
                                  // reads grey rather than as something due. A test is red, the rest ink.
                                  d.status === "done" || date < today ? "bg-muted/40" : d.type === "exam" ? "bg-bad" : "bg-ink"
                                )}
                              />
                            ))}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {selected && (
            <GrowCard
              openKey={selected}
              origin={origin}
              closing={closing}
              dismissable={markDate === null && !rangeOpen && !deadlineOpen}
              onClose={closeDay}
              onClosed={closedDay}
              labelledBy="calendar-day"
              className="rounded-[20px] bg-surface-2 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div id="calendar-day" className="flex min-w-0 items-center gap-3">
                  <span className={cn("text-4xl font-extrabold leading-none tabular", selected === today && "text-accent-deep")}>
                    {parseISODate(selected).getDate()}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">
                      {parseISODate(selected).toLocaleDateString("en-IN", { weekday: "long" })} ·{" "}
                      {parseISODate(selected).toLocaleDateString("en-IN", { month: "long" })}
                    </span>
                    <span className="block text-xs font-semibold text-muted">{dayDescription}</span>
                  </span>
                </div>
                <Button data-autofocus variant="ghost" size="icon" aria-label="Close" className="-mr-1 -mt-1 shrink-0" onClick={closeDay}>
                  <X className="h-5 w-5" />
                </Button>
              </div>

              {selectedClasses.length > 0 && (
                <div className="mt-4 space-y-1.5">
                  <p className="eyebrow text-muted">Classes</p>
                  {selectedClasses.map((slot) => {
                    const subject = subjects?.find((s) => s.id === slot.subject_id);
                    return (
                      <div key={slot.id} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2.5">
                        <Dot color={subject?.color_hex ?? "hsl(var(--accent))"} />
                        <span className="min-w-0 flex-1 truncate text-sm font-bold">{subject?.name ?? "Class"}</span>
                        <span className="shrink-0 text-[11px] font-semibold text-muted tabular">
                          {formatTime(slot.start_time)}
                          {slot.room ? ` · ${slot.room}` : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mt-4 space-y-4">
                {(selectedPlan || selectedWindows.length > 0) && (
                  <div className="space-y-2">
                    {selectedWindows.map((w) => (
                      <p key={`${w.semester}-${w.key}`} className="flex items-center gap-2 text-sm font-semibold">
                        <span className="h-0.5 w-3 shrink-0 rounded-full bg-accent" />
                        {w.label}
                        {w.semester ? <span className="text-xs font-medium text-muted">{w.semester}</span> : null}
                      </p>
                    ))}
                    {selectedPlan && selected && (
                      <Link to={`/desk/${selected}`} className="flex items-center gap-3 rounded-xl bg-surface p-3 hover:bg-surface/70">
                        <NotebookPen className="h-4 w-4 shrink-0 text-good" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold">
                            {selectedPlan.tasks.length} {selectedPlan.tasks.length === 1 ? "task" : "tasks"} on the plan
                          </span>
                          {selectedPlan.focus && <span className="block truncate text-xs text-muted">{selectedPlan.focus}</span>}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                      </Link>
                    )}
                  </div>
                )}
                {selectedDeadlines.length > 0 && (
                  <div className="space-y-2">
                    <p className="eyebrow text-muted">Due this day</p>
                    {selectedDeadlines.map((d) => {
                      const subject = subjects?.find((s) => s.id === d.subject_id);
                      return (
                        <div key={d.id} className="flex items-center gap-3 rounded-xl bg-surface p-3">
                          <Dot color={subject?.color_hex ?? "hsl(var(--accent))"} />
                          <div className="min-w-0 flex-1">
                            <p className={cn("line-clamp-2 text-sm font-bold", d.status === "done" && "text-muted line-through")}>
                              {deadlineLabel(d, subject)}
                            </p>
                            {subject && <p className="text-xs text-muted">{subject.code}</p>}
                          </div>
                          <Badge className={cn(d.type === "exam" ? "bg-bad/10 text-bad-deep" : "bg-accent/10 text-accent-deep")}>
                            {d.type}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid gap-2.5">
                  {selectedInfo?.dayOrder != null && (
                    <Button variant="secondary" className="w-full bg-surface hover:bg-surface/70" onClick={() => setMarkDate(selected)}>
                      <CalendarCheck2 className="h-4 w-4" /> Mark attendance for this day
                    </Button>
                  )}
                  <Button variant="secondary" className="w-full bg-surface hover:bg-surface/70" onClick={() => setRangeOpen(true)}>
                    <CalendarRange className="h-4 w-4" /> Mark a range starting here
                  </Button>
                  <Button variant="outline" className="w-full" onClick={() => setDeadlineOpen(true)}>
                    <Plus className="h-4 w-4" /> Add deadline on this date
                  </Button>
                  {canDeclare && (
                    // Folded: declaring a holiday is rare, and it shouldn't push the day's own actions down.
                    <details key={selected} className="group rounded-xl bg-surface">
                      <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
                        <PartyPopper className="h-4 w-4" />
                        <span className="flex-1">Declare a holiday</span>
                        <ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="space-y-2.5 px-3 pb-3">
                      <p className="text-xs text-muted">
                        No classes this day. Choose what happens to its Day Order {selectedInfo?.dayOrder}.
                      </p>
                      <div className="grid gap-2">
                        <Button variant="secondary" size="sm" className="w-full" onClick={() => declareHoliday(false)}>
                          Shift it forward
                        </Button>
                        <Button variant="secondary" size="sm" className="w-full" onClick={() => declareHoliday(true)}>
                          Cancel it
                        </Button>
                      </div>
                      </div>
                    </details>
                  )}
                  {canAddClassDay && (
                    <div className="space-y-2.5 rounded-xl bg-surface p-3">
                      <p className="flex items-center gap-2 text-sm font-bold">
                        <School className="h-4 w-4" /> Classes on this day? Pick its day order
                      </p>
                      <p className="text-xs text-muted">
                        Its classes count towards attendance. The weekday rotation stays as it is.
                      </p>
                      <div className="grid grid-cols-5 gap-2">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Button
                            key={n}
                            variant="secondary"
                            size="sm"
                            aria-label={`Day Order ${n}`}
                            onClick={() => addClassDay(n)}
                          >
                            {n}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                  {declaredHit && (
                    <Button variant="danger" className="w-full" onClick={undeclare}>
                      <Undo2 className="h-4 w-4" />{" "}
                      {classDay ? "Remove class day" : "Remove declared holiday"}
                    </Button>
                  )}
                </div>
              </div>
            </GrowCard>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t pt-3 text-[11px] font-medium text-muted">
          <span className="flex items-center gap-1.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-brand text-[11px] font-bold text-brand-ink">
              D
            </span>
            day order
          </span>
          <span className="flex items-center gap-1.5">
            <PartyPopper className="h-3.5 w-3.5 text-warn-deep" /> holiday
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-[2px] bg-bad" /> test
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-[2px] bg-ink" /> deadline
          </span>
          {windows.length > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-3 rounded-full bg-accent" /> test window or semester date
            </span>
          )}
        </div>
      </section>

      <MarkRangeSheet
        open={rangeOpen}
        defaultDate={selected}
        onClose={() => {
          setRangeOpen(false);
          closedDay();
        }}
      />
      <MarkDaySheet
        date={markDate}
        onClose={() => {
          setMarkDate(null);
          closedDay();
        }}
      />
      <DeadlineSheet
        open={deadlineOpen}
        onClose={() => {
          setDeadlineOpen(false);
          closedDay();
        }}
        deadline={null}
        defaultDate={selected ?? undefined}
      />
    </div>
  );
}
