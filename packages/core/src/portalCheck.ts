/**
 * The portal check: my own marks against the portal's totals, subject by subject.
 *
 * The portal gives each subject's hours conducted and hours absent, never which
 * classes. Teachers enter attendance late but in order, so the portal's first N
 * hours are my first N hours of that subject. Comparing only that stretch means a
 * teacher who is behind never looks like a mistake. An absence the portal has that
 * my marks in the stretch don't explain is one I should take to the teacher.
 */
import { formatDate, formatTime, timeToMinutes } from "./dates.ts";
import type { AttendanceRecord, AttendanceStatus, TimetableSlot } from "./types.ts";

/** One SRM period. A lab two periods long is two hours on the portal. */
export const PERIOD_MINUTES = 50;

/** More suspects than this and a message gives the count, not the list. */
const LIST_AT_MOST = 4;

/** A held class as the check sees it. Cancelled classes never appear: the portal leaves them out too. */
export interface HeldClass {
  date: string; // "YYYY-MM-DD"
  start_time: string; // "HH:MM"
  end_time: string;
  /** "unmarked": held, with no mark, and auto-marking is off. */
  status: Exclude<AttendanceStatus, "holiday"> | "unmarked";
}

/** One reading of a subject's totals off the portal. */
export interface PortalReading {
  at: string; // ISO timestamp
  conducted: number;
  absent: number;
}

export type CheckState = "match" | "mismatch" | "od_pending" | "portal_kinder";

export interface SubjectCheck {
  state: CheckState;
  /** Hours the portal has counted, and how many I have held. */
  portalHours: number;
  myHours: number;
  /** My hours the teacher hasn't entered yet. */
  pending: number;
  /** Hours the portal counted beyond mine: an extra class I never marked, so the line-up is off. */
  overCounted: number;
  portalAbsent: number;
  /** My absences and OD among the hours the portal has counted. */
  myAbsent: number;
  myOd: number;
  /** Portal absences my marks don't explain, OD aside. */
  extra: number;
  /** OD hours the portal still counts absent. */
  odPending: number;
  /** Hours I marked absent that the portal counts present. */
  kinder: number;
  /** The classes an extra absence is among: those the portal entered when it appeared. */
  suspects: HeldClass[];
  /** The readings it appeared between. `after` is null when the first reading already had it. */
  appeared: { after: string | null; by: string } | null;
  /** It appeared with no new hours entered: the teacher changed a class already counted. */
  edited: boolean;
}

/** How many portal hours a class is: one per period, at least one. */
export function hoursOf(start: string, end: string): number {
  const minutes = timeToMinutes(end) - timeToMinutes(start);
  return Math.max(1, Math.round(minutes / PERIOD_MINUTES));
}

const hhmm = (time: string) => time.slice(0, 5);
const keyOf = (c: Pick<HeldClass, "date" | "start_time">) => `${c.date}|${hhmm(c.start_time)}`;

/**
 * A subject's held classes from `from` until `now`, one entry per hour, in the
 * order they happened: each timetable slot on its day order, every class I
 * marked (extra classes included), and the mark it carries. A class counts once
 * it has ended.
 */
export function heldHours(input: {
  subjectId: string;
  timetable: Pick<TimetableSlot, "subject_id" | "day_order" | "start_time" | "end_time">[];
  /** Date → day order, as `buildEffectiveMap` gives it. */
  dayOrders: Record<string, number>;
  attendance: Pick<AttendanceRecord, "subject_id" | "date" | "start_time" | "end_time" | "status">[];
  from: string;
  /** IST date and "HH:MM". */
  now: { date: string; time: string };
  /** Whether a held class with no mark was attended, as the app's auto-marking has it. */
  assumePresent: boolean;
}): HeldClass[] {
  const { subjectId, now } = input;
  const held = (date: string, end: string) => date < now.date || (date === now.date && hhmm(end) <= now.time);
  const classes = new Map<string, HeldClass | null>();

  const slots = input.timetable.filter((s) => s.subject_id === subjectId);
  for (const [date, order] of Object.entries(input.dayOrders)) {
    if (date < input.from || date > now.date) continue;
    for (const s of slots) {
      if (s.day_order !== order || !held(date, s.end_time)) continue;
      const c = { date, start_time: hhmm(s.start_time), end_time: hhmm(s.end_time) };
      classes.set(keyOf(c), { ...c, status: input.assumePresent ? "present" : "unmarked" });
    }
  }
  for (const r of input.attendance) {
    if (r.subject_id !== subjectId || r.date < input.from || !held(r.date, r.end_time)) continue;
    const c = { date: r.date, start_time: hhmm(r.start_time), end_time: hhmm(r.end_time) };
    classes.set(keyOf(c), r.status === "holiday" ? null : { ...c, status: r.status });
  }

  return [...classes.values()]
    .filter((c): c is HeldClass => c !== null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time))
    .flatMap((c) => Array.from({ length: hoursOf(c.start_time, c.end_time) }, () => c));
}

/** My absences and OD among the first `conducted` hours, and the portal absences they leave unexplained. */
function tally(hours: HeldClass[], r: PortalReading) {
  const counted = hours.slice(0, r.conducted);
  const absent = counted.filter((h) => h.status === "absent").length;
  const od = counted.filter((h) => h.status === "od").length;
  return { absent, od, extra: Math.max(0, r.absent - absent - od) };
}

/**
 * One subject's check against its readings this semester. Null with no
 * reading. Readings come in any order.
 */
export function checkSubject(hours: HeldClass[], readings: PortalReading[]): SubjectCheck | null {
  if (!readings.length) return null;
  const sorted = [...readings].sort((a, b) => a.at.localeCompare(b.at));
  const tallies = sorted.map((r) => tally(hours, r));
  const last = sorted[sorted.length - 1];
  const now = tallies[tallies.length - 1];

  // Where the unexplained absences came in: each reading in the current run where
  // the count grew, and the hours the portal entered between it and the one before.
  const suspects = new Map<string, HeldClass>();
  let appeared: SubjectCheck["appeared"] = null;
  let edited = false;
  if (now.extra > 0) {
    let start = tallies.length - 1;
    while (start > 0 && tallies[start - 1].extra > 0) start--;
    for (let k = start; k < sorted.length; k++) {
      const before = k > 0 ? sorted[k - 1] : null;
      const grew = tallies[k].extra - (k > start ? tallies[k - 1].extra : 0);
      if (grew <= 0) continue;
      const entered = hours
        .slice(before?.conducted ?? 0, sorted[k].conducted)
        .filter((h) => h.status === "present" || h.status === "unmarked");
      if (!entered.length) edited = true;
      for (const h of entered) suspects.set(keyOf(h), h);
      appeared = { after: before?.at ?? null, by: sorted[k].at };
    }
  }

  const odPending = Math.min(now.od, Math.max(0, last.absent - now.absent));
  const kinder = Math.max(0, now.absent - last.absent);
  return {
    state: now.extra > 0 ? "mismatch" : odPending > 0 ? "od_pending" : kinder > 0 ? "portal_kinder" : "match",
    portalHours: last.conducted,
    myHours: hours.length,
    pending: Math.max(0, hours.length - last.conducted),
    overCounted: Math.max(0, last.conducted - hours.length),
    portalAbsent: last.absent,
    myAbsent: now.absent,
    myOd: now.od,
    extra: now.extra,
    odPending,
    kinder,
    suspects: [...suspects.values()],
    appeared,
    edited,
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const when = (c: HeldClass) =>
  `${formatDate(c.date, { weekday: "short", day: "numeric", month: "short" })}, ${formatTime(c.start_time)}`;

/**
 * What to tell me about a subject, or null when there's nothing to say. The
 * same words go to the push and the Attendance card.
 */
export function describeCheck(label: string, check: SubjectCheck): { title: string; body: string } | null {
  switch (check.state) {
    case "mismatch": {
      const { suspects } = check;
      const one = check.extra === 1;
      let where: string;
      if (check.edited && !suspects.length) where = "The teacher changed a class the portal had already counted.";
      else if (suspects.length === 1) {
        const c = suspects[0];
        const marked = c.status === "unmarked" ? "didn't mark" : "marked present";
        where = `${one ? "It's" : "They're in"} your class on ${when(c)}, which you ${marked}.`;
      } else if (suspects.length <= LIST_AT_MOST) {
        where = `${one ? "It's one of" : "They're among"} your classes on ${suspects.map(when).join("; ")}.`;
      } else where = `${one ? "It's" : "They're"} among ${plural(suspects.length, "class", "classes")} you marked present.`;
      return { title: `${label}: the portal has ${plural(check.extra, "absence")} you didn't mark`, body: where };
    }
    case "od_pending":
      return {
        title: `${label}: OD not approved yet`,
        body: `The portal still counts ${plural(check.odPending, "OD hour")} as absent.`,
      };
    case "portal_kinder":
      return {
        title: `${label}: the portal counts you present more than you do`,
        body: `${plural(check.kinder, "hour")} you marked absent ${check.kinder === 1 ? "shows" : "show"} present on the portal.`,
      };
    default:
      return null;
  }
}
