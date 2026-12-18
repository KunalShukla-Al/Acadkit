/** One invented account for the connector's tests, in the shapes the database and the sync keep. */
import type { DeskCourse, DeskIndex, DeskItem } from "../../../packages/core/src/desk.ts";
import type { RunupIndex } from "../../../packages/core/src/runup.ts";
import type { StudyFile } from "../../../packages/core/src/studyFile.ts";
import type { Passage, Reader, Table } from "./reader.ts";

const subject = (id: string, code: string, name: string) => ({ id, device_id: "1234", code, name, credits: 4, type: "theory", faculty: null, color_hex: "#000" });

const classes = (subject_id: string, present: number, total: number) =>
  Array.from({ length: total }, (_, i) => ({
    id: `${subject_id}-${i}`,
    subject_id,
    date: `2026-08-${String(1 + (i % 28)).padStart(2, "0")}`,
    start_time: "08:00:00",
    end_time: "08:50:00",
    status: i < present ? "present" : "absent",
  }));

const slot = (subject_id: string, day_order: number, start: string, end: string, room: string) => ({ id: `${subject_id}-${day_order}-${start}`, subject_id, day_order, start_time: `${start}:00`, end_time: `${end}:00`, room });

const payment = (id: string, date: string, amount_paise: number, party: string, category: string) => ({
  id, key: id, account: "savings", direction: "out", kind: "upi", date, amount_paise, party, category, monthly: null, one_off: null, reverses: null, settles: null,
});

const item = (key: string, extra: Partial<DeskItem>): DeskItem => ({
  key, unit: 1, topic: "os_sched", topicName: "CPU scheduling", kind: "end", paper: "End-sem May 2025", slot: "B21", part: "B", marks: 8, mcq: false, text: "Compare FCFS and SJF.", options: [], answer: null, note: null, file: "Operating_Systems/07_PYQs/May_2025.pdf", page: 2, date: "2025-05-20", repeats: 3, solution: null, ...extra,
});

export const NOTES: StudyFile = { path: "Operating_Systems/02_Notes/Unit_1/Scheduling.pdf", size: 204_800, mtime: 0, key: "1234/blobs/aaa.pdf", subject_code: "21CSC202J", unit: 1, kind: "notes" };
const PAPER: StudyFile = { path: "Operating_Systems/07_PYQs/May_2025.pdf", size: 1024, mtime: 0, key: "1234/blobs/bbb.pdf", subject_code: "21CSC202J", unit: null, kind: "pyq", pyq: { status: "old" } };
const OTHER: StudyFile = { path: "Data_Structures/02_Notes/Scheduling.pdf", size: 1024, mtime: 0, key: "1234/blobs/ccc.pdf", subject_code: "21CSC201J", unit: 2, kind: "notes" };

const runup: RunupIndex = {
  version: 2,
  generatedAt: 0,
  title: "Run-up",
  start: "2026-10-01",
  end: "2026-11-30",
  months: ["runup/2026-10-abc.json"],
  events: [
    { id: "os-ft2", subject_code: "21CSC202J", title: "OS FT-II", kind: "test", date: "2026-10-20", when: null, target: { score: 20, max: 25, note: null }, weight: "15%", format: "MCQ and long answers", units: [2, 3], portion: ["Deadlocks"], scoring: [], prepare: [], analysis: null, pyqCount: 0, pyqsFile: null, files: [] },
  ],
};

const course: DeskCourse = {
  key: "OS", code: "21CSC202J", name: "Operating Systems", folder: "Operating_Systems", semester: "Sem 3", elective: null, credits: 4, showUntil: null, reports: {}, floor: null, endsems: 5, askedBefore: null, backtest: null, lockin: [], notes: [], papers: [],
  tests: [{ id: "FT-II", name: "FT-II", when: "20 Oct", units: [2, 3], note: null, papers: 6, mcqOnly: false, rows: [{ topic: "os_dead", name: "Deadlocks", unit: 3, seen: 5, of: 6, exp: 7.84, tier: "near-certain" }], steps: [], start: null, end: null, date: "2026-10-20", weight: 15, provisional: false }],
  units: [{ n: 1, title: "Processes", topics: [{ n: 1, title: "Scheduling", videos: [{ id: "abcdefghijk", title: "CPU scheduling", teacher: "A Teacher", secs: 1230, layer: "learn" }] }, { n: 2, title: "Threads", videos: [] }], pyq: [], questions: 2, ctQuestions: 0, notes: [{ path: NOTES.path, name: "Scheduling" }] }],
  items: [
    item("OS/old/1", { kind: "old", repeats: 9, text: "An old syllabus question." }),
    item("OS/es/1", {}),
    item("OS/es/2", { repeats: 5, mcq: true, marks: 1, options: ["FCFS", "SJF"], answer: "B", text: "Which has the least average waiting time?" }),
    item("OS/ct/1", { kind: "ct", repeats: 1, unit: 2, topicName: "Deadlocks", text: "State the four conditions of a deadlock." }),
  ],
};

const desk: DeskIndex = {
  version: 1,
  built: "2026-10-01",
  windows: [{ key: "ft2", label: "FT-II window", start: "2026-10-19", end: "2026-10-24", semester: null }],
  courses: [{ key: "OS", code: "21CSC202J", name: "Operating Systems", semester: null, showUntil: null, items: 4, keyed: 1, solved: 0, tests: [], file: "desk/OS-abc.json" }],
};

const tables: Partial<Record<Table, unknown[]>> = {
  settings: [{ semester: 3, target_sgpa: 8.5, sem_start: "2026-07-21", sem_end: "2026-11-18", declared_holidays: [] }],
  subjects: [subject("os", "21CSC202J", "Operating Systems"), subject("dsa", "21CSC201J", "Data Structures and Algorithms")],
  timetable_slots: [slot("os", 3, "08:00", "08:50", "TP301"), slot("dsa", 3, "10:00", "10:50", "TP402")],
  // OS: 40 of 50 (80%, 3 to spare). DSA: 30 of 40 (75%, none).
  attendance: [...classes("os", 40, 50), ...classes("dsa", 30, 40)],
  marks: [{ id: "m1", subject_id: "os", component_type: "CT", label: "FT-I", marks_obtained: 12, max_marks: 15, is_external: false, source: "portal" }],
  deadlines: [
    { id: "d1", subject_id: "os", title: "Lab record", type: "lab", due_date: "2026-10-09T17:00:00+05:30", status: "pending", priority: "high" },
    { id: "d2", subject_id: null, title: "Done already", type: "other", due_date: "2026-10-09T17:00:00+05:30", status: "done", priority: "low" },
  ],
  semester_archives: [
    { id: "a2", label: "Semester 2", sgpa: 8, credits: 20, summary: [] },
    { id: "a1", label: "Semester 1", sgpa: 7, credits: 20, summary: [{ code: "21MAB101T", name: "Calculus", credits: 4, grade: "A", points: 8, total: 74, attendancePct: 88.88, color_hex: "#000", official: true }] },
  ],
  plan_ticks: [{ task_id: "t1" }],
  syllabus_progress: [{ course_code: "21CSC 202J", unit: 1, topic: "Threads" }],
  desk_progress: [{ item_key: "topic:OS:1.1", status: "learning", flag: false, result: null }, { item_key: "OS/es/2", status: null, flag: true, result: "wrong" }],
  classroom_posts: [{ subject_code: "21CSC202J", class_name: "OS", title: "Unit 2 slides", link: "https://classroom.google.com/c/A", posted_at: "2026-10-05T04:30:00Z" }],
  money_entries: [payment("p1", "2026-10-03", 25_000, "A Cafe", "Food out"), payment("p2", "2026-09-30", 10_000, "A Shop", "Shopping")],
  money_settings: [{ budget_paise: 500_000, card_in_use: false, goals: [] }],
};

const files: Record<string, unknown> = {
  "manifest.json": { version: 1, root: "SRM_Sem3", syncedAt: 0, files: [NOTES, PAPER, OTHER] },
  "runup.json": runup,
  "runup/2026-10-abc.json": {
    days: [
      { date: "2026-10-06", focus: "Deadlocks", tasks: [{ id: "t0", text: "Read deadlocks", subject_code: "21CSC202J", event: "os-ft2", minutes: 30, files: [] }, { id: "t1", text: "Ticked", subject_code: null, event: null, minutes: 10, files: [] }] },
      { date: "2026-10-07", focus: "Paging", tasks: [{ id: "t2", text: "Read paging", subject_code: "21CSC202J", event: "os-ft2", minutes: 45, files: [NOTES.path], pages: { [NOTES.path]: 4 } }] },
    ],
  },
  "desk.json": desk,
  "desk/OS-abc.json": course,
};

const passage = (file: StudyFile, chunk_index: number, page: number | null, content: string): Passage => ({ file_key: file.key, chunk_index, page, content });
export const PASSAGES = [
  passage(NOTES, 0, 1, "Round robin gives each process a time quantum, and then preempts it."),
  passage(NOTES, 1, 1, "and then preempts it. Shortest job first minimises waiting."),
  passage(NOTES, 2, 2, "Priority scheduling can starve a process."),
  passage(OTHER, 0, 1, "Scheduling with a heap."),
];

/** A reader over the account above. `broken` names a table whose read fails, `empty` one with no rows yet. */
export function fakeReader({ broken, empty, model = true }: { broken?: Table; empty?: Table; model?: boolean } = {}): Reader {
  return {
    async rows<T>(table: Table) {
      if (table === broken) throw new Error("a secret detail of the database");
      return structuredClone(table === empty ? [] : (tables[table] ?? [])) as T[];
    },
    file: async <T>(name: string) => (name in files ? (structuredClone(files[name]) as T) : null),
    async nearest(_query, limit, keys) {
      if (!model) throw new Error("no model");
      return PASSAGES.filter((p) => !keys || keys.includes(p.file_key)).slice(0, limit);
    },
    worded: async (query, limit) => PASSAGES.filter((p) => query.toLowerCase().split(/\W+/).some((w) => w.length > 3 && p.content.toLowerCase().includes(w))).slice(0, limit),
    async passages(key, from, to) {
      const mine = PASSAGES.filter((p) => p.file_key === key);
      return { passages: mine.filter((p) => p.page! >= from && p.page! <= to), lastPage: Math.max(0, ...mine.map((p) => p.page!)) };
    },
    link: async (key, name) => `https://x.supabase.co/signed/${key}?download=${name}`,
  };
}
