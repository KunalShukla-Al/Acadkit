import { addDays, diffDays, parseISODate, toISODate } from "@acadkit/core/dates";
import { expectedOutlook } from "@acadkit/core/expected";
import { groupMarksBySubject } from "@acadkit/core/grades";
import { ceilHalf, floorHalf, floorMarks, type SolvedComponent } from "@acadkit/core/plan";
import { squashCode, type DayItem, type RunupData, type RunupEvent, type RunupPyq, type RunupTarget } from "@acadkit/core/runup";
import type { Deadline, Grade, Mark, Subject } from "@acadkit/core/types";
import type { StudyFile } from "@/lib/studyFiles";

/** The run-up plan on screen. Its shape and what a day holds are in core (packages/core/src/runup.ts). */
export * from "@acadkit/core/runup";

/**
 * An end-sem's aim as Marks → Targets shows it: the score you've said you
 * expect, else what your target grade needs, rounded the same way. Null
 * once the end-sem is scored or there is nothing to solve, so the plan's
 * own target stands.
 */
export function endSemAim(
  c: Pick<SolvedComponent, "max" | "obtained" | "required" | "assumed">,
  grade: string
): RunupTarget | null {
  if (c.obtained !== null) return null;
  const max = floorMarks(c.max);
  if (c.assumed !== null) return { score: floorHalf(c.assumed), max, note: "the score you expect, from Marks → Targets" };
  if (c.required === null) return null;
  return { score: ceilHalf(c.required), max, note: `what ${grade} needs, from Marks → Targets` };
}

/**
 * Every subject's end-sem aim, by course code, solved as Marks → Targets
 * solves it: the same outlook, marks and deadlines, so the two can't
 * disagree.
 */
export function endSemAims(
  projections: { subject: Subject; targetGrade: Grade }[],
  marks: Mark[],
  deadlines: Deadline[],
  today: string
): Map<string, RunupTarget> {
  const bySubject = groupMarksBySubject(marks);
  const out = new Map<string, RunupTarget>();
  for (const p of projections) {
    const o = expectedOutlook(p.subject, bySubject.get(p.subject.id) ?? [], p.targetGrade, {
      deadlines,
      assumedExternalPct: null,
      today,
    });
    const external = o.plan.components.find((c) => c.kind === "external");
    const aim = external ? endSemAim(external, p.targetGrade) : null;
    if (aim) out.set(squashCode(p.subject.code), aim);
  }
  return out;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A route's date, if it is a real calendar day. */
export function parseDay(value: string | null | undefined): string | null {
  if (!value || !DAY.test(value)) return null;
  return toISODate(parseISODate(value)) === value ? value : null;
}

/** Where a date sits against the plan's window. */
export function phase(data: Pick<RunupData, "start" | "end">, date: string): "before" | "during" | "after" {
  if (date < data.start) return "before";
  if (date > data.end) return "after";
  return "during";
}

/** The date pulled into the plan's window. */
export function clampDay(data: Pick<RunupData, "start" | "end">, date: string): string {
  return date < data.start ? data.start : date > data.end ? data.end : date;
}

/** The day to open on: today inside the window, else its nearest edge. */
export function openingDay(data: Pick<RunupData, "start" | "end">, today: string): string {
  return clampDay(data, today);
}

/** One day forward or back, never leaving the window. */
export function stepDay(data: Pick<RunupData, "start" | "end">, date: string, by: number): string {
  return clampDay(data, addDays(date, by));
}

/** Ticked and total, over what a day planned (carried tasks count on the day they were planned for). */
export function dayProgress(data: RunupData, date: string, done: ReadonlySet<string>): { done: number; total: number } {
  const tasks = data.days.find((d) => d.date === date)?.tasks ?? [];
  return { done: tasks.filter((t) => done.has(t.id)).length, total: tasks.length };
}

export function eventsOn(data: RunupData, date: string): RunupEvent[] {
  return data.events.filter((e) => e.date === date);
}

/** "today", "tomorrow", "in 5 days", "3 days ago". */
export function relativeDay(from: string, to: string): string {
  const n = diffDays(from, to);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** Ticked and total over every task that prepares for an event. */
export function eventProgress(data: RunupData, eventId: string, done: ReadonlySet<string>): { done: number; total: number } {
  const tasks = data.days.flatMap((d) => d.tasks).filter((t) => t.event === eventId);
  return { done: tasks.filter((t) => done.has(t.id)).length, total: tasks.length };
}

/** Every task for an event, with the day it's planned for. */
export function eventTasks(data: RunupData, eventId: string, done: ReadonlySet<string>): DayItem[] {
  return data.days.flatMap((d) =>
    d.tasks.filter((t) => t.event === eventId).map((task) => ({ task, from: d.date, done: done.has(task.id) }))
  );
}

export interface Material {
  file: StudyFile;
  why: string | null;
  /** Picked by hand for this event, rather than found by its subject and units. */
  picked: boolean;
}

/**
 * What to read for an event: the files the plan names first, then every
 * note, slide deck and guide the sync tagged with the event's subject and
 * one of its units. Past papers aren't repeated here - they have their
 * own list.
 */
export function materialsFor(event: RunupEvent, files: StudyFile[]): Material[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const picked: Material[] = event.files.flatMap((f) => {
    const file = byPath.get(f.path);
    return file ? [{ file, why: f.why, picked: true }] : [];
  });
  if (!event.subject_code || event.units.length === 0) return picked;
  const seen = new Set(picked.map((m) => m.file.path));
  const code = squashCode(event.subject_code);
  const found = files
    .filter(
      (f) =>
        !seen.has(f.path) &&
        squashCode(f.subject_code) === code &&
        f.unit != null &&
        event.units.includes(f.unit) &&
        (f.kind === "notes" || f.kind === "guide")
    )
    .sort((a, b) => (a.unit ?? 0) - (b.unit ?? 0) || a.path.localeCompare(b.path))
    .map((file) => ({ file, why: null, picked: false }));
  return [...picked, ...found];
}

export interface PyqGroup {
  source: string;
  file: string | null;
  questions: RunupPyq[];
}

/** Past-paper questions, grouped by the paper they came from, in the plan's order. Optionally one unit only. */
export function pyqGroups(pyqs: RunupPyq[], unit: number | null = null): PyqGroup[] {
  const groups = new Map<string, PyqGroup>();
  for (const q of pyqs) {
    if (unit !== null && q.unit !== unit) continue;
    const source = q.source ?? "Past papers";
    const g = groups.get(source) ?? { source, file: q.file, questions: [] };
    g.questions.push(q);
    groups.set(source, g);
  }
  return [...groups.values()];
}

/** The units past-paper questions fall in, for the filter chips. */
export function pyqUnits(pyqs: RunupPyq[]): number[] {
  return [...new Set(pyqs.map((q) => q.unit).filter((u): u is number => u !== null))].sort((a, b) => a - b);
}

/** How often each topic comes up in past-paper questions, most first. */
export function topicCounts(pyqs: RunupPyq[], limit = 10): { topic: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const q of pyqs) if (q.topic) counts.set(q.topic, (counts.get(q.topic) ?? 0) + 1);
  return [...counts.entries()]
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic))
    .slice(0, limit);
}

/**
 * A month as weeks of dates, Monday first, for the desktop calendar.
 * Days outside the month are null so the grid keeps its shape.
 */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(toISODate(new Date(year, month, d)));
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** The months the plan spans, as [year, month] pairs. */
export function planMonths(data: Pick<RunupData, "start" | "end">): [number, number][] {
  const out: [number, number][] = [];
  const s = parseISODate(data.start);
  const e = parseISODate(data.end);
  for (let y = s.getFullYear(), m = s.getMonth(); y < e.getFullYear() || (y === e.getFullYear() && m <= e.getMonth()); ) {
    out.push([y, m]);
    m++;
    if (m === 12) {
      m = 0;
      y++;
    }
  }
  return out;
}

/** Minutes of planned work in a list, for "about 2 h". */
export function totalMinutes(items: DayItem[]): number {
  return items.reduce((n, i) => n + (i.task.minutes ?? 0), 0);
}

export function formatMinutes(min: number): string {
  if (min <= 0) return "";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}
