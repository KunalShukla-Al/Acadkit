import { describe, expect, it } from "vitest";
import type { SubjectCheck } from "@acadkit/core/portalCheck";
import type { PortalSnapshot } from "@acadkit/core/types";
import {
  baselines,
  calendarHeadline,
  calendarLines,
  headline,
  marksHeadline,
  marksWorthSaying,
  portalPercentage,
  worthSaying,
  type PortalCalendar,
  type PortalCheckReport,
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
