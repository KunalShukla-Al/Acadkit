/** The study material tools: search inside files, the files themselves, the syllabus, past papers and Classroom's posts. */
import { topicKey, visibleCourses, type DeskCourse, type DeskIndex, type DeskIndexCourse, type DeskItem, type DeskProgress } from "../../../packages/core/src/desk.ts";
import { squashCode } from "../../../packages/core/src/runup.ts";
import { FILE_KINDS, pyqLabel, type StudyFile, type StudyManifest } from "../../../packages/core/src/studyFile.ts";
import { ToolError, type Args } from "./args.ts";
import { names } from "./college.ts";
import { LINK_SECONDS, type Passage, type Reader } from "./reader.ts";
import type { Context, Tool } from "./tools.ts";

/** Files one search can name (match_study_chunks_in). */
const MAX_KEYS = 500;
/** Reciprocal rank fusion's constant: how little the order at the very top counts. */
const RRF = 60;
/** How long a search by meaning may take before the words answer alone: a cold start loads the model first. */
export const MODEL_WAIT_MS = 8000;
/** The longest text two neighbouring passages repeat (scripts/study-index/chunk.mjs). */
const MAX_OVERLAP = 400;

const COURSE = { type: "string", description: 'The subject, by code ("21CSC204J"), short name ("DAA") or name.' } as const;

const manifest = async (reader: Reader) => (await reader.file<StudyManifest>("manifest.json"))?.files ?? [];
const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const describe = (f: StudyFile) => ({ path: f.path, code: f.subject_code ?? null, unit: f.unit ?? null, kind: f.kind ?? "other", ...(pyqLabel(f) ? { note: pyqLabel(f) } : {}) });

async function courses(reader: Reader, today: string): Promise<DeskIndexCourse[]> {
  return visibleCourses((await reader.file<DeskIndex>("desk.json"))?.courses ?? [], today);
}

function pickCourse(all: DeskIndexCourse[], query: string): DeskIndexCourse {
  const found = all.find((c) => names(query, { code: c.code, short: c.key, name: c.name }));
  if (!found) throw new ToolError(`No course matches "${query}". There are ${all.map((c) => `${c.key} (${c.name})`).join(", ") || "none synced yet"}.`);
  return found;
}

async function openCourse(reader: Reader, today: string, query: string): Promise<DeskCourse> {
  const entry = pickCourse(await courses(reader, today), query);
  const course = await reader.file<DeskCourse>(entry.file);
  if (!course) throw new ToolError(`${entry.name}'s material is being updated. Try again in a few minutes.`);
  return course;
}

/** A subject's files: tagged with its code, which its name or short name finds through the Desk. */
async function filesOf(reader: Reader, today: string, files: StudyFile[], query: string | undefined): Promise<StudyFile[]> {
  if (!query) return files;
  const direct = files.filter((f) => squashCode(f.subject_code) === squashCode(query));
  if (direct.length) return direct;
  const code = squashCode(pickCourse(await courses(reader, today), query).code);
  return files.filter((f) => squashCode(f.subject_code) === code);
}

/** Two rankings as one: a passage high in either comes first, one in both before that. */
export function fuse(lists: Passage[][], limit: number): Passage[] {
  const scored = new Map<string, { p: Passage; score: number }>();
  for (const list of lists) {
    list.forEach((p, i) => {
      const id = `${p.file_key}#${p.chunk_index}`;
      const hit = scored.get(id) ?? { p, score: 0 };
      hit.score += 1 / (RRF + i);
      scored.set(id, hit);
    });
  }
  return [...scored.values()].sort((a, b) => b.score - a.score).slice(0, limit).map((h) => h.p);
}

/** The passages closest in meaning, or none when the model is down or too slow. */
async function meant(nearest: Promise<Passage[]>): Promise<Passage[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the search model took too long")), MODEL_WAIT_MS);
  });
  try {
    return await Promise.race([nearest, late]);
  } catch (err) {
    console.error(err);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function search(args: Args, { reader, day }: Context) {
  const query = args.query as string;
  const limit = (args.limit as number | undefined) ?? 8;
  const all = await manifest(reader);
  const scope = await filesOf(reader, day, all, args.subject as string | undefined);
  const byKey = new Map(scope.map((f) => [f.key, f]));
  const keys = args.subject ? [...byKey.keys()].slice(0, MAX_KEYS) : undefined;
  const [near, worded] = await Promise.all([meant(reader.nearest(query, 30, keys)), reader.worded(query, 50)]);
  const inScope = (p: Passage) => byKey.has(p.file_key);
  return {
    results: fuse([near.filter(inScope), worded.filter(inScope)], limit).map((p) => ({ ...describe(byKey.get(p.file_key)!), page: p.page, passage: p.content })),
  };
}

async function listFiles(args: Args, { reader, day }: Context) {
  const limit = (args.limit as number | undefined) ?? 50;
  const name = (args.name as string | undefined)?.toLowerCase();
  const found = (await filesOf(reader, day, await manifest(reader), args.subject as string | undefined)).filter(
    (f) => (args.unit === undefined || f.unit === args.unit) && (!args.kind || (f.kind ?? "other") === args.kind) && (!name || f.path.toLowerCase().includes(name))
  );
  return {
    total: found.length,
    files: found.slice(0, limit).map((f) => ({ ...describe(f), size_kb: Math.ceil(f.size / 1024) })),
    ...(found.length > limit ? { note: `Only the first ${limit} are listed. Narrow it by subject, unit, kind or name.` } : {}),
  };
}

function findFile(files: StudyFile[], query: string): StudyFile {
  const exact = files.find((f) => f.path === query);
  if (exact) return exact;
  const q = query.toLowerCase();
  const close = files.filter((f) => f.path.toLowerCase().includes(q));
  const named = close.filter((f) => baseName(f.path).toLowerCase() === baseName(q));
  if (named.length === 1) return named[0];
  if (close.length === 1) return close[0];
  throw new ToolError(
    close.length ? `"${query}" matches ${close.length} files. Give one full path: ${close.slice(0, 5).map((f) => f.path).join(" | ")}` : `No file matches "${query}". list_files shows the paths.`
  );
}

/** Passages as running text: each one after the first without what it repeats of the one before. */
export function join(parts: string[]): string {
  return parts.reduce((text, part) => {
    if (!text) return part;
    for (let n = Math.min(MAX_OVERLAP, text.length, part.length); n > 10; n--) {
      if (text.endsWith(part.slice(0, n))) return text + part.slice(n);
    }
    return `${text}\n${part}`;
  }, "");
}

async function readFile(args: Args, { reader }: Context) {
  const file = findFile(await manifest(reader), args.path as string);
  const from = (args.page as number | undefined) ?? 1;
  const to = from + ((args.pages as number | undefined) ?? 5) - 1;
  const [{ passages, lastPage }, link] = await Promise.all([reader.passages(file.key, from, to), reader.link(file.key, baseName(file.path))]);
  const pages = [...new Set(passages.map((p) => p.page!))].map((page) => ({ page, text: join(passages.filter((p) => p.page === page).map((p) => p.content)) }));
  return {
    ...describe(file),
    last_page_with_text: lastPage,
    pages,
    ...(lastPage > to ? { next_page: to + 1 } : {}),
    ...(pages.length ? {} : { note: lastPage ? "These pages have no readable text." : "This file has no readable text. Open the original instead." }),
    original: link,
    original_expires_in_minutes: link ? LINK_SECONDS / 60 : null,
  };
}

async function syllabus(args: Args, { reader, day }: Context) {
  const [course, progress, ticks] = await Promise.all([
    openCourse(reader, day, args.subject as string),
    reader.rows<DeskProgress>("desk_progress"),
    reader.rows<{ course_code: string; unit: number; topic: string }>("syllabus_progress"),
  ]);
  const status = new Map(progress.map((p) => [p.item_key, p.status]));
  const ticked = new Set(ticks.filter((t) => squashCode(t.course_code) === squashCode(course.code)).map((t) => `${t.unit}|${t.topic}`));
  return {
    code: course.code,
    name: course.name,
    units: course.units
      .filter((u) => args.unit === undefined || u.n === args.unit)
      .map((u) => ({
        unit: u.n,
        title: u.title,
        topics: u.topics.map((t) => ({
          topic: t.title,
          status: ticked.has(`${u.n}|${t.title}`) ? "done" : (status.get(topicKey(course.key, u.n, t.n)) ?? "new"),
          videos: t.videos.map((v) => ({ title: v.title, teacher: v.teacher, minutes: v.secs ? Math.round(v.secs / 60) : null, url: `https://youtu.be/${v.id}` })),
        })),
        notes: u.notes.map((n) => n.path),
      })),
  };
}

async function priorities(args: Args, { reader, day }: Context) {
  const course = await openCourse(reader, day, args.subject as string);
  const test = args.test as string | undefined;
  const chosen = course.tests.filter((t) => !test || squashCode(t.id) === squashCode(test) || squashCode(t.name) === squashCode(test));
  if (test && !chosen.length) throw new ToolError(`${course.name} has no test "${test}". It has ${course.tests.map((t) => t.name).join(", ")}.`);
  return {
    code: course.code,
    name: course.name,
    tests: chosen.map((t) => ({
      test: t.name,
      when: t.date ?? t.when,
      units: t.units,
      past_papers_studied: t.papers,
      weight: t.weight,
      note: t.note,
      topics: t.rows.map((r) => ({ topic: r.name, unit: r.unit, likelihood: r.tier, asked_in: `${r.seen} of ${r.of} papers`, expected_marks: round(r.exp) })),
    })),
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

/** The course's own papers before another syllabus's, then what repeats most, then the newest. */
const KIND_ORDER: Record<DeskItem["kind"], number> = { ct: 0, end: 0, sister: 1, old: 2 };
const byWorth = (a: DeskItem, b: DeskItem) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.repeats - a.repeats || (b.date ?? "").localeCompare(a.date ?? "") || a.key.localeCompare(b.key);

async function questions(args: Args, { reader, day }: Context) {
  const [course, progress] = await Promise.all([openCourse(reader, day, args.subject as string), reader.rows<DeskProgress>("desk_progress")]);
  const mine = new Map(progress.map((p) => [p.item_key, p]));
  const topic = (args.topic as string | undefined)?.toLowerCase();
  const limit = (args.limit as number | undefined) ?? 15;
  const skip = (args.skip as number | undefined) ?? 0;
  const found = course.items
    .filter(
      (i) =>
        (args.unit === undefined || i.unit === args.unit) &&
        (!args.exam || i.kind === (args.exam === "class_test" ? "ct" : "end")) &&
        (args.marks === undefined || i.marks === args.marks) &&
        (!topic || `${i.topicName ?? ""} ${i.text}`.toLowerCase().includes(topic))
    )
    .sort(byWorth);
  return {
    code: course.code,
    total: found.length,
    questions: found.slice(skip, skip + limit).map((i) => ({
      question: i.text,
      options: i.options.length ? i.options.map((o, n) => `${"ABCDEF"[n]}. ${o}`) : undefined,
      answer: i.answer,
      explanation: i.note,
      marks: i.marks,
      paper: i.paper,
      number: i.slot,
      unit: i.unit,
      topic: i.topicName,
      times_asked: i.repeats,
      file: i.file,
      page: i.page,
      solution: i.solution ? { file: i.solution.file, page: i.solution.page, kind: i.solution.kind } : null,
      my_result: mine.get(i.key)?.result ?? null,
      flagged: mine.get(i.key)?.flag ?? false,
    })),
    ...(found.length > skip + limit ? { next_skip: skip + limit } : {}),
  };
}

interface Post {
  subject_code: string | null;
  class_name: string | null;
  title: string;
  link: string | null;
  posted_at: string;
}

async function posts(args: Args, { reader }: Context) {
  const all = await reader.rows<Post>("classroom_posts");
  return {
    posts: all
      .sort((a, b) => b.posted_at.localeCompare(a.posted_at))
      .slice(0, (args.limit as number | undefined) ?? 20)
      .map((p) => ({ title: p.title, code: p.subject_code, class: p.class_name, posted: p.posted_at, link: p.link })),
  };
}

export const studyTools: Tool[] = [
  {
    name: "search_notes",
    title: "Search my study material",
    description: "Search inside every note, slide, book and past paper, by meaning and by words. Returns passages with their file and page. Use it before answering a question about a course, and name the file and page the answer came from.",
    params: {
      query: { type: "string", description: "What to look for, as a question or a few words.", required: true },
      subject: { ...COURSE, description: `${COURSE.description} Leave it out to search everything.` },
      limit: { type: "integer", description: "How many passages. 8 when left out.", min: 1, max: 20 },
    },
    run: search,
  },
  {
    name: "list_files",
    title: "List study files",
    description: "The study folder's files, by subject, unit, kind or part of the name.",
    params: {
      subject: { ...COURSE, description: `${COURSE.description} Leave it out for every subject.` },
      unit: { type: "integer", description: "The syllabus unit.", min: 1, max: 10 },
      kind: { type: "string", description: "The kind of file. pyq is a past paper; solved is one with its answers.", enum: FILE_KINDS.map((k) => k.kind) },
      name: { type: "string", description: "Part of the file's name or folder." },
      limit: { type: "integer", description: "How many files. 50 when left out.", min: 1, max: 200 },
    },
    run: listFiles,
  },
  {
    name: "read_file",
    title: "Read a study file",
    description: "A study file's text, page by page, with a short-lived link to the original. Equations and figures can be missing from the text, so use the original for those.",
    params: {
      path: { type: "string", description: "The file's path, as list_files or search_notes gives it.", required: true },
      page: { type: "integer", description: "The first page. 1 when left out.", min: 1, max: 5000 },
      pages: { type: "integer", description: "How many pages. 5 when left out.", min: 1, max: 20 },
    },
    run: readFile,
  },
  {
    name: "syllabus",
    title: "Syllabus and progress",
    description: "A course's units and topics, which topics are done, the lecture video for each, and the unit's notes.",
    params: { subject: { ...COURSE, required: true }, unit: { type: "integer", description: "One unit. Leave it out for all.", min: 1, max: 10 } },
    run: syllabus,
  },
  {
    name: "exam_priorities",
    title: "What each test is likely to ask",
    description: "For each test of a course, the topics past papers ask most, how likely each is, and the marks it usually carries.",
    params: { subject: { ...COURSE, required: true }, test: { type: "string", description: 'One test, such as "FT-I" or "End-sem". Leave it out for all.' } },
    run: priorities,
  },
  {
    name: "past_questions",
    title: "Past-paper questions",
    description: "Questions from a course's past papers with their answers where known, most repeated first, and how practice on each went.",
    params: {
      subject: { ...COURSE, required: true },
      unit: { type: "integer", description: "One unit.", min: 1, max: 10 },
      topic: { type: "string", description: "Words of the topic or the question." },
      exam: { type: "string", description: "Only class tests or only end-sems.", enum: ["class_test", "end_sem"] },
      marks: { type: "integer", description: "Only questions worth this many marks.", min: 1, max: 100 },
      limit: { type: "integer", description: "How many questions. 15 when left out.", min: 1, max: 40 },
      skip: { type: "integer", description: "How many to pass over, for the next page.", min: 0, max: 5000 },
    },
    run: questions,
  },
  {
    name: "classroom_posts",
    title: "Google Classroom posts",
    description: "Material posted in Google Classroom, newest first, with a link to each post.",
    params: { limit: { type: "integer", description: "How many posts. 20 when left out.", min: 1, max: 100 } },
    run: posts,
  },
];
