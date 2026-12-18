/** The study plan as the app's Today shows it: the sync's plan (runup.json and its month files) with the ticks. */
import { addDays } from "../../../packages/core/src/dates.ts";
import { assemble, fromV1, itemsFor, pyqTickId, type DayItem, type RunupData, type RunupFileV1, type RunupIndex, type RunupMonth } from "../../../packages/core/src/runup.ts";
import type { Args } from "./args.ts";
import type { Reader } from "./reader.ts";
import type { Context, Tool } from "./tools.ts";

export interface Plan {
  data: RunupData;
  done: ReadonlySet<string>;
}

export async function loadPlan(reader: Reader): Promise<Plan | null> {
  const [index, ticks] = await Promise.all([reader.file<RunupIndex | RunupFileV1>("runup.json"), reader.rows<{ task_id: string }>("plan_ticks")]);
  if (!index) return null;
  const done = new Set(ticks.map((t) => t.task_id));
  if (index.version !== 2) return { data: fromV1(index), done };
  const months = await Promise.all(index.months.map((name) => reader.file<RunupMonth>(name)));
  return { data: assemble(index, months.filter((m) => m !== null)), done };
}

function task({ task: t, from, done }: DayItem, ticks: ReadonlySet<string>) {
  return {
    task: t.text,
    code: t.subject_code,
    minutes: t.minutes,
    done,
    planned_for: from,
    files: t.files.map((path) => ({ path, ...(t.pages?.[path] ? { page: t.pages[path] } : {}) })),
    videos: (t.videos ?? []).map(({ title, url, minutes }) => ({ title, url, minutes })),
    past_questions: (t.pyqs ?? []).map((q) => ({ question: q.text, marks: q.marks, paper: q.source, done: ticks.has(pyqTickId(t.id, q.key)) })),
  };
}

/** One day of the plan; on today, with what earlier days left undone. */
export function planDay({ data, done }: Plan, date: string, today: string) {
  const { planned, carried } = itemsFor(data, date, done, today);
  return {
    date,
    focus: data.days.find((d) => d.date === date)?.focus ?? null,
    tasks: planned.map((i) => task(i, done)),
    ...(date === today ? { left_from_earlier_days: carried.map((i) => task(i, done)) } : {}),
  };
}

async function studyPlan(args: Args, { reader, day }: Context) {
  const plan = await loadPlan(reader);
  if (!plan) return { days: [], note: "No study plan has been synced yet." };
  const from = (args.date as string | undefined) ?? day;
  const days = (args.days as number | undefined) ?? 7;
  return {
    plan: plan.data.title,
    runs: { from: plan.data.start, to: plan.data.end },
    days: Array.from({ length: days }, (_, i) => planDay(plan, addDays(from, i), day)).filter((d) => d.tasks.length || d.left_from_earlier_days?.length),
  };
}

export const planTools: Tool[] = [
  {
    name: "study_plan",
    title: "Study plan",
    description: "The day-by-day study plan: each day's tasks with minutes, files, videos, past questions and whether they're done. Today also lists what earlier days left undone.",
    params: {
      date: { type: "date", description: "The first day, as YYYY-MM-DD. Leave it out to start today." },
      days: { type: "integer", description: "How many days. 7 when left out.", min: 1, max: 31 },
    },
    run: studyPlan,
  },
];
