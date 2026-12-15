/**
 * The portal's official grades against my archived semesters (scripts/portal-check.mjs),
 * read in January, June and July, when results come out. Grade / Mark & Credit lists each
 * semester's courses, every attempt included, with the university's SGPA under each and
 * the CGPA at the end.
 */
import { gradePoints } from "./grades.ts";
import { subjectShort } from "./subjectShort.ts";
import type { SubjectArchiveRow } from "./types.ts";

/** The months results come out in, 1–12. */
export const RESULT_MONTHS = [1, 6, 7];

/** Every grade the portal's legend lists: the graded ones, then absent, withheld, incomplete, withdrawn. */
const GRADES = new Set(["O", "A+", "A", "B+", "B", "C", "F", "Ab", "*", "I", "W"]);

export interface PortalCourse {
  code: string;
  name: string;
  /** When it was sat: "DEC/2025". */
  held: string;
  credits: number;
  grade: string;
}

export interface PortalSemester {
  semester: number;
  /** The university's SGPA, as the portal prints it. */
  sgpa: number | null;
  /** Each course's latest attempt. */
  courses: PortalCourse[];
}

export interface PortalGrades {
  semesters: PortalSemester[];
  cgpa: number | null;
  credits: { registered: number | null; earned: number | null; required: number | null } | null;
}

/** An archived semester, as far as the check needs it. */
export interface ArchivedSemester {
  id: string;
  label: string;
  sgpa: number | null;
  summary: SubjectArchiveRow[];
}

/**
 * - out: a semester with no archive, new since the last read.
 * - differs: the archive's grades or SGPA aren't the official ones (a predicted semester's are).
 * - match: they are.
 * - known: no archive, and already seen.
 */
export type ResultState = "out" | "differs" | "match" | "known";

export interface ResultCheck {
  semester: number;
  sgpa: number | null;
  archive: { id: string; label: string; sgpa: number | null } | null;
  /** Each course whose archived grade isn't the official one. */
  changes: Array<{ code: string; label: string; was: string; now: string }>;
  /** Each course's short name and official grade. */
  grades: Array<{ code: string; label: string; grade: string }>;
  state: ResultState;
}

/** Each semester's latest attempt per course, read off the rows in order: a later attempt replaces an earlier one. */
export function latestAttempts(courses: PortalCourse[]): PortalCourse[] {
  const byCode = new Map<string, PortalCourse>();
  for (const c of courses) byCode.set(c.code, c);
  return [...byCode.values()];
}

/** What's wrong with a grades read; any problem holds it back whole. */
export function problemsWithGrades(grades: PortalGrades): string[] {
  const problems: string[] = [];
  const seen = new Set<number>();
  for (const s of grades.semesters) {
    if (seen.has(s.semester)) problems.push(`semester ${s.semester} appears twice`);
    seen.add(s.semester);
    if (!s.courses.length) problems.push(`semester ${s.semester} has no courses`);
    if (s.sgpa != null && !(s.sgpa >= 0 && s.sgpa <= 10)) problems.push(`semester ${s.semester}'s SGPA reads ${s.sgpa}`);
    for (const c of s.courses) {
      if (!GRADES.has(c.grade)) problems.push(`${c.code}'s grade reads "${c.grade}"`);
      if (!(Number.isFinite(c.credits) && c.credits >= 0)) problems.push(`${c.code}'s credits read ${c.credits}`);
    }
  }
  if (grades.cgpa != null && !(grades.cgpa >= 0 && grades.cgpa <= 10)) problems.push(`the CGPA reads ${grades.cgpa}`);
  return problems.slice(0, 5);
}

/** The semester an archive holds: "Semester 3" → 3. */
export function archiveSemester(label: string): number | null {
  const m = label.match(/sem(?:ester)?\s*(\d{1,2})\b/i);
  return m ? Number(m[1]) : null;
}

/** At the portal's three places: 191/22 is its 8.682. */
const same = (a: number | null, b: number | null) => a != null && b != null && Number(a).toFixed(3) === Number(b).toFixed(3);
const short = (code: string, name: string) => subjectShort({ name: name || code, short_name: null });

/**
 * Each semester on the portal against my archive of it. `seen`: the semesters the last read
 * listed; null before the first read, which only sets that baseline for semesters I haven't archived.
 */
export function checkResults(grades: PortalGrades, archives: ArchivedSemester[], seen: number[] | null): ResultCheck[] {
  return grades.semesters.map((s) => {
    const kept = archives.find((a) => archiveSemester(a.label) === s.semester) ?? null;
    const rows = new Map((kept?.summary ?? []).map((r) => [r.code.trim().toUpperCase(), r]));
    const graded = s.courses.map((c) => ({ code: c.code, label: short(c.code, rows.get(c.code)?.name ?? c.name), grade: c.grade }));
    const changes = s.courses
      .filter((c) => rows.has(c.code) && rows.get(c.code)!.grade !== c.grade)
      .map((c) => ({ code: c.code, label: short(c.code, rows.get(c.code)!.name), was: rows.get(c.code)!.grade, now: c.grade }));
    const archive = kept && { id: kept.id, label: kept.label, sgpa: kept.sgpa };
    const state: ResultState = kept
      ? changes.length || (s.sgpa != null && !same(kept.sgpa, s.sgpa))
        ? "differs"
        : "match"
      : seen && !seen.includes(s.semester)
        ? "out"
        : "known";
    return { semester: s.semester, sgpa: s.sgpa, archive, changes, grades: graded, state };
  });
}

/** As the portal prints it: 8.682, 8.14. */
const gpa = (n: number | null) => (n == null ? "—" : String(Number(n.toFixed(3))));

/** A semester's push and card line; null when the archive already has the official grades. */
export function describeResult(r: ResultCheck, applied = false): { title: string; body: string } | null {
  const list = (items: string[]) => (items.length > 6 ? `${items.slice(0, 6).join(", ")}, and ${items.length - 6} more` : items.join(", "));
  if (r.state === "out") {
    return {
      title: `Semester ${r.semester} results are out: SGPA ${gpa(r.sgpa)}`,
      body: `${list(r.grades.map((g) => `${g.label} ${g.grade}`))}.`,
    };
  }
  if (r.state !== "differs" || !r.archive) return null;
  const changed = r.changes.length ? ` ${list(r.changes.map((c) => `${c.label} ${c.now} (had ${c.was})`))}.` : "";
  return {
    title: `Semester ${r.semester} results: SGPA ${gpa(r.sgpa)}`,
    body: `AcadKit had ${gpa(r.archive.sgpa)}.${changed} ${applied ? "Your archive has the official grades now." : "AcadKit updates your archive once the check is on."}`,
  };
}

/**
 * An archive's rows with the official grades. A grade off the points table (absent, withheld)
 * leaves the row as it was.
 */
export function officialSummary(summary: SubjectArchiveRow[], semester: PortalSemester): SubjectArchiveRow[] {
  const official = new Map(semester.courses.map((c) => [c.code, c]));
  return summary.map((row) => {
    const c = official.get(row.code.trim().toUpperCase());
    const points = c ? gradePoints(c.grade) : undefined;
    if (!c || points === undefined) return row;
    return { ...row, grade: c.grade, points, official: true };
  });
}
