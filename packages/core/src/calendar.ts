import { OFFICIAL_HOLIDAYS, SEMESTER_START, SEMESTER_END } from "./semester.ts";
import type { CollegeCalendar, DeclaredHoliday, Settings } from "./types.ts";
import { addDays, isWeekend, diffDays, todayISO } from "./dates.ts";

export type DayKind =
  | "working" // has a day order
  | "weekend"
  | "official-holiday"
  | "declared-holiday"
  | "pre-semester"
  | "post-semester"
  | "no-class"; // inside semester, weekday, but not in the map

export interface DayInfo {
  date: string;
  kind: DayKind;
  dayOrder: number | null;
  holidayName?: string;
}

export interface SemesterWindow {
  start: string;
  end: string;
  /** The college's calendar from the portal: its day orders and holidays replace the rotation's. */
  calendar?: CollegeCalendar | null;
}

/**
 * The active semester window. Falls back to the built-in default
 * (`semester.ts`) until the user sets custom dates in
 * Settings → Semester dates, or the Mac reads the college's calendar.
 */
export function semesterWindow(
  settings?: (Pick<Settings, "sem_start" | "sem_end"> & Pick<Partial<Settings>, "calendar">) | null
): SemesterWindow {
  return {
    start: settings?.sem_start || SEMESTER_START,
    end: settings?.sem_end || SEMESTER_END,
    calendar: settings?.calendar ?? null,
  };
}

/** A weekday holiday's name: the college calendar's, else the built-in list's. */
export function holidayOn(date: string, window: SemesterWindow): string | undefined {
  return window.calendar ? window.calendar.holidays[date] : OFFICIAL_HOLIDAYS[date];
}

/**
 * The day orders before any declared holiday: the college calendar's when the
 * Mac has read one, else Day Order 1–5 rotating across every weekday that isn't
 * an official holiday. Declared holidays are layered on top afterwards so they
 * can shift the remaining orders forward.
 */
function generateDayOrderMap(window: SemesterWindow): Record<string, number> {
  if (window.calendar) {
    return Object.fromEntries(
      Object.entries(window.calendar.days)
        .filter(([d]) => d >= window.start && d <= window.end)
        .sort(([a], [b]) => a.localeCompare(b))
    );
  }
  const map: Record<string, number> = {};
  let order = 1;
  for (let d = window.start; d <= window.end; d = addDays(d, 1)) {
    if (isWeekend(d) || OFFICIAL_HOLIDAYS[d]) continue;
    map[d] = order;
    order = order === 5 ? 1 : order + 1;
  }
  return map;
}

/** A declared class day: a date off the rotation that follows `day_order`. */
export const isClassDay = (h: DeclaredHoliday): h is DeclaredHoliday & { day_order: number } =>
  h.day_order != null;

/** A holiday that cancels its day order in place, rather than shifting the rotation forward. */
const cancelsOrder = (h: DeclaredHoliday): boolean => !isClassDay(h) && h.cancels === true;

/**
 * Build the effective date → day-order map, two kinds of declared holiday
 * layered on the canonical rotation:
 *
 * - A **shifting** holiday (the default) drops out of the rotation and pushes
 *   its day order, and every one after it, onto the next working days.
 * - A **cancelling** holiday (`cancels: true`) keeps its place in the rotation,
 *   so the rest of the week's orders don't move, and its own day order is lost.
 *
 * Class days are added on top with their own day order and leave the rotation
 * as it is.
 */
export function buildEffectiveMap(
  declared: DeclaredHoliday[],
  window: SemesterWindow = semesterWindow()
): Record<string, number> {
  const canonical = generateDayOrderMap(window);
  if (declared.length === 0) return canonical;
  const shifting = new Set(
    declared.filter((h) => !isClassDay(h) && !cancelsOrder(h)).map((h) => h.date)
  );
  const cancelling = new Set(declared.filter(cancelsOrder).map((h) => h.date));
  const dates = Object.keys(canonical);
  const orders = dates.map((d) => canonical[d]);
  // Only shifting holidays leave the sequence and push the rest forward;
  // cancelling holidays keep their slot (so the week stays put) and are blanked below.
  const kept = dates.filter((d) => !shifting.has(d));
  const map: Record<string, number> = {};
  kept.forEach((date, i) => {
    map[date] = orders[i];
  });
  for (const d of cancelling) delete map[d];
  for (const h of declared.filter(isClassDay)) {
    if (h.date >= window.start && h.date <= window.end) map[h.date] = h.day_order;
  }

  // Callers walk the keys as a timeline, so keep them in date order.
  return Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)));
}

export function getDayInfo(
  date: string,
  declared: DeclaredHoliday[] = [],
  window: SemesterWindow = semesterWindow()
): DayInfo {
  if (date < window.start) return { date, kind: "pre-semester", dayOrder: null };
  if (date > window.end) return { date, kind: "post-semester", dayOrder: null };
  const classDay = declared.filter(isClassDay).find((h) => h.date === date);
  if (classDay) return { date, kind: "working", dayOrder: classDay.day_order };
  // A weekend the college calendar works on keeps its day order.
  if (isWeekend(date) && !window.calendar?.days[date]) return { date, kind: "weekend", dayOrder: null };
  const official = holidayOn(date, window);
  if (official)
    return { date, kind: "official-holiday", dayOrder: null, holidayName: official };
  const declaredHit = declared.find((h) => h.date === date);
  if (declaredHit)
    return {
      date,
      kind: "declared-holiday",
      dayOrder: null,
      holidayName: declaredHit.name || "Declared holiday",
    };
  const effective = buildEffectiveMap(declared, window);
  const order = effective[date];
  if (order === undefined) return { date, kind: "no-class", dayOrder: null };
  return { date, kind: "working", dayOrder: order };
}

export function daysUntilSemesterStart(
  date: string = todayISO(),
  window: SemesterWindow = semesterWindow()
): number {
  return diffDays(date, window.start);
}

/** Next date (strictly after `date`) that has a day order. */
export function nextWorkingDate(
  date: string,
  declared: DeclaredHoliday[] = [],
  window: SemesterWindow = semesterWindow()
): DayInfo | null {
  const effective = buildEffectiveMap(declared, window);
  const next = Object.keys(effective)
    .sort()
    .find((d) => d > date);
  return next ? { date: next, kind: "working", dayOrder: effective[next] } : null;
}

export { SEMESTER_START, SEMESTER_END, OFFICIAL_HOLIDAYS };
