/**
 * The Desk's data (docs/desk.md): an index of courses, one part per course
 * (scripts/lib/desk.mjs), and what's done with each item (desk_progress,
 * migration 065), for the app (src/lib/desk.ts) and the assistant connector
 * (supabase/functions/connect).
 */

export type DeskKind = "ct" | "end" | "sister" | "old";
export type DeskPart = "A" | "B" | "C" | "D";
export type DeskStatus = "new" | "learning" | "done" | "revise";
export type DeskResult = "correct" | "wrong" | "unreviewed";
/** Whose answer a solution is: this question's, the same question's elsewhere, the closest on its topic, or the topic's model answer. */
export type DeskAnswerKind = "worked" | "repeat" | "similar" | "topic";

export interface DeskFile {
  path: string;
  name: string;
  kind?: string;
  when?: string;
}

export interface DeskItem {
  key: string;
  unit: number | null;
  topic: string | null;
  topicName: string | null;
  kind: DeskKind;
  paper: string;
  slot: string;
  part: DeskPart;
  marks: number | null;
  mcq: boolean;
  text: string;
  options: string[];
  answer: string | null;
  note: string | null;
  file: string | null;
  page: number | null;
  date: string | null;
  repeats: number;
  /** `end` is the answer's last page (absent in a part synced before it existed). */
  solution: { file: string; page: number | null; end?: number | null; kind: DeskAnswerKind; from: string | null } | null;
}

export interface DeskTestRow {
  topic: string;
  name: string;
  unit: number | null;
  seen: number;
  of: number;
  exp: number;
  tier: string;
}

export interface DeskTest {
  id: string;
  name: string;
  when: string | null;
  units: number[];
  note: string | null;
  papers: number | null;
  mcqOnly: boolean;
  rows: DeskTestRow[];
  steps: { topic: string; name: string; share: number; full: number }[];
  start: string | null;
  end: string | null;
  date: string | null;
  weight: number | null;
  provisional: boolean;
}

export interface DeskUnitQuestion {
  text: string;
  marks: number | null;
  mcq: boolean;
  kind: DeskKind;
  src: string[];
  papers: number;
}

export interface DeskUnitTopic {
  topic: string;
  name: string;
  ct: number;
  end: number;
  ofCt: number;
  ofEnd: number;
  perPaper: number;
  questions: DeskUnitQuestion[];
}

export interface DeskVideo {
  id: string;
  title: string | null;
  teacher: string | null;
  secs: number | null;
  layer: string | null;
}

export interface DeskUnit {
  n: number;
  title: string | null;
  topics: { n: number | null; title: string; videos: DeskVideo[] }[];
  pyq: DeskUnitTopic[];
  questions: number;
  ctQuestions: number;
  notes: DeskFile[];
}

export interface DeskCourse {
  key: string;
  code: string | null;
  name: string;
  folder: string | null;
  semester: string | null;
  elective: string | null;
  credits: number | null;
  showUntil: string | null;
  reports: { predict?: string; repeats?: string; masterList?: string };
  floor: number | null;
  endsems: number | null;
  askedBefore: number | null;
  backtest: { count?: number; recent?: number; all?: number; random?: number } | null;
  tests: DeskTest[];
  lockin: { slot: string; unit: number | null; chain: { names: string[]; count: number }[] }[];
  units: DeskUnit[];
  notes: DeskFile[];
  papers: DeskFile[];
  items: DeskItem[];
}

export interface DeskIndexTest {
  id: string;
  name: string;
  units: number[];
  start: string | null;
  end: string | null;
  date: string | null;
  weight: number | null;
  provisional: boolean;
}

export interface DeskIndexCourse {
  key: string;
  code: string | null;
  name: string;
  semester: string | null;
  showUntil: string | null;
  items: number;
  keyed: number;
  solved: number;
  tests: DeskIndexTest[];
  file: string;
}

export interface DeskWindow {
  key: string;
  label: string;
  start: string;
  end: string;
  semester: string | null;
}

export interface DeskIndex {
  version: 1;
  built: string | null;
  windows: DeskWindow[];
  courses: DeskIndexCourse[];
}

export interface DeskProgress {
  item_key: string;
  status: DeskStatus | null;
  flag: boolean;
  pick: string | null;
  attempted_at: string | null;
  result: DeskResult | null;
  note: string | null;
  updated_at: string;
}

/** Progress keys for a syllabus topic ("topic:PS:1.2") and a lecture video ("video:<YouTube id>"). */
export const topicKey = (course: string, unit: number, topic: number | null) => `topic:${course}:${unit}.${topic ?? 0}`;
export const videoKey = (id: string) => `video:${id}`;

/** The courses still shown on `today`: a course with `showUntil` goes the day after it. */
export function visibleCourses<T extends { showUntil: string | null }>(courses: T[], today: string): T[] {
  return courses.filter((c) => !c.showUntil || today <= c.showUntil);
}
