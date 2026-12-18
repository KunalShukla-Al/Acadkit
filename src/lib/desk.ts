/**
 * The Desk (docs/desk.md): what its screens work out from its data, whose
 * shapes are in core (packages/core/src/desk.ts). Everything here is pure, so
 * the screens and their tests share it.
 */

import type { DeskCourse, DeskIndexCourse, DeskItem, DeskKind, DeskPart, DeskProgress, DeskResult, DeskStatus, DeskTest, DeskWindow } from "@acadkit/core/desk";

export * from "@acadkit/core/desk";

export const LETTERS = "ABCDEF";

export const KIND_LABEL: Record<DeskKind, string> = {
  ct: "Class test",
  end: "End-sem",
  sister: "Sister course",
  old: "Old syllabus",
};

export const STATUS_LABEL: Record<DeskStatus, string> = {
  new: "Not started",
  learning: "Learning",
  done: "Done",
  revise: "Revise",
};

/** Progress rows by item key. */
export function progressMap(rows: DeskProgress[] | undefined): Map<string, DeskProgress> {
  return new Map((rows ?? []).map((r) => [r.item_key, r]));
}

/** A blank row for `key`, for a first write. */
export function blankProgress(item_key: string): DeskProgress {
  return { item_key, status: null, flag: false, pick: null, attempted_at: null, result: null, note: null, updated_at: new Date(0).toISOString() };
}

/** A pick's grade: correct or wrong where the item has a key, unreviewed where it has none. */
export function gradePick(item: Pick<DeskItem, "answer" | "options">, pick: string): DeskResult {
  if (!item.answer || LETTERS.indexOf(pick) < 0 || LETTERS.indexOf(pick) >= item.options.length) return "unreviewed";
  return pick === item.answer ? "correct" : "wrong";
}

export type PracticeStatus = "all" | "new" | "attempted" | "wrong" | "flagged";

export interface PracticeFilter {
  unit: number | null;
  topic: string | null;
  kind: DeskKind | null;
  part: DeskPart | null;
  status: PracticeStatus;
  query: string;
}

export const NO_FILTER: PracticeFilter = { unit: null, topic: null, kind: null, part: null, status: "all", query: "" };

/** The filter a URL's query names (`?unit=2&kind=ct&part=A&status=wrong&topic=…&q=…`). */
export function filterFrom(params: URLSearchParams): PracticeFilter {
  const unit = Number(params.get("unit"));
  const kind = params.get("kind");
  const part = params.get("part");
  const status = params.get("status");
  return {
    unit: Number.isInteger(unit) && unit > 0 ? unit : null,
    topic: params.get("topic") || null,
    kind: kind && kind in KIND_LABEL ? (kind as DeskKind) : null,
    part: part && /^[ABCD]$/.test(part) ? (part as DeskPart) : null,
    status: status && ["new", "attempted", "wrong", "flagged"].includes(status) ? (status as PracticeStatus) : "all",
    query: params.get("q")?.trim() ?? "",
  };
}

/** The items a filter keeps, in the order they came. */
export function filterItems(items: DeskItem[], f: PracticeFilter, progress: Map<string, DeskProgress>): DeskItem[] {
  const q = f.query.toLowerCase();
  return items.filter((i) => {
    if (f.unit !== null && i.unit !== f.unit) return false;
    if (f.topic !== null && i.topic !== f.topic) return false;
    if (f.kind !== null && i.kind !== f.kind) return false;
    if (f.part !== null && i.part !== f.part) return false;
    if (q && !i.text.toLowerCase().includes(q) && !i.paper.toLowerCase().includes(q)) return false;
    const p = progress.get(i.key);
    switch (f.status) {
      case "new":
        return !p?.attempted_at;
      case "attempted":
        return !!p?.attempted_at;
      case "wrong":
        return p?.result === "wrong";
      case "flagged":
        return !!p?.flag;
      default:
        return true;
    }
  });
}

/** Practice coverage for a set of items: attempted, right among graded, keys and worked answers. */
export function coverage(items: DeskItem[], progress: Map<string, DeskProgress>) {
  let attempted = 0;
  let correct = 0;
  let graded = 0;
  let flagged = 0;
  for (const i of items) {
    const p = progress.get(i.key);
    if (p?.attempted_at) attempted++;
    if (p?.flag) flagged++;
    if (p?.result === "correct" || p?.result === "wrong") {
      graded++;
      if (p.result === "correct") correct++;
    }
  }
  const mcqs = items.filter((i) => i.mcq);
  return {
    total: items.length,
    attempted,
    correct,
    graded,
    flagged,
    mcqs: mcqs.length,
    keyed: mcqs.filter((i) => i.answer).length,
    written: items.length - mcqs.length,
    solved: items.filter((i) => !i.mcq && ownAnswer(i)).length,
    related: items.filter((i) => !i.mcq && i.solution && !ownAnswer(i)).length,
  };
}

/** The pages to draw in place for an answer, at most `max` of them: its first page through its last, or the first alone when the last isn't known. */
export function answerPages(solution: NonNullable<DeskItem["solution"]>, max = 6): { from: number; to: number } | null {
  if (!solution.page) return null;
  const to = solution.end && solution.end >= solution.page ? solution.end : solution.page;
  return { from: solution.page, to: Math.min(to, solution.page + max - 1) };
}

/** True when the item's solution answers this very question (a part cached before kinds existed counts). */
export function ownAnswer(item: Pick<DeskItem, "solution">): boolean {
  return !!item.solution && item.solution.kind !== "similar" && item.solution.kind !== "topic";
}

/** What the answer link says, by whose answer it is. */
export function answerLabel(solution: NonNullable<DeskItem["solution"]>): string {
  const page = solution.page ? `, page ${solution.page}` : "";
  const from = solution.from ? ` (${solution.from})` : "";
  switch (solution.kind) {
    case "repeat":
      return `Open the worked answer${from}${page}`;
    case "similar":
      return `Open the closest worked answer${from}${page}`;
    case "topic":
      return `Open the model answer for this topic${page}`;
    default:
      return `Open the worked answer${page}`;
  }
}

/** The line under a borrowed answer, so it isn't mistaken for this question's own. */
export function answerCaveat(solution: NonNullable<DeskItem["solution"]>): string | null {
  switch (solution.kind) {
    case "repeat":
      return "The same question, asked again and worked there.";
    case "similar":
      return "A close question on the same topic: its data or wording may differ.";
    case "topic":
      return "This explains the topic. It isn't this question's own answer.";
    default:
      return null;
  }
}

/** The topics the items cover, with names, by unit then first appearance. */
export function topicsOf(items: DeskItem[]): { topic: string; name: string; unit: number | null; count: number }[] {
  const out = new Map<string, { topic: string; name: string; unit: number | null; count: number }>();
  for (const i of items) {
    if (!i.topic) continue;
    const t = out.get(i.topic) ?? { topic: i.topic, name: i.topicName ?? i.topic, unit: i.unit, count: 0 };
    t.count++;
    out.set(i.topic, t);
  }
  return [...out.values()].sort((a, b) => (a.unit ?? 99) - (b.unit ?? 99));
}

/** A test's day for a countdown: its exact day once set, else its window's first day. */
export function testDay(t: Pick<DeskTest, "date" | "start">): string | null {
  return t.date ?? t.start;
}

/** Whole days from `today` to `day` (both YYYY-MM-DD). */
export function daysUntil(day: string, today: string): number {
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** "today", "tomorrow", "in 5 days", "3 days ago". */
export function countdown(day: string, today: string): string {
  const n = daysUntil(day, today);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** Every test of the shown courses, soonest first, undated last. */
export function upcomingTests(courses: DeskIndexCourse[], today: string) {
  const all = courses.flatMap((c) =>
    c.tests.map((t) => ({ course: c, test: t, day: testDay(t), last: t.end ?? t.date ?? t.start }))
  );
  return all
    .filter((x) => !x.last || x.last >= today)
    .sort((a, b) => (a.day ?? "9999").localeCompare(b.day ?? "9999") || a.course.key.localeCompare(b.course.key));
}

/** Windows that touch the month `ym` ("2027-01"), with the days of it they cover. */
export function windowsInMonth(windows: DeskWindow[], ym: string) {
  const first = `${ym}-01`;
  const last = `${ym}-31`;
  return windows.filter((w) => w.start <= last && w.end >= first);
}

/** True when `day` is inside a window. */
export function inWindow(w: Pick<DeskWindow, "start" | "end">, day: string): boolean {
  return w.start <= day && day <= w.end;
}

/** The prompt for Claude: the question and what it needs to answer it from the study folder. */
export function askPrompt(course: Pick<DeskCourse, "key" | "name" | "folder">, item: DeskItem, question: string): string {
  const lines = [
    `Course: ${course.name} (${course.key})${course.folder ? `, folder ${course.folder}` : ""}`,
    `Question (${item.paper}, ${item.slot}, ${item.marks ?? "?"} marks): ${item.text}`,
  ];
  if (item.options.length) lines.push(`Options: ${item.options.map((o, i) => `${LETTERS[i]}. ${o}`).join(" | ")}`);
  if (item.file) lines.push(`Paper: ${item.file}${item.page ? `, page ${item.page}` : ""}`);
  if (item.solution) lines.push(`${ownAnswer(item) ? "Worked answer" : "Related answer"}: ${item.solution.file}${item.solution.page ? `, page ${item.solution.page}` : ""}`);
  lines.push("", question.trim() || "Write an exam-ready answer.");
  return lines.join("\n");
}

/** Claude on the web with the prompt filled in, for when the Mac is away. */
export function claudeUrl(prompt: string): string {
  return `https://claude.ai/new?q=${encodeURIComponent(prompt.slice(0, 6000))}`;
}
