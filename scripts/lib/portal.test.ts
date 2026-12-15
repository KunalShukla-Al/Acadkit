import { describe, expect, it } from "vitest";
import {
  addReading,
  afterTry,
  allowed,
  buildReport,
  due,
  isFirewallPage,
  latest,
  problemsWith,
  readAttendance,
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
