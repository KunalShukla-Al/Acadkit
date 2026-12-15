import { describe, expect, it } from "vitest";
import type { SubjectCheck } from "@acadkit/core/portalCheck";
import type { PortalSnapshot } from "@acadkit/core/types";
import {
  baselines,
  calendarHeadline,
  calendarLines,
  examsHeadline,
  examsLines,
  headline,
  resultsHeadline,
  resultsLines,
  marksHeadline,
  marksWorthSaying,
  portalPercentage,
  worthSaying,
  type PortalCalendar,
  type PortalCheckReport,
  type PortalExamCheck,
  type PortalExams,
  type PortalResultCheck,
  type PortalResults,
  type PortalCheckSubject,
  type PortalMarkCheck,
  type PortalMarks,
} from "./portalCheck";

const NOW = Date.parse("2027-01-12T18:10:00+05:30");

const subject = (state: SubjectCheck["state"], code = "21CS101T"): PortalCheckSubject => ({
  code,
  id: code,
  label: code,
  reading: { conducted: 20, absent: 2, percentage: 90 },
  check: { state } as SubjectCheck,
  said: state === "match" ? null : { title: `${code} ${state}`, body: "…" },
});

const report = (over: Partial<PortalCheckReport> = {}): PortalCheckReport => ({
  v: 1,
  at: "2027-01-12T18:02:00+05:30",
  mode: "shadow",
  outcome: "ok",
  note: null,
  subjects: [],
  unmatched: [],
  ...over,
});

describe("baselines", () => {
  const snapshots = [{ subject_code: "A" }] as PortalSnapshot[];

  it("builds on the portal's counts until the check is on", () => {
    expect(baselines(undefined, snapshots)).toBe(snapshots);
    expect(baselines("shadow", snapshots)).toBe(snapshots);
  });

  it("uses my marks alone with it on, as the same empty list each time", () => {
    expect(baselines("on", snapshots)).toEqual([]);
    expect(baselines("on", snapshots)).toBe(baselines("on", []));
  });
});

describe("headline", () => {
  it("leads with what needs me", () => {
    expect(headline(report({ outcome: "signed_out" }), NOW)).toEqual({
      tone: "bad",
      text: "Sign in to the portal again: on your Mac, open AcadKit Browser.",
    });
    expect(headline(report({ outcome: "failed", note: "couldn't find the attendance table" }), NOW).text).toBe(
      "The last check failed: couldn't find the attendance table"
    );
  });

  it("counts the subjects that differ, else says they match", () => {
    expect(headline(report({ subjects: [subject("mismatch"), subject("match", "B")] }), NOW)).toEqual({
      tone: "bad",
      text: "1 subject differs from the portal",
    });
    expect(headline(report({ subjects: [subject("od_pending")] }), NOW)).toEqual({ tone: "good", text: "Your marks match the portal" });
  });

  it("says when the Mac hasn't checked, or has stopped", () => {
    expect(headline(null, NOW).text).toMatch(/hasn't checked yet/);
    expect(headline(report({ at: "2027-01-11T13:00:00+05:30" }), NOW).text).toBe("The Mac hasn't checked for over a day.");
  });
});

describe("worthSaying", () => {
  it("lists mismatches first and leaves out a match", () => {
    const listed = worthSaying(report({ subjects: [subject("portal_kinder", "K"), subject("match", "M"), subject("mismatch", "X")] }));
    expect(listed.map((s) => s.code)).toEqual(["X", "K"]);
  });

  it("says nothing about subjects when the run didn't read the portal", () => {
    expect(worthSaying(report({ outcome: "signed_out", subjects: [subject("mismatch")] }))).toEqual([]);
  });
});

describe("portalPercentage", () => {
  it("takes the printed one, or works it out", () => {
    expect(portalPercentage(subject("match"))).toBe(90);
    expect(portalPercentage({ ...subject("match"), reading: { conducted: 8, absent: 2, percentage: null } })).toBe(75);
  });
});

describe("the marks card", () => {
  const check = (state: PortalMarkCheck["state"], over: Partial<PortalMarkCheck> = {}): PortalMarkCheck => ({
    label: "FJ-II",
    key: `f2-${state}`,
    portal: { label: "FJ-II", obtained: 10.8, max: 15, enteredOn: null },
    mine: null,
    state,
    fresh: false,
    said: state === "match" ? null : { title: `DAA FJ-II ${state}`, body: "…" },
    ...over,
  });
  const marks = (checks: PortalMarkCheck[], outcome: PortalMarks["outcome"] = "ok"): PortalMarks => ({
    at: "2027-02-24T18:02:00+05:30",
    outcome,
    note: null,
    subjects: [{ code: "21CS204J", id: "s", label: "DAA", total: { obtained: 10.8, max: 15 }, checks }],
    unmatched: [],
  });

  it("leads with a difference, then marks AcadKit lacks", () => {
    expect(marksHeadline(marks([check("differs"), check("new")]))).toEqual({ tone: "bad", text: "1 mark differs from the portal" });
    expect(marksHeadline(marks([check("new"), check("new")]))).toEqual({ tone: "warn", text: "2 marks on the portal aren't in AcadKit" });
    expect(marksHeadline(marks([check("match"), check("new", { added: true })]))).toEqual({ tone: "good", text: "Your marks match the portal" });
    expect(marksHeadline(null)).toBeNull();
  });

  it("lists differences first, and a mark the Mac added only in the read that added it", () => {
    const listed = marksWorthSaying(marks([check("new"), check("new", { key: "old", added: true }), check("new", { key: "just", added: true, fresh: true }), check("differs")]));
    expect(listed.map((l) => l.key)).toEqual(["21CS204J|f2-differs", "21CS204J|f2-new", "21CS204J|just"]);
  });
});

describe("the calendar card", () => {
  const calendar = (over: Partial<PortalCalendar> = {}): PortalCalendar => ({
    at: "2027-01-06T18:02:00+05:30",
    outcome: "ok",
    note: null,
    template: "FET Template",
    start: "2027-01-07",
    end: "2027-05-05",
    endNamed: true,
    holidays: 8,
    first: true,
    changes: [],
    earlier: 0,
    absorbed: [],
    applied: false,
    said: null,
    ...over,
  });
  const ahead = [
    { date: "2027-01-15", was: "Day 1", now: "Pongal" },
    { date: "2027-01-18", was: "Day 2", now: "Day 1" },
  ];

  it("says whether my day orders match, differ or now follow the college's", () => {
    expect(calendarHeadline(calendar())).toEqual({ tone: "good", text: "Your day orders match the college calendar" });
    expect(calendarHeadline(calendar({ changes: ahead }))).toEqual({ tone: "warn", text: "2 days ahead differ from the college calendar" });
    expect(calendarHeadline(calendar({ changes: ahead, applied: true }))).toEqual({ tone: "good", text: "Your day orders follow the college calendar now" });
    expect(calendarHeadline(calendar({ outcome: "other_semester" }))).toEqual({ tone: "good", text: "The portal's calendar is still last semester's." });
    expect(calendarHeadline(null)).toBeNull();
  });

  it("lists the semester, each day ahead that differs, and the declared days it carries", () => {
    expect(calendarLines(calendar({ changes: ahead, earlier: 1, absorbed: ["2027-01-15"] }))).toEqual([
      "Classes 7 Jan to 5 May, 8 holidays.",
      "Fri, 15 Jan: Day 1 → Pongal",
      "Mon, 18 Jan: Day 2 → Day 1",
      "1 earlier day differs too.",
      "1 of your declared days is on it. AcadKit drops it once the check is on.",
    ]);
    expect(calendarLines(calendar({ changes: ahead, applied: true, absorbed: ["2027-01-15", "2027-01-22"] }))).toEqual([
      "Classes 7 Jan to 5 May, 8 holidays.",
      "2 of your declared days are on it, so AcadKit dropped them.",
    ]);
  });
});

describe("the exams card", () => {
  const check = (code: string, date: string, over: Partial<PortalExamCheck> = {}): PortalExamCheck => ({
    code,
    id: code,
    label: code === "A" ? "DAA" : "OS",
    portal: { code, date, session: "FN", start: "09:30", end: "12:30", hall: "H101", seat: "14" },
    mine: null,
    state: "match",
    seats: false,
    said: null,
    ...over,
  });
  const exams = (list: PortalExamCheck[], outcome: PortalExams["outcome"] = "ok"): PortalExams => ({
    at: "2027-04-20T18:02:00+05:30",
    outcome,
    note: null,
    exams: list,
    unmatched: [],
  });

  it("leads with a difference, then end-sems AcadKit lacks", () => {
    const said = { title: "…", body: "…" };
    expect(examsHeadline(exams([check("A", "2027-05-12", { state: "differs", said }), check("B", "2027-05-14", { state: "new", said })]))).toEqual({
      tone: "bad",
      text: "1 end-sem differs from the portal",
    });
    expect(examsHeadline(exams([check("B", "2027-05-14", { state: "new", said })]))).toEqual({ tone: "warn", text: "1 end-sem on the portal isn't in AcadKit" });
    expect(examsHeadline(exams([check("B", "2027-05-14", { state: "new", added: true, said })]))).toEqual({ tone: "good", text: "Your end-sems match the portal" });
    expect(examsHeadline(exams([]))).toEqual({ tone: "good", text: "No end-sems on the portal yet" });
    expect(examsHeadline(null)).toBeNull();
  });

  it("lists every end-sem soonest first, with its hall and seat", () => {
    expect(examsLines(exams([check("B", "2027-05-14"), check("A", "2027-05-12")]))).toEqual([
      { key: "A", differs: false, title: "DAA end-sem: Wed, 12 May, 9:30 AM to 12:30 PM", body: "Hall H101, seat 14." },
      { key: "B", differs: false, title: "OS end-sem: Fri, 14 May, 9:30 AM to 12:30 PM", body: "Hall H101, seat 14." },
    ]);
  });
});

describe("the results card", () => {
  const sem = (semester: number, state: PortalResultCheck["state"], over: Partial<PortalResultCheck> = {}): PortalResultCheck => ({
    semester,
    sgpa: 7.5,
    archive: null,
    changes: [],
    grades: [],
    state,
    said: null,
    ...over,
  });
  const results = (semesters: PortalResultCheck[], over: Partial<PortalResults> = {}): PortalResults => ({
    at: "2027-01-20T18:02:00+05:30",
    outcome: "ok",
    note: null,
    semesters,
    cgpa: 7.95,
    credits: { registered: 63, earned: 63, required: 163 },
    provisional: { held: null, out: false },
    ...over,
  });
  const said = { title: "Semester 3 results: SGPA 7.5", body: "AcadKit had 5.1." };

  it("leads with a semester whose official grades aren't in the archive yet", () => {
    expect(resultsHeadline(results([sem(2, "match"), sem(3, "differs", { said })]))).toEqual({
      tone: "bad",
      text: "Semester 3: the official grades aren't in your archive",
    });
    expect(resultsHeadline(results([sem(3, "differs", { said, applied: true })]))).toEqual({ tone: "good", text: "Your archive has the official grades" });
    expect(resultsHeadline(results([sem(4, "out", { said })]))).toEqual({ tone: "warn", text: "Semester 4 results are out" });
    expect(resultsHeadline(results([sem(2, "match")], { provisional: { held: "NOV 2026", out: true } }))).toEqual({
      tone: "warn",
      text: "Provisional results are out on the portal",
    });
    expect(resultsHeadline(null)).toBeNull();
  });

  it("lists each semester with news, then the portal's CGPA and credits", () => {
    expect(resultsLines(results([sem(2, "match"), sem(3, "differs", { said })]))).toEqual([
      { key: "sem-3", ...said },
      { key: "cgpa", title: "CGPA 7.95 on the portal", body: "63 of 163 credits earned." },
    ]);
    expect(resultsLines(results([], { outcome: "held" }))).toEqual([]);
  });
});
