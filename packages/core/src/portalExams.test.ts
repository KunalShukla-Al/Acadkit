import { describe, expect, it } from "vitest";
import {
  announceExams,
  checkExam,
  describeExam,
  examDue,
  examSource,
  isMyEndSem,
  readSession,
  type MyDeadline,
  type PortalExam,
} from "./portalExams.ts";

const exam = (over: Partial<PortalExam> = {}): PortalExam => ({
  code: "21CSC204J",
  date: "2027-05-12",
  session: "FN",
  start: "09:30",
  end: "12:30",
  hall: null,
  seat: null,
  ...over,
});

const deadline = (over: Partial<MyDeadline> = {}): MyDeadline => ({
  id: "d1",
  subject_id: "daa",
  title: "End Sem",
  type: "exam",
  due_date: "2027-05-12T04:00:00.000Z",
  source: "Portal exam timetable",
  ...over,
});

describe("reading a session", () => {
  it("reads the date, the session and the afternoon's times on a 24-hour clock", () => {
    expect(readSession("25-NOV-2026 AN (02:00-05:00)")).toEqual({ date: "2026-11-25", session: "AN", start: "14:00", end: "17:00" });
    expect(readSession("12-May-2027 FN (09:30-12:30)")).toEqual({ date: "2027-05-12", session: "FN", start: "09:30", end: "12:30" });
    expect(readSession("12-MAY-2027")).toEqual({ date: "2027-05-12", session: null, start: null, end: null });
    expect(readSession("to be announced")).toBeNull();
  });

  it("falls due at the start, or at the session's usual hour", () => {
    expect(examDue(exam())).toBe("2027-05-12T04:00:00.000Z");
    expect(examDue(exam({ session: "AN", start: null }))).toBe("2027-05-12T08:30:00.000Z");
  });

  it("carries the hall and seat in the source", () => {
    expect(examSource(exam())).toBe("Portal exam timetable");
    expect(examSource(exam({ hall: "A202 SECOND FLOOR", seat: "2" }))).toBe("Portal exam timetable · Hall A202 SECOND FLOOR · Seat 2");
  });
});

describe("which deadline is my end-sem", () => {
  it("is one the portal gave me, or an exam I named End Sem", () => {
    expect(isMyEndSem(deadline())).toBe(true);
    expect(isMyEndSem(deadline({ source: null, title: "21CSC204J End Sem" }))).toBe(true);
    expect(isMyEndSem(deadline({ source: null, title: "FT-III" }))).toBe(false);
    expect(isMyEndSem(deadline({ source: null, type: "assignment" }))).toBe(false);
  });
});

describe("checkExam", () => {
  it("is new without an end-sem, and a match on the same day and time", () => {
    expect(checkExam("21CSC204J", exam(), [])).toMatchObject({ state: "new", mine: null, seats: false });
    expect(checkExam("21CSC204J", exam(), [deadline()])).toMatchObject({ state: "match", seats: false });
  });

  it("moves the one the portal gave me, and prefers it over one I typed", () => {
    const typed = deadline({ id: "mine", source: null, due_date: "2027-05-10T04:00:00.000Z" });
    const c = checkExam("21CSC204J", exam({ date: "2027-05-14" }), [typed, deadline()]);
    expect(c).toMatchObject({ state: "moved", mine: { id: "d1", fromPortal: true } });
  });

  it("only reports one I typed on another day", () => {
    const typed = deadline({ source: null, due_date: "2027-05-10T04:00:00.000Z" });
    expect(checkExam("21CSC204J", exam(), [typed])).toMatchObject({ state: "differs", mine: { fromPortal: false } });
    expect(checkExam("21CSC204J", exam(), [deadline({ source: null })])).toMatchObject({ state: "match" });
  });

  it("knows when the hall and seat are new to AcadKit", () => {
    const seated = exam({ hall: "A202", seat: "2" });
    expect(checkExam("21CSC204J", seated, [deadline()]).seats).toBe(true);
    expect(checkExam("21CSC204J", seated, [deadline({ source: examSource(seated) })]).seats).toBe(false);
  });
});

describe("what the check says", () => {
  it("names the day, the time and the seat", () => {
    const seated = exam({ hall: "A202", seat: "2" });
    expect(describeExam("DAA", checkExam("x", seated, []))).toEqual({
      title: "DAA end-sem: Wed, 12 May, 9:30 AM to 12:30 PM",
      body: "Not in AcadKit yet. Hall A202, seat 2.",
    });
    expect(describeExam("DAA", checkExam("x", seated, [deadline()]))).toEqual({ title: "DAA end-sem: Hall A202, seat 2", body: "Wed, 12 May, 9:30 AM to 12:30 PM." });
    expect(describeExam("DAA", checkExam("x", exam(), [deadline()]))).toBeNull();
  });

  it("says where a move came from, and leaves mine alone when it differs", () => {
    const moved = checkExam("x", exam({ date: "2027-05-14", session: "AN", start: "14:00", end: "17:00" }), [deadline()]);
    expect(describeExam("DAA", moved, true)).toEqual({
      title: "DAA end-sem moved to Fri, 14 May",
      body: "It was Wed, 12 May. Now Fri, 14 May, 2:00 PM to 5:00 PM. Your deadline follows it.",
    });
    const differs = checkExam("x", exam(), [deadline({ source: null, due_date: "2027-05-10T04:00:00.000Z" })]);
    expect(describeExam("DAA", differs)?.body).toBe("You have it on Mon, 10 May. Yours stays.");
  });

  it("announces a new timetable in one push, soonest first", () => {
    expect(
      announceExams([{ label: "OS", portal: exam({ date: "2027-05-14", session: "AN" }) }, { label: "DAA", portal: exam() }], true)
    ).toEqual({ title: "The exam timetable is out: 2 exams", body: "DAA Wed, 12 May FN; OS Fri, 14 May AN. Added to your deadlines." });
  });
});
