/**
 * The Mac's portal check, as the app shows it. The Mac (scripts/portal-check.mjs) leaves
 * <pin>/portal-check.json; this is its shape and what the Attendance, Marks, Calendar and
 * Deadlines cards say about it.
 */
import type { CheckState, SubjectCheck } from "@acadkit/core/portalCheck";
import type { MarkCheck, Score } from "@acadkit/core/portalMarks";
import type { CalendarChange } from "@acadkit/core/portalCalendar";
import { examWhen, type ExamCheck } from "@acadkit/core/portalExams";
import type { ResultCheck } from "@acadkit/core/portalResults";
import type { PortalCheckMode, PortalSnapshot } from "@acadkit/core/types";
import { formatDate } from "@acadkit/core/dates";

export type PortalOutcome = "ok" | "signed_out" | "blocked" | "held" | "failed" | "other_semester";

export interface PortalCheckSubject {
  code: string;
  id: string;
  label: string;
  reading: { conducted: number; absent: number; percentage: number | null };
  check: SubjectCheck | null;
  said: { title: string; body: string } | null;
}

export interface PortalMarkCheck extends MarkCheck {
  /** It went up, or changed, since the Mac's last read. */
  fresh: boolean;
  /** The Mac has just written it into my marks (the check on). */
  added?: boolean;
  said: { title: string; body: string } | null;
}

/** The Mac's last read of Internal Mark Details, once a day. */
export interface PortalMarks {
  at: string;
  outcome: Exclude<PortalOutcome, "signed_out" | "blocked">;
  note: string | null;
  subjects: Array<{ code: string; id: string; label: string; total: Score; checks: PortalMarkCheck[] }>;
  unmatched: string[];
}

/** The Mac's last read of the Academic Calendar, every check. */
export interface PortalCalendar {
  at: string;
  outcome: Exclude<PortalOutcome, "signed_out" | "blocked">;
  note: string | null;
  template?: string;
  start?: string;
  end?: string;
  /** A remark names my year's last working day. */
  endNamed?: boolean;
  holidays?: number;
  /** AcadKit had no college calendar for this semester. */
  first?: boolean;
  /** Days from today on that read differently. */
  changes?: CalendarChange[];
  /** Days before today that read differently. */
  earlier?: number;
  /** My declared days the calendar carries, dropped once AcadKit follows it. */
  absorbed?: string[];
  /** The check on wrote it into AcadKit in this read. */
  applied?: boolean;
  said?: { title: string; body: string } | null;
}

export interface PortalExamCheck extends ExamCheck {
  /** The subject's id and short name in AcadKit. */
  id: string;
  label: string;
  /** The check on has just written it into my deadlines. */
  added?: boolean;
  said: { title: string; body: string } | null;
}

/** The Mac's last read of the Exam Time Table, once a day. */
export interface PortalExams {
  at: string;
  outcome: Exclude<PortalOutcome, "signed_out" | "blocked">;
  note: string | null;
  exams: PortalExamCheck[];
  unmatched: string[];
}

export interface PortalResultCheck extends ResultCheck {
  /** The check on wrote the official grades into the archive in this read. */
  applied?: boolean;
  said: { title: string; body: string } | null;
}

/** The Mac's last read of Grade / Mark & Credit and the provisional results, daily in January, June and July. */
export interface PortalResults {
  at: string;
  outcome: Exclude<PortalOutcome, "signed_out" | "blocked" | "other_semester">;
  note: string | null;
  semesters: PortalResultCheck[];
  cgpa?: number | null;
  credits?: { registered: number | null; earned: number | null; required: number | null } | null;
  provisional?: { held: string | null; out: boolean } | null;
}

/** What scripts/lib/portal.mjs buildReport writes. */
export interface PortalCheckReport {
  v: 1;
  at: string;
  mode: PortalCheckMode;
  outcome: PortalOutcome;
  note: string | null;
  subjects: PortalCheckSubject[];
  unmatched: string[];
  /** Null until the Mac first reads the marks. */
  marks?: PortalMarks | null;
  /** Null until the Mac first reads the calendar. */
  calendar?: PortalCalendar | null;
  /** Null until the Mac first reads the exam timetable. */
  exams?: PortalExams | null;
  /** Null until the Mac first reads the results. */
  results?: PortalResults | null;
}

/** The check runs twice a day: a report older than a day and a bit means it has stopped. */
export const STALE_AFTER = 26 * 3_600_000;

const NONE: PortalSnapshot[] = [];

/**
 * The portal counts attendance builds on. With the check on, none: every number is my
 * own marks, and the portal's sits beside them on the card. One empty array, so a memo
 * that depends on it holds.
 */
export function baselines(mode: PortalCheckMode | undefined, snapshots: PortalSnapshot[]): PortalSnapshot[] {
  return mode === "on" ? NONE : snapshots;
}

export interface Headline {
  tone: "good" | "warn" | "bad";
  text: string;
}

/** The card's first line: what needs me, else whether my marks match. */
export function headline(report: PortalCheckReport | null, now: number): Headline {
  if (!report) return { tone: "warn", text: "The Mac hasn't checked yet. Run npm run mac:install on it." };
  if (now - Date.parse(report.at) > STALE_AFTER) return { tone: "warn", text: "The Mac hasn't checked for over a day." };
  switch (report.outcome) {
    case "signed_out":
      return { tone: "bad", text: "Sign in to the portal again: on your Mac, open AcadKit Browser." };
    case "blocked":
      return { tone: "warn", text: "The portal's firewall turned the check away. It tries again tomorrow." };
    case "held":
      return { tone: "warn", text: "The portal's numbers didn't add up, so AcadKit kept them out." };
    case "failed":
      return { tone: "warn", text: `The last check failed${report.note ? `: ${report.note}` : "."}` };
    case "other_semester":
      return { tone: "good", text: "The portal is still on another semester." };
  }
  const differ = report.subjects.filter((s) => s.check?.state === "mismatch").length;
  if (differ) return { tone: "bad", text: `${differ} ${differ === 1 ? "subject differs" : "subjects differ"} from the portal` };
  return { tone: "good", text: "Your marks match the portal" };
}

const ORDER: Record<CheckState, number> = { mismatch: 0, od_pending: 1, portal_kinder: 2, match: 3 };

/** The subjects with something to say, mismatches first. */
export function worthSaying(report: PortalCheckReport | null): PortalCheckSubject[] {
  if (report?.outcome !== "ok") return [];
  return report.subjects
    .filter((s) => s.said && s.check)
    .sort((a, b) => ORDER[a.check!.state] - ORDER[b.check!.state]);
}

/** The portal's percentage for a subject, from its reading. */
export function portalPercentage(s: PortalCheckSubject): number | null {
  const { conducted, absent, percentage } = s.reading;
  if (percentage != null) return percentage;
  return conducted > 0 ? ((conducted - absent) / conducted) * 100 : null;
}

/** The Marks card's first line; null before the Mac first reads the marks. */
export function marksHeadline(marks: PortalMarks | null | undefined): Headline | null {
  if (!marks) return null;
  switch (marks.outcome) {
    case "held":
      return { tone: "warn", text: "The portal's marks didn't add up, so AcadKit kept them out." };
    case "failed":
      return { tone: "warn", text: `The last marks read failed${marks.note ? `: ${marks.note}` : "."}` };
    case "other_semester":
      return { tone: "good", text: "The portal's marks are still another semester's." };
  }
  const checks = marks.subjects.flatMap((s) => s.checks);
  const differ = checks.filter((c) => c.state === "differs").length;
  if (differ) return { tone: "bad", text: `${differ} ${differ === 1 ? "mark differs" : "marks differ"} from the portal` };
  const missing = checks.filter((c) => (c.state === "new" || c.state === "changed") && !c.added).length;
  if (missing) return { tone: "warn", text: `${missing} ${missing === 1 ? "mark on the portal isn't" : "marks on the portal aren't"} in AcadKit` };
  return { tone: "good", text: "Your marks match the portal" };
}

/**
 * The Marks card's lines, those that differ first: every difference, every portal mark
 * AcadKit lacks, and one the Mac added only in the read that added it.
 */
export function marksWorthSaying(marks: PortalMarks | null | undefined): Array<{ key: string; differs: boolean; title: string; body: string }> {
  if (marks?.outcome !== "ok") return [];
  return marks.subjects
    .flatMap((s) =>
      s.checks
        .filter((c) => c.said && (c.state === "differs" || !c.added || c.fresh))
        .map((c) => ({ key: `${s.code}|${c.key}`, differs: c.state === "differs", ...c.said! }))
    )
    .sort((a, b) => Number(b.differs) - Number(a.differs));
}

/** The Calendar card's first line; null before the Mac first reads the calendar. */
export function calendarHeadline(calendar: PortalCalendar | null | undefined): Headline | null {
  if (!calendar) return null;
  switch (calendar.outcome) {
    case "held":
      return { tone: "warn", text: "The portal's calendar didn't read right, so AcadKit kept it out." };
    case "failed":
      return { tone: "warn", text: `The last calendar read failed${calendar.note ? `: ${calendar.note}` : "."}` };
    case "other_semester":
      return { tone: "good", text: "The portal's calendar is still last semester's." };
  }
  const ahead = calendar.changes?.length ?? 0;
  if (calendar.applied) return { tone: "good", text: "Your day orders follow the college calendar now" };
  if (ahead) return { tone: "warn", text: `${ahead} ${ahead === 1 ? "day ahead differs" : "days ahead differ"} from the college calendar` };
  return { tone: "good", text: "Your day orders match the college calendar" };
}

/** The Calendar card's lines: the semester it sets, each day ahead that differs, and the declared days it carries. */
export function calendarLines(calendar: PortalCalendar | null | undefined): string[] {
  if (calendar?.outcome !== "ok" || !calendar.start || !calendar.end) return [];
  const lines = [`Classes ${formatDate(calendar.start)} to ${formatDate(calendar.end)}, ${calendar.holidays ?? 0} holidays.`];
  if (!calendar.endNamed) lines.push("It doesn't name your year's last working day, so the end date is AcadKit's own.");
  if (!calendar.applied) {
    for (const c of (calendar.changes ?? []).slice(0, 5)) lines.push(`${formatDate(c.date, { weekday: "short" })}: ${c.was} → ${c.now}`);
    const more = (calendar.changes?.length ?? 0) - 5;
    if (more > 0) lines.push(`And ${more} more ${more === 1 ? "day" : "days"}.`);
  }
  const earlier = calendar.earlier ?? 0;
  if (earlier && !calendar.applied) lines.push(`${earlier} earlier ${earlier === 1 ? "day differs" : "days differ"} too.`);
  const absorbed = calendar.absorbed?.length ?? 0;
  if (absorbed) {
    const days = `${absorbed} of your declared days ${absorbed === 1 ? "is" : "are"} on it`;
    lines.push(calendar.applied ? `${days}, so AcadKit dropped ${absorbed === 1 ? "it" : "them"}.` : `${days}. AcadKit drops ${absorbed === 1 ? "it" : "them"} once the check is on.`);
  }
  return lines;
}

/** The Deadlines card's first line; null before the Mac first reads the exam timetable. */
export function examsHeadline(exams: PortalExams | null | undefined): Headline | null {
  if (!exams) return null;
  switch (exams.outcome) {
    case "held":
      return { tone: "warn", text: "The portal's exam timetable didn't read right, so AcadKit kept it out." };
    case "failed":
      return { tone: "warn", text: `The last exam timetable read failed${exams.note ? `: ${exams.note}` : "."}` };
    case "other_semester":
      return { tone: "good", text: "The portal's exam timetable is still last semester's." };
  }
  if (!exams.exams.length) return { tone: "good", text: "No end-sems on the portal yet" };
  const differ = exams.exams.filter((c) => c.state === "differs").length;
  if (differ) return { tone: "bad", text: `${differ} ${differ === 1 ? "end-sem differs" : "end-sems differ"} from the portal` };
  const missing = exams.exams.filter((c) => (c.state === "new" || c.state === "moved") && !c.added).length;
  if (missing) return { tone: "warn", text: `${missing} ${missing === 1 ? "end-sem on the portal isn't" : "end-sems on the portal aren't"} in AcadKit` };
  return { tone: "good", text: "Your end-sems match the portal" };
}

/** The Deadlines card's lines: every end-sem on the portal, soonest first, with its hall and seat once known. */
export function examsLines(exams: PortalExams | null | undefined): Array<{ key: string; differs: boolean; title: string; body: string }> {
  if (exams?.outcome !== "ok") return [];
  return [...exams.exams]
    .sort((a, b) => a.portal.date.localeCompare(b.portal.date))
    .map((c) => {
      const seat = [c.portal.hall && `Hall ${c.portal.hall}`, c.portal.seat && `seat ${c.portal.seat}`].filter(Boolean).join(", ");
      const line = c.said ?? { title: `${c.label} end-sem: ${examWhen(c.portal)}`, body: seat ? `${seat}.` : "In your deadlines." };
      return { key: c.code, differs: c.state === "differs", ...line };
    });
}

/** History's card's first line; null before the Mac first reads the results. */
export function resultsHeadline(results: PortalResults | null | undefined): Headline | null {
  if (!results) return null;
  switch (results.outcome) {
    case "held":
      return { tone: "warn", text: "The portal's grades didn't read right, so AcadKit kept them out." };
    case "failed":
      return { tone: "warn", text: `The last results read failed${results.note ? `: ${results.note}` : "."}` };
  }
  const differ = results.semesters.filter((r) => r.state === "differs" && !r.applied);
  if (differ.length) {
    return { tone: "bad", text: `${differ.map((r) => `Semester ${r.semester}`).join(" and ")}: the official grades aren't in your archive` };
  }
  const out = results.semesters.find((r) => r.state === "out");
  if (out) return { tone: "warn", text: `Semester ${out.semester} results are out` };
  if (results.provisional?.out) return { tone: "warn", text: "Provisional results are out on the portal" };
  return { tone: "good", text: "Your archive has the official grades" };
}

/** History's card's lines: each semester whose official grades are new, then the portal's CGPA and credits. */
export function resultsLines(results: PortalResults | null | undefined): Array<{ key: string; title: string; body: string }> {
  if (results?.outcome !== "ok") return [];
  const lines = results.semesters
    .filter((r) => r.said)
    .map((r) => ({ key: `sem-${r.semester}`, ...r.said! }));
  const credits = results.credits;
  if (results.cgpa != null || credits?.earned != null) {
    const earned = credits?.earned != null ? `${credits.earned}${credits.required != null ? ` of ${credits.required}` : ""} credits earned.` : "";
    lines.push({ key: "cgpa", title: results.cgpa != null ? `CGPA ${results.cgpa} on the portal` : "Credits on the portal", body: earned });
  }
  return lines;
}
