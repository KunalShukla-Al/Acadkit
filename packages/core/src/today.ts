/**
 * A day at a glance, for an assistant that can't open the app
 * (supabase/functions/connect).
 * It is built from the same rows and the same rules as the app's screens:
 * the Day Order calendar, the timetable, and attendance as the portal and
 * marked classes give it.
 *
 * Dates and times are IST wall-clock values the caller passes in: the edge
 * runtime's clock is UTC, and between midnight and 5:30 IST its "today" is
 * still yesterday.
 */
import { computeSubjectAttendance, snapshotsByCode } from "./attendance.ts";
import { getDayInfo, nextWorkingDate, semesterWindow, type DayKind } from "./calendar.ts";
import { diffDays, formatTime, istParts, stillAhead } from "./dates.ts";
import { subjectShort, testTitle } from "./subjectShort.ts";
import type { AttendanceRecord, Deadline, PortalSnapshot, Settings, Subject, TimetableSlot } from "./types.ts";

export interface TodayClass {
  /** "HH:MM", IST. */
  start: string;
  end: string;
  code: string;
  name: string;
  short: string;
  room: string | null;
  type: "theory" | "lab";
  /** Attendance so far, one decimal; null before any class has counted. */
  attendance: number | null;
  /** Classes of this subject you can still miss and stay at its bar. */
  canSkip: number;
  /** No class of it to spare: missing this one puts you below the bar, or deeper under it. */
  mustAttend: boolean;
}

export interface TodayTest {
  title: string;
  /** The title with its subject in front when it doesn't name it ("TBVP End-sem"). */
  name: string;
  code: string | null;
  type: Deadline["type"];
  /** The file it was read from, by name; null for one you added. */
  from: string | null;
  /** The deadline's own timestamp. */
  due: string;
  /** Whole days from today, 0 = today. */
  inDays: number;
}

export interface Today {
  date: string;
  kind: DayKind;
  dayOrder: number | null;
  holiday: string | null;
  classes: TodayClass[];
  /** First start and last end, "HH:MM"; null with no classes. */
  first: string | null;
  last: string | null;
  /** The next day with classes, when today has none. */
  next: { date: string; dayOrder: number } | null;
  /** Tests and deadlines still to do in the next seven days, soonest first; with `time`, one already past today has gone. */
  tests: TodayTest[];
  /** The day in a sentence or two. */
  say: string;
}

export interface TodayInput {
  /** IST date, "YYYY-MM-DD". */
  date: string;
  settings: Pick<Settings, "sem_start" | "sem_end" | "declared_holidays" | "calendar"> | null;
  subjects: Subject[];
  slots: TimetableSlot[];
  attendance: AttendanceRecord[];
  snapshots: PortalSnapshot[];
  deadlines: Deadline[];
  /** IST "HH:MM", when `date` is today: a test already sat is left out. */
  time?: string;
}

const norm = (code: string) => code.replace(/\s/g, "").toUpperCase();
const hhmm = (time: string) => time.slice(0, 5);

/** "Day Order 3: 4 classes from 8:00 AM, the first OS in TP301. Don't miss DSA." */
function sentence(t: Omit<Today, "say">): string {
  const parts: string[] = [];
  if (t.classes.length === 0) {
    const why = t.holiday ? `No classes today: ${t.holiday}.` : "No classes today.";
    parts.push(t.next ? `${why} Next is Day Order ${t.next.dayOrder} on ${weekday(t.next.date)}.` : why);
  } else {
    const first = t.classes[0];
    const n = t.classes.length;
    parts.push(
      `Day Order ${t.dayOrder}: ${n} class${n === 1 ? "" : "es"} from ${formatTime(first.start)}, the first ${first.short}${first.room ? ` in ${first.room}` : ""}.`
    );
    const must = [...new Set(t.classes.filter((c) => c.mustAttend).map((c) => c.short))];
    if (must.length) parts.push(`Don't miss ${list(must)}.`);
  }
  const soon = t.tests.find((x) => x.inDays <= 1);
  if (soon) parts.push(`${soon.name} is ${soon.inDays === 0 ? "today" : "tomorrow"}.`);
  return parts.join(" ");
}

function weekday(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "long" });
}

function list(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function today({ date, settings, subjects, slots, attendance, snapshots, deadlines, time }: TodayInput): Today {
  const window = semesterWindow(settings);
  const declared = settings?.declared_holidays ?? [];
  const info = getDayInfo(date, declared, window);
  const byId = new Map(subjects.map((s) => [s.id, s]));
  const portal = snapshotsByCode(snapshots);

  const standing = new Map(
    subjects.map((s) => {
      const records = attendance.filter((r) => r.subject_id === s.id);
      return [s.id, computeSubjectAttendance(s, records, portal.get(norm(s.code)))];
    })
  );

  const classes: TodayClass[] = info.dayOrder === null
    ? []
    : slots
        .filter((slot) => slot.day_order === info.dayOrder && byId.has(slot.subject_id))
        .sort((a, b) => a.start_time.localeCompare(b.start_time))
        .map((slot) => {
          const s = byId.get(slot.subject_id)!;
          const a = standing.get(s.id)!;
          return {
            start: hhmm(slot.start_time),
            end: hhmm(slot.end_time),
            code: s.code,
            name: s.name,
            short: subjectShort(s),
            room: slot.room,
            type: slot.slot_type ?? s.type,
            attendance: a.percentage === null ? null : Math.round(a.percentage * 10) / 10,
            canSkip: a.canBunk,
            mustAttend: a.total > 0 && a.canBunk === 0,
          };
        });

  const first = classes[0]?.start ?? null;
  const ends = classes.map((c) => c.end).sort();
  const last = ends.length ? ends[ends.length - 1] : null;
  const next = classes.length ? null : nextWorkingDate(date, declared, window);

  const tests = deadlines
    .filter((d) => d.status === "pending" && stillAhead(d.due_date, date, time))
    .map((d) => ({ d, day: istParts(d.due_date).date }))
    .filter(({ day }) => diffDays(date, day) <= 7)
    .sort((a, b) => a.d.due_date.localeCompare(b.d.due_date))
    .map(({ d, day }) => ({
      title: d.title,
      name: testTitle(d.title, d.subject_id ? byId.get(d.subject_id) : undefined),
      code: d.subject_id ? (byId.get(d.subject_id)?.code ?? null) : null,
      type: d.type,
      from: d.source ? d.source.slice(d.source.lastIndexOf("/") + 1) : null,
      due: d.due_date,
      inDays: diffDays(date, day),
    }));

  const t: Omit<Today, "say"> = {
    date,
    kind: info.kind,
    dayOrder: info.dayOrder,
    holiday: info.holidayName ?? null,
    classes,
    first,
    last,
    next: next?.dayOrder ? { date: next.date, dayOrder: next.dayOrder } : null,
    tests,
  };
  return { ...t, say: sentence(t) };
}
