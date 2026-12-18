/** The college tools: the day, the timetable, tests, attendance, marks and past semesters. */
import { computeSubjectAttendance, snapshotsByCode } from "../../../packages/core/src/attendance.ts";
import { buildEffectiveMap, semesterWindow } from "../../../packages/core/src/calendar.ts";
import { completedRecord } from "../../../packages/core/src/cgpa.ts";
import { addDays, diffDays, istParts } from "../../../packages/core/src/dates.ts";
import type { DeskIndex } from "../../../packages/core/src/desk.ts";
import { expectedOutlook } from "../../../packages/core/src/expected.ts";
import { groupMarksBySubject } from "../../../packages/core/src/grades.ts";
import { buildProjection } from "../../../packages/core/src/projections.ts";
import { squashCode } from "../../../packages/core/src/runup.ts";
import { subjectShort, testTitle } from "../../../packages/core/src/subjectShort.ts";
import { today } from "../../../packages/core/src/today.ts";
import type { AttendanceRecord, Deadline, Mark, PortalSnapshot, SemesterArchive, Settings, Subject, TimetableSlot } from "../../../packages/core/src/types.ts";
import { ToolError, type Args } from "./args.ts";
import { loadPlan, planDay } from "./plan.ts";
import type { Reader } from "./reader.ts";
import type { Context, Tool } from "./tools.ts";

const MAX_ABSENCES = 10;

/** One decimal, or null. */
export const round = (n: number | null | undefined) => (n === null || n === undefined ? null : Math.round(n * 10) / 10);

export const SUBJECT = {
  type: "string",
  description: 'One subject, by code ("21CSC204J"), short name ("DAA") or name. Leave it out for every subject.',
} as const;

/** Whether `query` names this course: its code, its short name, or words of its name. */
export function names(query: string, course: { code: string | null; short: string; name: string }): boolean {
  const q = squashCode(query);
  return q === squashCode(course.code) || q === squashCode(course.short) || (q.length > 3 && squashCode(course.name).includes(q));
}

function pick(subjects: Subject[], query: string | undefined): Subject[] {
  if (!query) return subjects;
  const found = subjects.filter((s) => names(query, { code: s.code, short: subjectShort(s), name: s.name }));
  if (!found.length) throw new ToolError(`No subject matches "${query}". This semester has ${subjects.map((s) => `${subjectShort(s)} (${s.code})`).join(", ") || "no subjects yet"}.`);
  return found;
}

const heading = (s: Subject) => ({ code: s.code, short: subjectShort(s), name: s.name });

async function loadDay(reader: Reader) {
  const [settings, subjects, slots, attendance, snapshots, deadlines] = await Promise.all([
    reader.rows<Settings>("settings"),
    reader.rows<Subject>("subjects"),
    reader.rows<TimetableSlot>("timetable_slots"),
    reader.rows<AttendanceRecord>("attendance"),
    reader.rows<PortalSnapshot>("portal_snapshots"),
    reader.rows<Deadline>("deadlines"),
  ]);
  return { settings: settings[0] ?? null, subjects, slots, attendance, snapshots, deadlines };
}

/** The day's rows with the marks, and the projection the app's Attendance and Marks pages read. */
async function loadTerm(reader: Reader, day: string) {
  const [term, marks] = await Promise.all([loadDay(reader), reader.rows<Mark>("marks")]);
  const { settings, subjects, slots, attendance, snapshots, deadlines } = term;
  const window = semesterWindow(settings);
  const report = buildProjection(
    subjects, attendance, slots, marks, settings?.declared_holidays ?? [], day, window, settings?.target_sgpa ?? 8.5, deadlines, null, snapshots
  );
  return { ...term, marks, report };
}

async function theDay(args: Args, { reader, day, time }: Context) {
  const date = (args.date as string | undefined) ?? day;
  const [rows, plan] = await Promise.all([loadDay(reader), loadPlan(reader)]);
  const { say, classes, ...rest } = today({ date, ...(date === day ? { time } : {}), ...rows });
  return {
    ...rest,
    classes: classes.map((c) => ({ ...c, canSkip: c.attendance === null ? null : c.canSkip })),
    ...(date === day ? { time_now: time, summary: say } : {}),
    study_plan: plan ? planDay(plan, date, day) : null,
  };
}

async function timetable(_: Args, { reader, day }: Context) {
  const { settings, subjects, slots } = await loadDay(reader);
  const byId = new Map(subjects.map((s) => [s.id, s]));
  const window = semesterWindow(settings);
  const orders = buildEffectiveMap(settings?.declared_holidays ?? [], window);
  const known = slots.filter((s) => byId.has(s.subject_id)).sort((a, b) => a.day_order - b.day_order || a.start_time.localeCompare(b.start_time));
  return {
    semester: { number: settings?.semester ?? null, start: window.start, end: window.end },
    day_orders: [...new Set(known.map((s) => s.day_order))].map((order) => ({
      day_order: order,
      classes: known
        .filter((s) => s.day_order === order)
        .map((s) => {
          const subject = byId.get(s.subject_id)!;
          return { start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5), ...heading(subject), type: s.slot_type ?? subject.type, room: s.room };
        }),
    })),
    next_class_days: Object.entries(orders).filter(([d]) => d >= day).slice(0, 10).map(([date, day_order]) => ({ date, day_order })),
    holidays: [
      ...Object.entries(window.calendar?.holidays ?? {}).map(([date, name]) => ({ date, name })),
      ...(settings?.declared_holidays ?? []).filter((h) => h.day_order == null).map((h) => ({ date: h.date, name: h.name })),
    ].filter((h) => h.date >= day).sort((a, b) => a.date.localeCompare(b.date)),
    note: known.length ? undefined : "No timetable has been added in AcadKit yet.",
  };
}

async function tests(args: Args, { reader, day }: Context) {
  const until = addDays(day, args.days as number | undefined ?? 45);
  const [deadlines, subjects, plan, desk] = await Promise.all([
    reader.rows<Deadline>("deadlines"),
    reader.rows<Subject>("subjects"),
    loadPlan(reader),
    reader.file<DeskIndex>("desk.json"),
  ]);
  const byId = new Map(subjects.map((s) => [s.id, s]));
  return {
    deadlines: deadlines
      .map((d) => ({ d, at: istParts(d.due_date) }))
      .filter(({ d, at }) => d.status === "pending" && at.date <= until)
      .sort((a, b) => a.d.due_date.localeCompare(b.d.due_date))
      .map(({ d, at }) => {
        const subject = d.subject_id ? byId.get(d.subject_id) : undefined;
        return { title: testTitle(d.title, subject), code: subject?.code ?? null, type: d.type, date: at.date, time: at.time === "00:00" ? null : at.time, in_days: diffDays(day, at.date), overdue: at.date < day, priority: d.priority, out_of: d.max_marks ?? null };
      }),
    planned_tests: (plan?.data.events ?? [])
      .filter((e) => (e.date ? e.date >= day && e.date <= until : true))
      .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"))
      .map((e) => ({
        title: e.title, code: e.subject_code, kind: e.kind, date: e.date, when: e.when, units: e.units, portion: e.portion, format: e.format, weight: e.weight, aim: e.target, how_to_score: e.scoring, prepare: e.prepare,
      })),
    college_windows: (desk?.windows ?? []).filter((w) => w.end >= day && w.start <= until).map(({ label, start, end }) => ({ label, start, end })),
  };
}

async function attendance(args: Args, { reader, day }: Context) {
  const { subjects, attendance: records, snapshots, report } = await loadTerm(reader, day);
  const portal = snapshotsByCode(snapshots);
  const wanted = pick(subjects, args.subject as string | undefined);
  return {
    overall: { percentage: round(report.overall.currentPct), attended: report.overall.attended, held: report.overall.held },
    subjects: wanted.map((s) => {
      const mine = records.filter((r) => r.subject_id === s.id);
      const now = computeSubjectAttendance(s, mine, portal.get(s.code.trim().toUpperCase()));
      const ahead = report.perSubject.find((p) => p.subject.id === s.id)!;
      return {
        ...heading(s),
        percentage: round(now.percentage),
        attended: now.attended,
        held: now.total,
        minimum: now.min,
        // Before the first class there's no count to spare: null, where 0 would say "don't miss any".
        can_skip_now: now.total ? now.canBunk : null,
        must_attend_in_a_row: now.needToAttend,
        back_above_minimum_on: ahead.recoveryDate,
        classes_left_this_semester: ahead.remaining,
        can_skip_by_semester_end: ahead.skipBudget,
        best_possible_percentage: ahead.finalTotal ? round(ahead.bestPct) : null,
        portal_count_as_of: now.portalAsOf ?? null,
        last_absences: mine
          .filter((r) => r.status === "absent")
          .sort((a, b) => b.date.localeCompare(a.date) || b.start_time.localeCompare(a.start_time))
          .slice(0, MAX_ABSENCES)
          .map((r) => ({ date: r.date, start: r.start_time.slice(0, 5) })),
      };
    }),
  };
}

async function marks(args: Args, { reader, day }: Context) {
  const { subjects, marks: all, deadlines, report } = await loadTerm(reader, day);
  const bySubject = groupMarksBySubject(all);
  const wanted = pick(subjects, args.subject as string | undefined);
  return {
    target_sgpa: report.targetSgpa,
    predicted_sgpa: round(report.predictedSgpa),
    sgpa_if_every_target_is_met: round(report.onTargetSgpa),
    subjects: wanted.map((s) => {
      const p = report.gradeProjections.find((g) => g.subject.id === s.id)!;
      const { plan } = expectedOutlook(s, bySubject.get(s.id) ?? [], p.targetGrade, { deadlines, assumedExternalPct: null, today: day });
      return {
        ...heading(s),
        credits: s.credits,
        marks: (bySubject.get(s.id) ?? []).map((m) => ({ test: m.label, type: m.component_type, scored: m.marks_obtained, out_of: m.max_marks, from_portal: m.source === "portal" })),
        target_grade: p.targetGrade,
        status: plan.status,
        scored_so_far_of_100: round(plan.banked),
        still_to_play_of_100: round(plan.pool),
        needed_for_target: round(Math.max(plan.needed, 0)),
        predicted_grade: plan.hasAnyMarks ? p.predictedGrade : null,
        best_grade_possible: plan.bestReachable,
        what_is_left: plan.components
          .filter((c) => c.obtained === null)
          .map((c) => ({ test: c.label, worth_of_100: round(c.max), need_for_target: round(c.assumed ?? c.required), date: c.date })),
      };
    }),
  };
}

async function results(_: Args, { reader }: Context) {
  const archives = await reader.rows<SemesterArchive>("semester_archives");
  const record = completedRecord(archives);
  return {
    cgpa: record.cgpa === null ? null : Math.round(record.cgpa * 100) / 100,
    credits: record.credits,
    semesters: archives
      .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }))
      .map((a) => ({
        semester: a.label,
        sgpa: a.sgpa,
        credits: a.credits,
        subjects: a.summary.map((r) => ({ code: r.code, name: r.name, credits: r.credits, grade: r.grade, total: r.total, attendance: round(r.attendancePct), official: r.official ?? false })),
      })),
  };
}

export const collegeTools: Tool[] = [
  {
    name: "today",
    title: "A day at a glance",
    description: "One day: its Day Order, classes with rooms and attendance, whether a class can be skipped, tests in the next seven days, and the study plan for that day. Start here for \"what do I have today\" or \"tomorrow\".",
    params: { date: { type: "date", description: "The day, as YYYY-MM-DD in India's time. Leave it out for today." } },
    run: theDay,
  },
  {
    name: "timetable",
    title: "Timetable",
    description: "The classes of every Day Order, the next class days with their Day Orders, and the holidays ahead. SRM follows Day Orders 1 to 5, not weekdays.",
    params: {},
    run: timetable,
  },
  {
    name: "tests_and_deadlines",
    title: "Tests and deadlines",
    description: "Pending deadlines, the tests in the study plan with their units, format and target score, and the college's test windows.",
    params: { days: { type: "integer", description: "How many days ahead to look. 45 when left out.", min: 1, max: 365 } },
    run: tests,
  },
  {
    name: "attendance",
    title: "Attendance",
    description: "Attendance for each subject: percentage, classes held and attended, how many can be skipped now and over the semester, how many must be attended to recover, and recent absences. The minimum is 75% unless a subject says otherwise.",
    params: { subject: SUBJECT },
    run: attendance,
  },
  {
    name: "marks",
    title: "Marks and targets",
    description: "This semester's marks for each subject, the target grade, what each remaining test needs for it, and the predicted SGPA.",
    params: { subject: SUBJECT },
    run: marks,
  },
  {
    name: "past_results",
    title: "Past semesters",
    description: "Completed semesters with their SGPA and every subject's grade, and the CGPA. A subject that isn't marked official holds a predicted grade.",
    params: {},
    run: results,
  },
];
