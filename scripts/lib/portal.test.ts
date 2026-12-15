import { describe, expect, it } from "vitest";
import {
  addReading,
  afterTry,
  allowed,
  buildReport,
  due,
  isFirewallPage,
  latest,
  marksDue,
  marksSeen,
  problemsWith,
  problemsWithExams,
  problemsWithMarks,
  readAttendance,
  readCalendarTable,
  readExamTable,
  readGradesTables,
  readMarkComponents,
  readMarkTotals,
  readProvisional,
  resultsMonth,
  slotOf,
} from "./portal.mjs";

const at = (day: number, hh: number, mm = 0) => new Date(2027, 0, day, hh, mm);

describe("what the browser may load", () => {
  const portal = (p: string) => `https://sp.srmist.edu.in/srmiststudentportal${p}`;

  it("lets in sign-in, the dashboard and the reports", () => {
    expect(allowed(portal("/students/loginManager/youLogin.jsp"), "document")).toBe(true);
    expect(allowed(portal("/slogin"), "document")).toBe(true);
    expect(allowed(portal("/students/template/HRDSystem.jsp"), "document")).toBe(true);
    expect(allowed(portal("/students/report/studentAttendanceDetails.jsp"), "xhr")).toBe(true);
    expect(allowed(portal("/students/report/studentInternalMarkDetailsInner.jsp"), "xhr")).toBe(true);
    expect(allowed(portal("/students/report/AcademicCalenderDetailsInner.jsp"), "xhr")).toBe(true);
    expect(allowed(portal("/students/transaction/StudentExamTimeTable.jsp"), "xhr")).toBe(true);
    expect(allowed(portal("/resources/js/vendor/Chart.min.js"), "xhr")).toBe(true);
    expect(allowed("https://accounts.google.com/v3/signin/accountchooser", "document")).toBe(true);
    expect(allowed("about:blank", "document")).toBe(true);
  });

  it("turns away every other portal page", () => {
    expect(allowed(portal("/students/loginManager/logout.jsp"), "document")).toBe(false);
    expect(allowed(portal("/students/report/studentFeePayment.jsp"), "xhr")).toBe(false);
    expect(allowed("https://example.com/", "document")).toBe(false);
    expect(allowed("not a url", "document")).toBe(false);
  });

  it("loads scripts and pictures from anywhere", () => {
    expect(allowed("https://cdn.example.com/x.js", "script")).toBe(true);
    expect(allowed("https://lh3.googleusercontent.com/a.png", "image")).toBe(true);
  });

  it("knows the firewall's page", () => {
    expect(isFirewallPage("The requested URL was rejected. Please consult with your administrator. Your support ID is: <1>")).toBe(true);
    expect(isFirewallPage("Student Portal")).toBe(false);
  });
});

describe("the attendance table", () => {
  const headers = ["Code", "Description", "Max. hours", "Att. hours", "Absent hours", "Total Percentage"];

  it("reads each subject's counts", () => {
    const rows = readAttendance({ headers, rows: [["21cs101t ", "A course", "40", "36", "4", "90.00"], ["", "", "", "", "", ""]] });
    expect(rows).toEqual([{ code: "21CS101T", conducted: 40, attended: 36, absent: 4, percentage: 90 }]);
  });

  it("stops when a column it needs is gone", () => {
    expect(() => readAttendance({ headers: ["Code", "Description", "Total"], rows: [] })).toThrow(/columns changed/);
  });

  const row = (conducted: number | null, absent: number | null, extra = {}) => ({
    code: "21CS101T",
    conducted,
    attended: conducted != null && absent != null ? conducted - absent : null,
    absent,
    percentage: null,
    ...extra,
  });

  it("passes a reading that adds up", () => {
    expect(problemsWith([row(40, 4, { percentage: 90 })], { "21CS101T": { conducted: 38, absent: 5 } })).toEqual([]);
  });

  it("holds back a reading that doesn't", () => {
    expect(problemsWith([])).toEqual(["the attendance table was empty"]);
    expect(problemsWith([row(null, 4)])[0]).toMatch(/whole number/);
    expect(problemsWith([row(4, 5, { attended: -1 })])[0]).toMatch(/5 hours absent out of 4/);
    expect(problemsWith([row(40, 4, { attended: 30 })])[0]).toMatch(/don't add up/);
    expect(problemsWith([row(40, 4, { percentage: 80 })])[0]).toMatch(/prints 80%/);
    expect(problemsWith([row(40, 4)], { "21CS101T": { conducted: 42, absent: 4 } })[0]).toMatch(/went down from 42 to 40/);
    expect(problemsWith([row(40, 4), row(40, 4)])[0]).toMatch(/twice/);
  });
});

describe("when a check is due", () => {
  it("serves the latest check time that has passed", () => {
    expect(slotOf(at(12, 13, 5))).toBe("2027-01-12 13:00");
    expect(slotOf(at(12, 21))).toBe("2027-01-12 18:00");
    expect(slotOf(at(12, 9))).toBe("2027-01-11 18:00");
    expect(slotOf(at(1, 0, 30))).toBe("2026-12-31 18:00");
  });

  it("checks once per time, and catches up after the Mac slept through it", () => {
    expect(due({}, at(12, 13))).toEqual({ go: true, slot: "2027-01-12 13:00" });
    expect(due({ done: "2027-01-12 13:00" }, at(12, 15)).go).toBe(false);
    expect(due({ done: "2027-01-12 13:00" }, at(12, 19, 40))).toEqual({ go: true, slot: "2027-01-12 18:00" });
  });

  it("tries three times, 25 minutes apart", () => {
    let state = afterTry({}, "2027-01-12 13:00", "failed", at(12, 13));
    expect(due(state, at(12, 13, 20)).go).toBe(false);
    expect(due(state, at(12, 13, 30)).go).toBe(true);
    state = afterTry(afterTry(state, "2027-01-12 13:00", "failed", at(12, 13, 30)), "2027-01-12 13:00", "failed", at(12, 14));
    expect(due(state, at(12, 17)).why).toMatch(/tried 3 times/);
    expect(due(state, at(12, 18)).go).toBe(true);
  });

  it("stays away for a day after the firewall, unless forced", () => {
    const state = afterTry({}, "2027-01-12 13:00", "blocked", at(12, 13));
    expect(due(state, at(13, 12)).why).toMatch(/firewall/);
    expect(due(state, at(13, 13, 1)).go).toBe(true);
    expect(due(state, at(12, 18), { force: true }).go).toBe(true);
  });

  it("marks a check time done only when the check worked", () => {
    expect(afterTry({}, "s", "ok", at(12, 13)).done).toBe("s");
    expect(afterTry({}, "s", "signed_out", at(12, 13)).done).toBeUndefined();
  });
});

describe("readings and the report", () => {
  it("keeps every reading in order and finds the latest", () => {
    const one = addReading({}, [{ code: "A", conducted: 2, absent: 0 }], "t1");
    const two = addReading(one, [{ code: "A", conducted: 3, absent: 1 }], "t2");
    expect(two.A).toEqual([
      { at: "t1", conducted: 2, absent: 0 },
      { at: "t2", conducted: 3, absent: 1 },
    ]);
    expect(latest(two)).toEqual({ A: { at: "t2", conducted: 3, absent: 1 } });
  });

  it("asks for a sign-in once a day", () => {
    const report = buildReport({ at: "2027-01-12T13:00:00Z", mode: "shadow", outcome: "signed_out" });
    expect(report.alerts).toEqual([expect.objectContaining({ ref: "portal-signin|2027-01-12", title: "Sign in to the portal again" })]);
  });

  it("pushes a mismatch, keyed so it's sent once while it lasts", () => {
    const check = { state: "mismatch", extra: 1, appeared: { after: "a", by: "b" } };
    const said = { title: "DAA: the portal has 1 absence you didn't mark", body: "It's your class on…" };
    const report = buildReport({
      at: "2027-01-12T13:00:00Z",
      mode: "shadow",
      outcome: "ok",
      subjects: [
        { code: "21CS101T", check, said },
        { code: "21CS102T", check: { state: "od_pending" }, said: { title: "x", body: "y" } },
      ],
    });
    expect(report.alerts).toEqual([{ ref: "portal|21CS101T|b|1", ...said }]);
  });
});

describe("the marks tables", () => {
  const totals = {
    headers: ["Code", "Description", "Mark / Max. Mark", ""],
    rows: [
      ["21CSC204J", "DESIGN AND ANALYSIS OF ALGORITHMS", "14.90 / 30.00", "View Details"],
      ["21MAB204T", "PROBABILITY AND QUEUEING THEORY", "0.00 / 0.00", "View Details"],
    ],
  };
  const details = {
    headers: ["Entered on", "Component", "Mark / Max. Mark"],
    rows: [
      ["03/Feb/2027", "FJ-I", "10.80 / 15.00"],
      ["24/Feb/2027", "LLJ-I", "4.10 / 15.00"],
    ],
  };

  it("reads each subject's total and each component with the day it was entered", () => {
    expect(readMarkTotals(totals)).toEqual([
      { code: "21CSC204J", total: { obtained: 14.9, max: 30 } },
      { code: "21MAB204T", total: { obtained: 0, max: 0 } },
    ]);
    expect(readMarkComponents(details)).toEqual([
      { label: "FJ-I", obtained: 10.8, max: 15, enteredOn: "2027-02-03" },
      { label: "LLJ-I", obtained: 4.1, max: 15, enteredOn: "2027-02-24" },
    ]);
    expect(readMarkComponents(null)).toEqual([]);
  });

  it("stops when a column it needs is gone", () => {
    expect(() => readMarkTotals({ headers: ["Code", "Description", "Total"], rows: [] })).toThrow(/columns changed/);
    expect(() => readMarkComponents({ headers: ["Entered on", "Name", "Mark / Max. Mark"], rows: [] })).toThrow(/columns changed/);
  });

  const subject = (components = readMarkComponents(details), total = { obtained: 14.9, max: 30 }) => ({ code: "21CSC204J", total, components });

  it("trusts a reading whose marks add up to each total, and an empty one", () => {
    expect(problemsWithMarks([subject()])).toEqual([]);
    expect(problemsWithMarks([{ code: "21MAB204T", total: { obtained: 0, max: 0 }, components: [] }])).toEqual([]);
    expect(problemsWithMarks([])).toEqual([]);
  });

  it("holds back marks that don't add up, read badly, or repeat a test", () => {
    expect(problemsWithMarks([subject(undefined, { obtained: 15.9, max: 30 })])).toEqual(["21CSC204J: its marks add up to 14.9/30, its total says 15.9/30"]);
    const over = [{ label: "FJ-I", obtained: 16, max: 15, enteredOn: null }];
    expect(problemsWithMarks([subject(over, { obtained: 16, max: 15 })])).toEqual(["21CSC204J: FJ-I reads 16 / 15"]);
    const twice = [...readMarkComponents(details), { label: "FJ-1", obtained: 0, max: 0.5, enteredOn: null }];
    expect(problemsWithMarks([subject(twice, { obtained: 14.9, max: 30.5 })])).toEqual(["21CSC204J: FJ-1 appears twice"]);
  });

  it("keys each score by subject and test, in any dialect", () => {
    expect(marksSeen([subject()])).toEqual({ "21CSC204J|f1": "10.8/15", "21CSC204J|ll1": "4.1/15" });
  });
});

describe("when the marks are read", () => {
  it("once a day: at the 18:00 check, or the first run after it", () => {
    expect(marksDue({}, at(12, 13, 5))).toBe(true);
    const read = { marksAt: at(11, 18, 3).toISOString() };
    expect(marksDue(read, at(12, 13, 5))).toBe(false);
    expect(marksDue(read, at(12, 18, 2))).toBe(true);
    expect(marksDue({ marksAt: at(11, 13, 2).toISOString() }, at(12, 13, 5))).toBe(true);
  });
});

describe("the marks in the report", () => {
  const check = (over: Record<string, unknown>) => ({
    label: "FJ-II",
    key: "f2",
    portal: { label: "FJ-II", obtained: 10.8, max: 15, enteredOn: "2027-02-24" },
    mine: null,
    state: "new",
    said: { title: "DAA FJ-II: 10.8/15 on the portal", body: "Not in AcadKit yet. Entered 24 Feb." },
    ...over,
  });
  const report = (checks: unknown[], outcome = "ok") =>
    buildReport({
      at: "2027-02-24T12:32:00Z",
      mode: "shadow",
      outcome: "ok",
      marks: { at: "2027-02-24T12:32:00Z", outcome, note: "21CSC204J: its marks add up to 1/2, its total says 2/2", subjects: [{ code: "21CSC204J", label: "DAA", checks }] },
    });

  it("pushes the marks that went up since the last read, one push per subject, to Marks", () => {
    const { alerts } = report([check({ fresh: true }), check({ label: "LLJ-I", key: "ll1", portal: { label: "LLJ-I", obtained: 4.1, max: 15, enteredOn: null }, fresh: true }), check({})]);
    expect(alerts).toEqual([
      { ref: "portal-marks|21CSC204J|f2=10.8/15,ll1=4.1/15", title: "DAA: 2 new marks on the portal", body: "FJ-II 10.8/15, LLJ-I 4.1/15.", url: "/marks" },
    ]);
  });

  it("pushes each mark that differs from mine, once for each pair of scores", () => {
    const differs = check({ state: "differs", mine: { id: "m", obtained: 9, max: 15, source: "manual" }, said: { title: "t", body: "b" } });
    expect(report([differs]).alerts.map((a: { ref: string }) => a.ref)).toEqual(["portal-mark|21CSC204J|f2|10.8/15|9/15"]);
  });

  it("says when the marks were held back", () => {
    expect(report([], "held").alerts).toEqual([
      {
        ref: "portal-marks-held|2027-02-24",
        title: "The portal's marks didn't add up",
        body: "AcadKit kept them out. 21CSC204J: its marks add up to 1/2, its total says 2/2",
        url: "/marks",
      },
    ]);
  });
});

describe("the calendar", () => {
  const headers = ["DATE", "DAY", "STATUS", "WEEK", "DAY ORDER", "REMARKS"];
  const rows = [
    ["06-01-2027", "Wednesday", "Working day", "Wk 0", "-", "Enrolment Day - B.Tech - I,II,III,IV (Year)"],
    ["07-01-2027", "Thursday", "Working day", "Wk 1", "Day 1", "-"],
    ["15-01-2027Today", "Friday", "Holiday", "Wk 2", "-", "Pongal"],
    ["Total", "", "", "", "", ""],
  ];

  it("reads each date's status, day order and remark", () => {
    expect(readCalendarTable({ headers, rows })).toEqual([
      { date: "2027-01-06", working: true, dayOrder: null, remark: "Enrolment Day - B.Tech - I,II,III,IV (Year)" },
      { date: "2027-01-07", working: true, dayOrder: 1, remark: null },
      { date: "2027-01-15", working: false, dayOrder: null, remark: "Pongal" },
    ]);
  });

  it("stops when a column it needs is gone", () => {
    expect(() => readCalendarTable({ headers: ["DATE", "STATUS", "REMARKS"], rows })).toThrow(/calendar's columns changed/);
  });

  const section = (over: Record<string, unknown>) =>
    buildReport({ at: "2027-01-06T18:02:00+05:30", mode: "on", outcome: "ok", calendar: { at: "2027-01-06T18:02:00+05:30", outcome: "ok", note: null, ...over } }).alerts;

  it("pushes a new semester's calendar once, and each set of days it changes once, to Calendar", () => {
    const said = { title: "The college calendar for this semester is out", body: "…" };
    expect(section({ first: true, start: "2027-01-07", end: "2027-05-05", changes: [], said })).toEqual([
      { ref: "portal-calendar|first|2027-01-07|2027-05-05", ...said, url: "/calendar" },
    ]);
    const changes = [{ date: "2027-02-12", was: "Day 4", now: "Holiday" }];
    expect(section({ first: false, changes, said })[0].ref).toBe("portal-calendar|2027-02-12=Holiday");
    expect(section({ first: false, changes: [], said: null })).toEqual([]);
  });

  it("says when the calendar was held back", () => {
    expect(section({ outcome: "held", note: "it skips from 2027-01-07 to 2027-01-09" })).toEqual([
      {
        ref: "portal-calendar-held|2027-01-06",
        title: "The portal's calendar didn't read right",
        body: "AcadKit kept it out. it skips from 2027-01-07 to 2027-01-09",
        url: "/calendar",
      },
    ]);
  });
});

describe("the exam timetable", () => {
  const headers = ["Sem/Year/Trim", "Subject Code", "Subject Description", "Date & Session", "Hall No.", "Seat No.", "May -2027"];
  const rows = [
    ["May -2027"],
    ["IV", "21CSC204J", "DESIGN AND ANALYSIS OF ALGORITHMS", "12-MAY-2027 FN (09:30-12:30)", "H101\nFIRST FLOOR\nTech Park", "14"],
    ["IV", "21MAB204T", "PROBABILITY AND QUEUEING THEORY", "14-MAY-2027 AN (02:00-05:00)", "", ""],
    ["IV", "21LEM202T", "UNIVERSAL HUMAN VALUES", "- -", "", ""],
  ];

  it("reads each exam's day, session, times, hall and seat, and leaves out a course without one", () => {
    expect(readExamTable({ headers, rows })).toEqual([
      { code: "21CSC204J", date: "2027-05-12", session: "FN", start: "09:30", end: "12:30", hall: "H101 FIRST FLOOR Tech Park", seat: "14", said: "12-MAY-2027 FN (09:30-12:30)" },
      { code: "21MAB204T", date: "2027-05-14", session: "AN", start: "14:00", end: "17:00", hall: null, seat: null, said: "14-MAY-2027 AN (02:00-05:00)" },
    ]);
  });

  it("holds back a date it can't read, and stops when a column it needs is gone", () => {
    const exams = readExamTable({ headers, rows: [["IV", "21CSC204J", "DAA", "after the break", "", ""]] });
    expect(problemsWithExams(exams)).toEqual(['21CSC204J\'s date reads "after the break"']);
    expect(() => readExamTable({ headers: ["Subject Code", "Hall No."], rows })).toThrow(/exam timetable's columns changed/);
  });

  const exam = (code: string, over: Record<string, unknown> = {}) => ({
    code,
    label: code === "21CSC204J" ? "DAA" : "PQT",
    portal: { code, date: "2027-05-12", session: "FN", start: "09:30", end: "12:30", hall: null, seat: null },
    mine: null,
    state: "new",
    seats: false,
    said: { title: "…", body: "…" },
    ...over,
  });
  const alerts = (list: unknown[]) =>
    buildReport({ at: "2027-04-20T18:02:00+05:30", mode: "on", outcome: "ok", exams: { at: "2027-04-20T18:02:00+05:30", outcome: "ok", note: null, exams: list, unmatched: [] } }).alerts;

  it("announces a new timetable in one push, then each move, difference and seat once, to Deadlines", () => {
    const pushed = alerts([
      exam("21CSC204J", { added: true }),
      exam("21MAB204T", { portal: { code: "21MAB204T", date: "2027-05-14", session: "AN", start: "14:00", end: "17:00", hall: null, seat: null }, added: true }),
    ]);
    expect(pushed).toEqual([
      {
        ref: "portal-exams|21CSC204J=2027-05-12FN,21MAB204T=2027-05-14AN",
        title: "The exam timetable is out: 2 exams",
        body: "DAA Wed, 12 May FN; PQT Fri, 14 May AN. Added to your deadlines.",
        url: "/deadlines",
      },
    ]);
    expect(alerts([exam("21CSC204J", { state: "moved", mine: { id: "d", due_date: "2027-05-10T04:00:00.000Z", fromPortal: true } })])[0].ref).toBe(
      "portal-exam-moved|21CSC204J|2027-05-12|09:30"
    );
    expect(alerts([exam("21CSC204J", { state: "differs", mine: { id: "d", due_date: "2027-05-10T04:00:00.000Z", fromPortal: false } })])[0].ref).toBe(
      "portal-exam-differs|21CSC204J|2027-05-12|2027-05-10"
    );
    expect(alerts([exam("21CSC204J", { state: "match", seats: true, portal: { code: "21CSC204J", date: "2027-05-12", session: "FN", start: "09:30", end: "12:30", hall: "H101", seat: "14" } })])[0].ref).toBe(
      "portal-exam-seat|21CSC204J|H101|14"
    );
    expect(alerts([exam("21CSC204J", { state: "match", said: null })])).toEqual([]);
  });
});

describe("the results", () => {
  const headers = ["Semester", "Month / Year", "Code", "Description", "Credit", "Grade"];
  const tables = [
    {
      headers,
      rows: [
        ["1", "DEC/2025", "21CYB101J", "CHEMISTRY", "5", "A"],
        ["1", "DEC/2025", "21MAB101T", "CALCULUS AND LINEAR ALGEBRA", "4", "F"],
        ["1", "MAY/2026", "21MAB101T", "CALCULUS AND LINEAR ALGEBRA", "4", "B+"],
        ["SGPA", "7.444"],
        ["2", "MAY/2026", "21CSC101T", "OBJECT ORIENTED DESIGN AND PROGRAMMING", "3", "O"],
        ["SGPA", "10.000"],
        ["CGPA", "8.08"],
      ],
    },
    { headers: [], rows: [["Credits Registered", "12"], ["Credits Earned", "12"], ["Credits Required", "163"]] },
    { headers, rows: [["No Record found."]] },
  ];

  it("reads each semester's latest attempts, its SGPA, the CGPA and the credits", () => {
    expect(readGradesTables(tables)).toEqual({
      semesters: [
        {
          semester: 1,
          sgpa: 7.444,
          courses: [
            { code: "21CYB101J", name: "CHEMISTRY", held: "DEC/2025", credits: 5, grade: "A" },
            { code: "21MAB101T", name: "CALCULUS AND LINEAR ALGEBRA", held: "MAY/2026", credits: 4, grade: "B+" },
          ],
        },
        { semester: 2, sgpa: 10, courses: [{ code: "21CSC101T", name: "OBJECT ORIENTED DESIGN AND PROGRAMMING", held: "MAY/2026", credits: 3, grade: "O" }] },
      ],
      cgpa: 8.08,
      credits: { registered: 12, earned: 12, required: 163 },
    });
  });

  it("refuses a grades table whose columns changed", () => {
    expect(() => readGradesTables([{ headers: ["Semester", "Code", "Grade", "Points"], rows: [["1", "X", "A", "8"]] }])).toThrow("couldn't find");
    expect(() => readGradesTables([{ ...tables[0], headers: ["Semester", "Month / Year", "Code", "Name", "Credit", "Grade"] }])).toThrow("columns changed");
  });

  it("finds provisional results only once the exam month or a grade shows, and keeps no name or register number", () => {
    const page = (held: string) => [{ headers: [], rows: [["Name", "A Student"], ["Register Number", "RA0000000000000"], ["Exam Month & Year", held]] }];
    expect(readProvisional(page(""))).toEqual({ held: null, courses: [], out: false });
    expect(readProvisional(page("NOV 2026"))).toEqual({ held: "NOV 2026", courses: [], out: true });
  });

  it("reads them in January, June and July", () => {
    expect([0, 1, 4, 5, 6, 7, 11].map((m) => resultsMonth(new Date(2027, m, 15)))).toEqual([true, false, false, true, true, false, false]);
  });

  it("pushes a semester's results once, and provisional results once a session", () => {
    const said = { title: "Semester 3 results: SGPA 7.5", body: "AcadKit had 5.1. DSA A (had B)." };
    const results = {
      at: "2027-01-20T18:02:00+05:30",
      outcome: "ok",
      note: null,
      semesters: [
        { semester: 2, sgpa: 7.571, state: "match", changes: [], grades: [], archive: null, said: null },
        { semester: 3, sgpa: 7.5, state: "differs", changes: [{ code: "21CSC201J", label: "DSA", was: "B", now: "A" }], grades: [], archive: null, said },
      ],
      provisional: { held: "NOV 2026", out: true, courses: [] },
    };
    const report = buildReport({ at: results.at, mode: "shadow", outcome: "ok", results });
    expect(report.alerts.map((a: { ref: string }) => a.ref)).toEqual(["portal-provisional|NOV 2026", "portal-results|3|7.5|21CSC201J=A"]);
    expect(report.alerts[1]).toMatchObject({ ...said, url: "/history" });
  });
});
