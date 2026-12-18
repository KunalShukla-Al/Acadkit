/**
 * The run-up: a day-by-day plan to the last end-sem, written in the study
 * folder (_src/acadkit_runup.json), checked by the sync
 * (scripts/lib/runup.mjs) and read here as <pin>/runup.json, an index whose
 * days come a month to a file (`assemble`). What's done lives apart from it, as
 * ticks (migration 043), so the plan can be rewritten without losing them: a
 * task keeps its tick as long as it keeps its id.
 *
 * The plan's shape and what a day holds are here, for the app
 * (src/lib/runup.ts) and the assistant connector (supabase/functions/connect).
 */

export type RunupKind = "test" | "lab" | "quiz" | "review" | "presentation" | "worksheet" | "endsem" | "other";

export interface RunupTarget {
  score: number;
  max: number;
  note: string | null;
}

/** Course codes compare without spaces or case: "21CSC 202J" is 21CSC202J. */
export const squashCode = (s: string | null | undefined) => (s ?? "").replace(/\s/g, "").toUpperCase();

export interface RunupPyq {
  /** The paper it came from, e.g. "FJ2 2025 · Set B". */
  source: string | null;
  file: string | null;
  page: number | null;
  number: string | null;
  marks: number | null;
  unit: number | null;
  topic: string | null;
  year: number | null;
  kind: string | null;
  text: string;
}

export interface RunupEvent {
  id: string;
  subject_code: string | null;
  title: string;
  kind: RunupKind;
  /** Null while the date isn't announced; `when` then says what's known. */
  date: string | null;
  when: string | null;
  target: RunupTarget | null;
  weight: string | null;
  format: string | null;
  units: number[];
  portion: string[];
  scoring: string[];
  prepare: string[];
  analysis: { source: string | null; items: { topic: string; seen: string | null; note: string | null }[] } | null;
  /** How many past-paper questions it has. They load with the event's page, from `pyqsFile`. */
  pyqCount: number;
  pyqsFile: string | null;
  /** The questions themselves, in a plan from a sync before the split (`fromV1`). */
  pyqs?: RunupPyq[];
  files: { path: string; why: string | null }[];
}

/** A video to watch for a task. */
export interface RunupVideo {
  title: string;
  url: string;
  minutes: number | null;
  /** The channel or teacher. */
  by: string | null;
}

/** A past-paper question to write after a task. */
export interface RunupTaskPyq {
  /** Its paper and number as one word; with the task's id, what its tick is stored under. */
  key: string;
  /** The paper, e.g. "Jul 2025". */
  source: string | null;
  number: string | null;
  marks: number | null;
  text: string;
  file: string | null;
  page: number | null;
}

export interface RunupTask {
  id: string;
  text: string;
  subject_code: string | null;
  event: string | null;
  minutes: number | null;
  files: string[];
  /** The page to open a file at, by path. */
  pages?: Record<string, number>;
  videos?: RunupVideo[];
  pyqs?: RunupTaskPyq[];
}

/** What a question's tick is stored under in plan_ticks: beside its task's, never equal to a task id. */
export function pyqTickId(taskId: string, key: string): string {
  return `${taskId}>${key}`;
}

/** How many of a task's questions are written. */
export function pyqProgress(task: RunupTask, done: ReadonlySet<string>): { done: number; total: number } {
  const all = task.pyqs ?? [];
  return { done: all.filter((q) => done.has(pyqTickId(task.id, q.key))).length, total: all.length };
}

export interface RunupDay {
  date: string;
  focus: string | null;
  tasks: RunupTask[];
}

/** The whole plan, as the screens use it. */
export interface RunupData {
  generatedAt: number;
  title: string | null;
  start: string;
  end: string;
  events: RunupEvent[];
  days: RunupDay[];
}

/** <pin>/runup.json: the plan without its days, which are in the month files it names. */
export interface RunupIndex extends Omit<RunupData, "days"> {
  version: 2;
  months: string[];
}

/** One month's file. */
export interface RunupMonth {
  days: RunupDay[];
}

/** <pin>/runup.json from a sync before the split: everything in one file. */
export interface RunupFileV1 extends Omit<RunupData, "events"> {
  version: 1;
  events: (Omit<RunupEvent, "pyqCount" | "pyqsFile"> & { pyqs: RunupPyq[] })[];
}

/** The plan from its index and month files, days in date order. */
export function assemble(index: RunupIndex, months: RunupMonth[]): RunupData {
  const { generatedAt, title, start, end, events } = index;
  return { generatedAt, title, start, end, events, days: months.flatMap((m) => m.days).sort((a, b) => a.date.localeCompare(b.date)) };
}

/** A plan from before the split, its questions kept inline. */
export function fromV1(file: RunupFileV1): RunupData {
  const { generatedAt, title, start, end, days } = file;
  return { generatedAt, title, start, end, days, events: file.events.map((e) => ({ ...e, pyqCount: e.pyqs.length, pyqsFile: null })) };
}

/** A task as a day shows it. `from` is the day it was planned for. */
export interface DayItem {
  task: RunupTask;
  from: string;
  done: boolean;
}

export function eventById(data: RunupData, id: string | null | undefined): RunupEvent | null {
  if (!id) return null;
  return data.events.find((e) => e.id === id) ?? null;
}

/**
 * Whether an unfinished task still rolls forward to `date`. It stops once
 * the test it was for has happened: revising for a paper you've already
 * sat is not a task any more.
 */
function stillCarries(data: RunupData, task: RunupTask, date: string): boolean {
  const event = eventById(data, task.event);
  return !event?.date || event.date >= date;
}

/**
 * A day's list: what was planned for it, and - on today only - every
 * earlier task left unticked, carried forward. Past and future days show
 * their own plan as it stands.
 */
export function itemsFor(
  data: RunupData,
  date: string,
  done: ReadonlySet<string>,
  today: string
): { planned: DayItem[]; carried: DayItem[] } {
  const day = data.days.find((d) => d.date === date);
  const planned = (day?.tasks ?? []).map((task) => ({ task, from: date, done: done.has(task.id) }));
  if (date !== today) return { planned, carried: [] };
  const carried = data.days
    .filter((d) => d.date < date)
    .flatMap((d) =>
      d.tasks
        .filter((task) => !done.has(task.id) && stillCarries(data, task, date))
        .map((task) => ({ task, from: d.date, done: false }))
    );
  return { planned, carried };
}
