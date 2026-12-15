/**
 * The portal's Academic Calendar against AcadKit's (scripts/portal-check.mjs). From the
 * college's days it finds my semester's first and last class days, which of my declared
 * days it now carries, and what in my day orders and holidays would change if AcadKit
 * followed it.
 */
import { getDayInfo, isClassDay, type DayInfo, type SemesterWindow } from "./calendar.ts";
import { addDays, formatDate, isWeekend } from "./dates.ts";
import type { CollegeCalendar, DeclaredHoliday } from "./types.ts";

/** One row of the portal's calendar. */
export interface PortalDay {
  /** "YYYY-MM-DD". */
  date: string;
  /** STATUS reads "Working day". */
  working: boolean;
  dayOrder: number | null;
  /** REMARKS, null where the portal prints "-". */
  remark: string | null;
}

/** A day AcadKit would see differently, as words: "Day 4", "Pongal", "no classes". */
export interface CalendarChange {
  date: string;
  was: string;
  now: string;
}

export interface CalendarPlan {
  calendar: CollegeCalendar;
  start: string;
  /** The last day AcadKit would use: my year's last working day, or AcadKit's own end when no remark names it. */
  end: string;
  /** A "Last Working Day" remark names my year's. */
  endNamed: boolean;
  /** My declared days the college calendar now carries, dropped once AcadKit follows it. */
  absorbed: DeclaredHoliday[];
  /** Days from today on that AcadKit would see differently. */
  changes: CalendarChange[];
  /** Days before today that differ: attendance already marked on them may move. */
  earlier: number;
  /** AcadKit has no college calendar for this semester yet. */
  first: boolean;
}

/** What's wrong with a calendar read; any problem holds it back whole. */
export function problemsWithCalendar(days: PortalDay[]): string[] {
  const problems: string[] = [];
  if (!days.length) return ["the calendar was empty"];
  const seen = new Set<string>();
  days.forEach((d, i) => {
    if (seen.has(d.date)) problems.push(`${d.date} appears twice`);
    seen.add(d.date);
    if (i > 0 && d.date !== addDays(days[i - 1].date, 1)) problems.push(`it skips from ${days[i - 1].date} to ${d.date}`);
    if (d.dayOrder != null && !(Number.isInteger(d.dayOrder) && d.dayOrder >= 1 && d.dayOrder <= 5)) {
      problems.push(`${d.date} reads Day ${d.dayOrder}`);
    }
    if (d.dayOrder != null && !d.working) problems.push(`${d.date} is a holiday with Day ${d.dayOrder}`);
  });
  if (!days.some((d) => d.working && d.dayOrder != null)) problems.push("it has no class days");
  return problems.slice(0, 5);
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];

/**
 * Whether a "Last Working Day" remark covers my year of B.Tech: "B.Tech - I,II,III,IV (Year)",
 * "UG First Year", "UG (Except First Year)" or plain "UG". Other programmes don't.
 */
export function remarkCovers(remark: string, year: number): boolean {
  const r = remark.replace(/\s+/g, " ");
  const btech = r.match(/B\.? ?Tech\b[^/]*?-\s*([IVX]+(?:\s*,\s*[IVX]+)*)\s*\(Year\)/i);
  if (btech) return btech[1].split(",").map((x) => x.trim().toUpperCase()).includes(ROMAN[year] ?? "");
  if (/\bUG\b/.test(r)) {
    if (/except\s+(the\s+)?first\s+year/i.test(r)) return year >= 2;
    if (/first\s+year/i.test(r)) return year === 1;
    return true;
  }
  return false;
}

/** My year's last working day, from the remark that names it. */
export function lastWorkingDay(days: PortalDay[], year: number): string | null {
  const hits = days.filter((d) => d.remark && /last\s+working\s+day/i.test(d.remark) && remarkCovers(d.remark, year));
  return hits.length ? hits[hits.length - 1].date : null;
}

/** "Pongal - Holiday" → "Pongal"; a bare holiday is "Holiday". */
function holidayName(remark: string | null): string {
  const name = (remark ?? "").replace(/\s*-\s*holiday\s*$/i, "").trim();
  return name && name !== "-" ? name : "Holiday";
}

/** The college's days as AcadKit keeps them: each class day's order, each weekday holiday's name. */
export function collegeCalendar(days: PortalDay[], template: string, readAt: string): CollegeCalendar {
  const calendar: CollegeCalendar = { template, days: {}, holidays: {}, read_at: readAt };
  for (const d of days) {
    if (d.working && d.dayOrder != null) calendar.days[d.date] = d.dayOrder;
    else if (!d.working && !isWeekend(d.date)) calendar.holidays[d.date] = holidayName(d.remark);
  }
  return calendar;
}

/** My declared days the calendar carries: a holiday it lists, a class day it gives an order. */
export function absorbed(declared: DeclaredHoliday[], calendar: CollegeCalendar): DeclaredHoliday[] {
  return declared.filter((h) => (isClassDay(h) ? calendar.days[h.date] != null : calendar.holidays[h.date] != null));
}

/** What a day is, for comparing: a holiday is a holiday whatever its name. */
function dayKind(info: DayInfo): string {
  if (info.kind === "working") return `day ${info.dayOrder}`;
  if (info.kind === "official-holiday" || info.kind === "declared-holiday") return "holiday";
  if (info.kind === "pre-semester" || info.kind === "post-semester") return "outside";
  return info.kind;
}

function dayWords(info: DayInfo): string {
  switch (info.kind) {
    case "working":
      return `Day ${info.dayOrder}`;
    case "official-holiday":
    case "declared-holiday":
      return info.holidayName ?? "a holiday";
    case "weekend":
      return "the weekend";
    case "no-class":
      return "no classes";
    default:
      return "outside the semester";
  }
}

/**
 * What following the college's calendar would do to AcadKit's: the semester's first and
 * last days, the declared days it absorbs, and every day that would read differently.
 */
export function planCalendar(args: {
  days: PortalDay[];
  template: string;
  readAt: string;
  /** My year of study: semester 4 is year 2. */
  year: number;
  today: string;
  window: SemesterWindow;
  declared: DeclaredHoliday[];
}): CalendarPlan {
  const { days, template, readAt, year, today, window, declared } = args;
  const calendar = collegeCalendar(days, template, readAt);
  const classDays = Object.keys(calendar.days).sort();
  const start = classDays[0];
  const named = lastWorkingDay(days, year);
  const gone = absorbed(declared, calendar);
  const kept = declared.filter((h) => !gone.includes(h));
  // Without a named last day, AcadKit's own end stands, unless it's an older semester's.
  const end = named ?? (window.end >= start ? window.end : classDays[classDays.length - 1]);
  const after: SemesterWindow = { start, end, calendar };

  const changes: CalendarChange[] = [];
  let earlier = 0;
  const from = window.start < after.start ? window.start : after.start;
  const to = window.end > after.end ? window.end : after.end;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const was = getDayInfo(d, declared, window);
    const now = getDayInfo(d, kept, after);
    if (dayKind(was) === dayKind(now)) continue;
    if (d < today) earlier++;
    else changes.push({ date: d, was: dayWords(was), now: dayWords(now) });
  }
  const before = window.calendar ? Object.keys(window.calendar.days).sort()[0] : null;
  return { calendar, start, end, endNamed: named !== null, absorbed: gone, changes, earlier, first: before !== start };
}

const day = (iso: string) => formatDate(iso, { weekday: "short" });

/** The push and the card's lines for a plan; null when nothing would change. */
export function describeCalendar(plan: CalendarPlan, applied: boolean): { title: string; body: string } | null {
  const follows = applied ? "AcadKit follows it now." : "AcadKit follows it once the check is on.";
  if (plan.first) {
    const holidays = Object.keys(plan.calendar.holidays).filter((d) => d >= plan.start && d <= plan.end).length;
    const span = plan.endNamed ? `${formatDate(plan.start)} to ${formatDate(plan.end)}` : `from ${formatDate(plan.start)}`;
    const differs = plan.changes.length ? ` It differs from AcadKit's on ${plan.changes.length} ${plan.changes.length === 1 ? "day" : "days"} ahead.` : "";
    const end = plan.endNamed ? "" : ` It doesn't name your year's last working day, so the semester still ends ${formatDate(plan.end)}.`;
    return {
      title: "The college calendar for this semester is out",
      body: `Classes ${span}, ${holidays} ${holidays === 1 ? "holiday" : "holidays"}.${differs}${end} ${follows}`,
    };
  }
  if (!plan.changes.length) return null;
  const shown = plan.changes.slice(0, 3).map((c) => `${day(c.date)}: ${c.was} → ${c.now}`);
  const more = plan.changes.length > 3 ? `, and ${plan.changes.length - 3} more` : "";
  return {
    title: plan.changes.length === 1 ? `The college calendar changed ${day(plan.changes[0].date)}` : `The college calendar changed ${plan.changes.length} days`,
    body: `${shown.join("; ")}${more}. ${follows}`,
  };
}
