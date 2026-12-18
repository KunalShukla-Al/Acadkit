import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readArgs } from "./args.ts";
import { fakeReader, NOTES, PASSAGES } from "./fake.ts";
import { fuse, join, MODEL_WAIT_MS } from "./study.ts";
import { call, toolsFor } from "./tools.ts";

// Wednesday 7 Oct 2026 is Day Order 3.
async function ask(name: string, args: Record<string, unknown> = {}, reader = fakeReader()) {
  const tool = toolsFor(true).find((t) => t.name === name)!;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each test reads its own tool's shape
  return (await call(tool, args, { reader, day: "2026-10-07", time: "07:30" })) as any;
}

describe("the day", () => {
  it("today: classes with what can be skipped, the plan, and what was left undone", async () => {
    const t = await ask("today");
    expect(t).toMatchObject({ date: "2026-10-07", dayOrder: 3, time_now: "07:30" });
    expect(t.summary).toBe("Day Order 3: 2 classes from 8:00 AM, the first OS in TP301. Don't miss DSA.");
    expect(t.classes.map((c: { short: string; canSkip: number }) => [c.short, c.canSkip])).toEqual([["OS", 3], ["DSA", 0]]);
    expect(t.study_plan.tasks).toMatchObject([{ task: "Read paging", minutes: 45, done: false, files: [{ path: NOTES.path, page: 4 }] }]);
    // The ticked task from the day before stays behind.
    expect(t.study_plan.left_from_earlier_days.map((x: { task: string }) => x.task)).toEqual(["Read deadlocks"]);
  });

  it("another day leaves out what only today can say", async () => {
    const t = await ask("today", { date: "2026-10-06" });
    expect(t).not.toHaveProperty("summary");
    expect(t.study_plan).not.toHaveProperty("left_from_earlier_days");
    expect(t.study_plan.tasks.map((x: { done: boolean }) => x.done)).toEqual([false, true]);
  });

  it("timetable: each Day Order's classes, and the class days ahead", async () => {
    const t = await ask("timetable");
    expect(t.day_orders).toMatchObject([{ day_order: 3, classes: [{ short: "OS", start: "08:00", room: "TP301" }, { short: "DSA" }] }]);
    expect(t.next_class_days[0]).toEqual({ date: "2026-10-07", day_order: 3 });
  });

  it("tests_and_deadlines: pending ones only, with the plan's tests and the college's windows", async () => {
    const t = await ask("tests_and_deadlines");
    expect(t.deadlines).toMatchObject([{ title: "OS Lab record", code: "21CSC202J", date: "2026-10-09", time: "17:00", in_days: 2, overdue: false }]);
    expect(t.planned_tests).toMatchObject([{ title: "OS FT-II", date: "2026-10-20", units: [2, 3] }]);
    expect(t.college_windows).toEqual([{ label: "FT-II window", start: "2026-10-19", end: "2026-10-24" }]);
    expect((await ask("tests_and_deadlines", { days: 1 })).planned_tests).toEqual([]);
  });

  it("study_plan: the days that hold something", async () => {
    const t = await ask("study_plan", { date: "2026-10-06", days: 5 });
    expect(t.days.map((d: { date: string }) => d.date)).toEqual(["2026-10-06", "2026-10-07"]);
  });
});

describe("attendance and marks", () => {
  it("attendance: the same numbers as the app, by subject", async () => {
    const t = await ask("attendance");
    expect(t.subjects).toMatchObject([
      { short: "OS", percentage: 80, attended: 40, held: 50, minimum: 75, can_skip_now: 3, must_attend_in_a_row: 0 },
      { short: "DSA", percentage: 75, can_skip_now: 0 },
    ]);
    expect(t.subjects[0].last_absences).toHaveLength(10);
  });

  it("before the first class, says nothing about skipping rather than none", async () => {
    const first = fakeReader({ empty: "attendance" });
    expect((await ask("attendance", {}, first)).subjects[0]).toMatchObject({ percentage: null, held: 0, can_skip_now: null });
    expect((await ask("today", {}, first)).classes[0]).toMatchObject({ attendance: null, canSkip: null, mustAttend: false });
  });

  it("finds a subject by its code, its short name or its name, and says what there is when it can't", async () => {
    for (const subject of ["21csc 202j", "os", "operating"]) expect((await ask("attendance", { subject })).subjects.map((s: { short: string }) => s.short)).toEqual(["OS"]);
    await expect(ask("attendance", { subject: "Physics" })).rejects.toThrow(/No subject matches "Physics".*OS \(21CSC202J\)/);
  });

  it("marks: what's in, the target, and what each test left needs", async () => {
    const [os] = (await ask("marks", { subject: "OS" })).subjects;
    expect(os).toMatchObject({ marks: [{ test: "FT-I", scored: 12, out_of: 15, from_portal: true }], scored_so_far_of_100: 12 });
    expect(os.what_is_left.length).toBeGreaterThan(0);
    expect(os.what_is_left.every((c: { need_for_target: unknown }) => typeof c.need_for_target === "number")).toBe(true);
  });

  it("past_results: semesters in order, and the CGPA over them", async () => {
    const t = await ask("past_results");
    expect(t.cgpa).toBe(7.5);
    expect(t.semesters.map((s: { semester: string }) => s.semester)).toEqual(["Semester 1", "Semester 2"]);
    expect(t.semesters[0].subjects[0]).toMatchObject({ grade: "A", attendance: 88.9, official: true });
  });
});

describe("study material", () => {
  it("search_notes: passages with their file and page, inside one subject when asked", async () => {
    const all = await ask("search_notes", { query: "scheduling" });
    expect(new Set(all.results.map((r: { code: string }) => r.code))).toEqual(new Set(["21CSC202J", "21CSC201J"]));
    const os = await ask("search_notes", { query: "scheduling", subject: "OS" });
    expect(os.results.every((r: { path: string }) => r.path === NOTES.path)).toBe(true);
    expect(os.results[0]).toHaveProperty("page");
  });

  describe("search_notes without the model", () => {
    beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it("finds by words when it's down", async () => {
      const t = await ask("search_notes", { query: "starve" }, fakeReader({ model: false }));
      expect(t.results).toMatchObject([{ path: NOTES.path, page: 2 }]);
    });

    it("stops waiting for one that's still loading", async () => {
      vi.useFakeTimers();
      const answer = ask("search_notes", { query: "starve" }, { ...fakeReader(), nearest: () => new Promise(() => {}) });
      await vi.advanceTimersByTimeAsync(MODEL_WAIT_MS);
      expect((await answer).results).toHaveLength(1);
    });
  });

  it("list_files: by subject, kind and name, saying when a paper is another syllabus's", async () => {
    expect((await ask("list_files")).total).toBe(3);
    expect((await ask("list_files", { subject: "Operating Systems", kind: "pyq" })).files).toMatchObject([{ kind: "pyq", note: "old syllabus" }]);
    expect(await ask("list_files", { name: "scheduling", limit: 1 })).toMatchObject({ total: 2, files: [{ path: NOTES.path }], note: expect.stringMatching(/first 1/) });
  });

  it("read_file: pages as running text, with where to go on and a link to the original", async () => {
    const t = await ask("read_file", { path: NOTES.path, pages: 1 });
    expect(t.pages).toEqual([{ page: 1, text: "Round robin gives each process a time quantum, and then preempts it. Shortest job first minimises waiting." }]);
    expect(t).toMatchObject({ last_page_with_text: 2, next_page: 2, original_expires_in_minutes: 10 });
    expect(t.original).toContain("download=Scheduling.pdf");
  });

  it("read_file: takes a part of the path, and asks which when it fits several", async () => {
    expect((await ask("read_file", { path: "unit_1/scheduling" })).path).toBe(NOTES.path);
    await expect(ask("read_file", { path: "Scheduling.pdf" })).rejects.toThrow(/matches 2 files/);
    await expect(ask("read_file", { path: "nothing" })).rejects.toThrow(/No file matches/);
  });

  it("syllabus: topics with their status from either kind of tick", async () => {
    const t = await ask("syllabus", { subject: "OS" });
    expect(t.units[0].topics).toMatchObject([
      { topic: "Scheduling", status: "learning", videos: [{ minutes: 21, url: "https://youtu.be/abcdefghijk" }] },
      { topic: "Threads", status: "done" },
    ]);
  });

  it("exam_priorities: one test's topics, or which tests there are", async () => {
    expect((await ask("exam_priorities", { subject: "OS", test: "ft-ii" })).tests[0].topics).toEqual([{ topic: "Deadlocks", unit: 3, likelihood: "near-certain", asked_in: "5 of 6 papers", expected_marks: 7.8 }]);
    await expect(ask("exam_priorities", { subject: "OS", test: "FT-IX" })).rejects.toThrow(/It has FT-II/);
  });

  it("past_questions: the course's own first, most repeated first, with my result", async () => {
    const t = await ask("past_questions", { subject: "OS" });
    expect(t.questions.map((q: { times_asked: number }) => q.times_asked)).toEqual([5, 3, 1, 9]);
    expect(t.questions[0]).toMatchObject({ options: ["A. FCFS", "B. SJF"], answer: "B", my_result: "wrong", flagged: true });
    expect((await ask("past_questions", { subject: "OS", topic: "deadlock", exam: "class_test" })).total).toBe(1);
    expect(await ask("past_questions", { subject: "OS", limit: 2 })).toMatchObject({ total: 4, next_skip: 2 });
  });

  it("classroom_posts: newest first", async () => {
    expect((await ask("classroom_posts")).posts).toMatchObject([{ title: "Unit 2 slides", code: "21CSC202J" }]);
  });

  it("joins neighbours without repeating their overlap, and ranks what both searches found first", () => {
    expect(join(["one two three four five", "three four five six"])).toBe("one two three four five six");
    expect(join(["alpha", "beta"])).toBe("alpha\nbeta");
    const [a, b, c] = PASSAGES;
    expect(fuse([[a, b], [c, b]], 3)[0]).toBe(b);
  });
});

describe("money", () => {
  it("this month with the budget, another month without it, and no month ahead", async () => {
    expect(await ask("money")).toMatchObject({ month: "2026-10", spent: "₹250", budget: "₹5,000", left: "₹4,750", payments: [{ to_or_from: "A Cafe", category: "Food out" }] });
    const september = await ask("money", { month: "2026-09" });
    expect(september).toMatchObject({ spent: "₹100", payments_in_all: 1 });
    expect(september).not.toHaveProperty("budget");
    await expect(ask("money", { month: "2026-11" })).rejects.toThrow(/hasn't started/);
  });
});

describe("arguments", () => {
  const params = { n: { type: "integer", description: "a number", min: 1, max: 5 }, day: { type: "date", description: "a day" }, q: { type: "string", description: "the words", required: true } } as const;

  it("takes numbers as text, keeps them in range, and ignores what the tool doesn't take", () => {
    expect(readArgs(params, { q: " hi ", n: "9", other: 1 })).toEqual({ q: "hi", n: 5 });
  });

  it("refuses what's missing or malformed, saying what it wants", () => {
    expect(() => readArgs(params, {})).toThrow('"q" is needed: the words');
    expect(() => readArgs(params, { q: "x", n: "two" })).toThrow("whole number");
    expect(() => readArgs(params, { q: "x", day: "2026-02-31" })).toThrow("a date like");
    expect(() => readArgs(params, { q: 4 })).toThrow("must be text");
  });
});
