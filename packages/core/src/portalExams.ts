/**
 * The portal's Exam Time Table against my deadlines (scripts/portal-check.mjs): each
 * end-sem it lists for a subject of mine, whether AcadKit has it on the same day, and its
 * hall and seat once the college assigns them.
 */
import { formatDate, formatTime, istParts } from "./dates.ts";
import { isExternalLabel } from "./plan.ts";

/** One exam on the portal. */
export interface PortalExam {
  code: string;
  /** "YYYY-MM-DD". */
  date: string;
  /** Forenoon or afternoon. */
  session: "FN" | "AN" | null;
  /** "HH:MM", 24-hour. */
  start: string | null;
  end: string | null;
  hall: string | null;
  seat: string | null;
}

/** A deadline of mine, as far as the check needs it. */
export interface MyDeadline {
  id: string;
  subject_id: string | null;
  title: string;
  type: string;
  due_date: string;
  source?: string | null;
}

/**
 * - new: AcadKit has no end-sem for the subject.
 * - match: it has one on the same day (from the portal: at the same time).
 * - moved: the one the portal gave me is on another day or time.
 * - differs: the one I typed is on another day. Mine stays.
 */
export type ExamState = "new" | "match" | "moved" | "differs";

export interface ExamCheck {
  code: string;
  portal: PortalExam;
  mine: { id: string; due_date: string; fromPortal: boolean; source: string | null } | null;
  state: ExamState;
  /** Its hall or seat is known and AcadKit doesn't carry it yet. */
  seats: boolean;
}

/** How a deadline the portal gave me begins its `source`; the deadline sheet shows the rest. */
export const EXAM_SOURCE = "Portal exam timetable";

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, "0");

/** An afternoon session's "02:00" is 14:00. */
function clock(h: string, m: string, session: "FN" | "AN" | null): string {
  let hour = Number(h);
  if (session === "AN" && hour < 12) hour += 12;
  return `${pad(hour)}:${m}`;
}

/** "25-NOV-2026 AN (02:00-05:00)" → its date, session and 24-hour times; null when it doesn't read. */
export function readSession(text: string): Pick<PortalExam, "date" | "session" | "start" | "end"> | null {
  const m = text
    .replace(/\s+/g, " ")
    .trim()
    .match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})(?: (FN|AN))?(?: ?\((\d{1,2}):(\d{2}) ?- ?(\d{1,2}):(\d{2})\))?/i);
  const month = m && MONTHS[m[2].toLowerCase()];
  if (!m || !month) return null;
  const session = m[4] ? (m[4].toUpperCase() as "FN" | "AN") : null;
  return {
    date: `${m[3]}-${pad(month)}-${pad(Number(m[1]))}`,
    session,
    start: m[5] ? clock(m[5], m[6], session) : null,
    end: m[7] ? clock(m[7], m[8], session) : null,
  };
}

/** When the deadline falls due: the exam's start, else 09:30 for a forenoon and 14:00 for an afternoon. */
export function examDue(e: PortalExam): string {
  const time = e.start ?? (e.session === "AN" ? "14:00" : "09:30");
  return new Date(`${e.date}T${time}:00+05:30`).toISOString();
}

/** "Portal exam timetable · Hall A202 · Seat 2": where it came from, and where to sit. */
export function examSource(e: PortalExam): string {
  return [EXAM_SOURCE, e.hall && `Hall ${e.hall}`, e.seat && `Seat ${e.seat}`].filter(Boolean).join(" · ");
}

/** An end-sem of mine: one the portal gave me, or an exam I named End Sem (a course code before it is fine). */
export function isMyEndSem(d: MyDeadline): boolean {
  if (d.type !== "exam") return false;
  if (d.source?.startsWith(EXAM_SOURCE)) return true;
  return isExternalLabel(d.title.replace(/^\s*\d{2}[A-Z]{3}\d{3}[A-Z]\b\s*/, ""));
}

/** One subject's exam on the portal against that subject's deadlines. */
export function checkExam(code: string, portal: PortalExam, deadlines: MyDeadline[]): ExamCheck {
  const ends = deadlines.filter(isMyEndSem);
  const given = ends.find((d) => d.source?.startsWith(EXAM_SOURCE));
  const mine = given ?? ends.sort((a, b) => a.due_date.localeCompare(b.due_date))[0] ?? null;
  const known = Boolean(portal.hall || portal.seat);
  if (!mine) return { code, portal, mine: null, state: "new", seats: known };
  const fromPortal = mine === given;
  const kept = { id: mine.id, due_date: mine.due_date, fromPortal, source: mine.source ?? null };
  if (fromPortal) {
    const same = Date.parse(mine.due_date) === Date.parse(examDue(portal));
    return { code, portal, mine: kept, state: same ? "match" : "moved", seats: known && mine.source !== examSource(portal) };
  }
  const same = istParts(mine.due_date).date === portal.date;
  return { code, portal, mine: kept, state: same ? "match" : "differs", seats: known };
}

const day = (iso: string) => formatDate(iso, { weekday: "short" });

/** "Tue, 12 May, 9:30 AM to 12:30 PM", or the session when the times are missing. */
export function examWhen(e: PortalExam): string {
  if (e.start && e.end) return `${day(e.date)}, ${formatTime(e.start)} to ${formatTime(e.end)}`;
  return e.session ? `${day(e.date)} ${e.session}` : day(e.date);
}

const seatWords = (e: PortalExam) => [e.hall && `Hall ${e.hall}`, e.seat && `seat ${e.seat}`].filter(Boolean).join(", ");

/** A check's card line and push; null when there's nothing to say. `added`: the check on has just written it. */
export function describeExam(label: string, c: ExamCheck, added = false): { title: string; body: string } | null {
  const seat = seatWords(c.portal);
  const where = seat ? ` ${seat}.` : "";
  switch (c.state) {
    case "new":
      return { title: `${label} end-sem: ${examWhen(c.portal)}`, body: `${added ? "Added to your deadlines." : "Not in AcadKit yet."}${where}` };
    case "moved":
      return {
        title: `${label} end-sem moved to ${day(c.portal.date)}`,
        body: `It was ${day(istParts(c.mine!.due_date).date)}. Now ${examWhen(c.portal)}.${where} ${added ? "Your deadline follows it." : "AcadKit follows it once the check is on."}`,
      };
    case "differs":
      return {
        title: `${label} end-sem: the portal says ${day(c.portal.date)}`,
        body: `You have it on ${day(istParts(c.mine!.due_date).date)}. Yours stays.${where}`,
      };
    case "match":
      return c.seats ? { title: `${label} end-sem: ${seat}`, body: `${examWhen(c.portal)}.` } : null;
  }
}

/** The push when exams first appear: one line for them all. */
export function announceExams(list: Array<{ label: string; portal: PortalExam }>, added: boolean): { title: string; body: string } {
  const sorted = [...list].sort((a, b) => a.portal.date.localeCompare(b.portal.date));
  return {
    title: list.length === 1 ? `${list[0].label} end-sem is on the portal` : `The exam timetable is out: ${list.length} exams`,
    body: `${sorted.map((x) => `${x.label} ${day(x.portal.date)}${x.portal.session ? ` ${x.portal.session}` : ""}`).join("; ")}. ${added ? "Added to your deadlines." : "Not in AcadKit yet."}`,
  };
}
