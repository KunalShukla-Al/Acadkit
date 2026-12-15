import { describe, expect, it } from "vitest";
import {
  archiveSemester,
  checkResults,
  describeResult,
  latestAttempts,
  officialSummary,
  problemsWithGrades,
  type ArchivedSemester,
  type PortalCourse,
  type PortalGrades,
} from "./portalResults.ts";
import type { SubjectArchiveRow } from "./types.ts";

const course = (code: string, name: string, grade: string, credits = 4, held = "DEC/2026"): PortalCourse => ({ code, name, held, credits, grade });

const row = (code: string, name: string, grade: string, points: number): SubjectArchiveRow => ({
  code,
  name,
  credits: 4,
  grade,
  points,
  total: null,
  attendancePct: null,
  color_hex: "#60a5fa",
});

const SEM3: PortalGrades = {
  semesters: [
    { semester: 3, sgpa: 7.5, courses: [course("21CSC201J", "DATA STRUCTURES AND ALGORITHMS", "A"), course("21CSC202J", "OPERATING SYSTEMS", "B")] },
  ],
  cgpa: 7.9,
  credits: { registered: 63, earned: 63, required: 163 },
};

const predicted: ArchivedSemester = {
  id: "a3",
  label: "Semester 3",
  sgpa: 5.1,
  summary: [row("21CSC201J", "Data Structures and Algorithms", "B", 6), row("21CSC202J", "Operating Systems", "B", 6)],
};

describe("reading the grades", () => {
  it("keeps a course's latest attempt", () => {
    const failed = course("21MAB101T", "CALCULUS", "F", 4, "DEC/2025");
    const cleared = course("21MAB101T", "CALCULUS", "A", 4, "MAY/2026");
    expect(latestAttempts([failed, course("21CYB101J", "CHEMISTRY", "A+"), cleared])).toEqual([cleared, course("21CYB101J", "CHEMISTRY", "A+")]);
  });

  it("holds back a grade or SGPA it can't read", () => {
    expect(problemsWithGrades(SEM3)).toEqual([]);
    const bad: PortalGrades = { ...SEM3, semesters: [{ semester: 3, sgpa: 75, courses: [course("21CSC201J", "DSA", "A++")] }] };
    expect(problemsWithGrades(bad)).toEqual(["semester 3's SGPA reads 75", '21CSC201J\'s grade reads "A++"']);
  });

  it("finds the semester an archive holds", () => {
    expect(archiveSemester("Semester 3")).toBe(3);
    expect(archiveSemester("Sem 4 (2027)")).toBe(4);
    expect(archiveSemester("First year")).toBeNull();
  });
});

describe("checkResults", () => {
  it("names each grade my archive predicted differently", () => {
    const [r] = checkResults(SEM3, [predicted], [1, 2]);
    expect(r).toMatchObject({ state: "differs", sgpa: 7.5, archive: { id: "a3", sgpa: 5.1 } });
    expect(r.changes).toEqual([{ code: "21CSC201J", label: "DSA", was: "B", now: "A" }]);
    expect(describeResult(r)).toEqual({
      title: "Semester 3 results: SGPA 7.5",
      body: "AcadKit had 5.1. DSA A (had B). AcadKit updates your archive once the check is on.",
    });
    expect(describeResult(r, true)?.body).toBe("AcadKit had 5.1. DSA A (had B). Your archive has the official grades now.");
  });

  it("matches an archive that already has the official grades", () => {
    const official = { ...predicted, sgpa: 7.5, summary: officialSummary(predicted.summary, SEM3.semesters[0]) };
    const [r] = checkResults(SEM3, [official], [3]);
    expect(r.state).toBe("match");
    expect(describeResult(r)).toBeNull();
  });

  it("announces a semester I haven't archived once it's new, never on the first read", () => {
    expect(checkResults(SEM3, [], [1, 2])[0].state).toBe("out");
    expect(checkResults(SEM3, [], [1, 2, 3])[0].state).toBe("known");
    expect(checkResults(SEM3, [], null)[0].state).toBe("known");
    expect(describeResult(checkResults(SEM3, [], [1, 2])[0])).toEqual({ title: "Semester 3 results are out: SGPA 7.5", body: "DSA A, OS B." });
  });
});

describe("officialSummary", () => {
  it("writes each official grade and its points, and leaves an absent or withheld one alone", () => {
    const sem = { semester: 3, sgpa: 7.5, courses: [course("21CSC201J", "DSA", "A"), course("21CSC202J", "OS", "Ab")] };
    expect(officialSummary(predicted.summary, sem)).toEqual([
      { ...predicted.summary[0], grade: "A", points: 8, official: true },
      predicted.summary[1],
    ]);
  });
});
