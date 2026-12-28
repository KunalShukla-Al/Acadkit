import type { CourseKey, Lang, Problem } from "./types";

export const COURSES: { key: CourseKey; name: string; language: string }[] = [
  { key: "DAA", name: "Design and Analysis of Algorithms", language: "C" },
  { key: "DBMS", name: "Database Management Systems", language: "SQL and PL/SQL" },
  { key: "AI", name: "Artificial Intelligence", language: "Python" },
  { key: "COA", name: "Computer Architecture", language: "machine programs" },
];

export const LANG_NAME: Record<Lang, string> = { c: "C", sql: "SQL", python: "Python", asm: "Machine program" };

const LOAD: Record<CourseKey, () => Promise<Problem[]>> = {
  DAA: async () => (await import("./problems/daa")).DAA,
  DBMS: async () => (await import("./problems/dbms")).DBMS,
  AI: async () => (await import("./problems/ai")).AI,
  COA: async () => (await import("./problems/coa")).COA,
};
const loaded = new Map<CourseKey, Promise<Problem[]>>();

/** A course's problems, in the order they are listed. The same promise each time, so a component can `use` it. */
export function problemsOf(key: CourseKey): Promise<Problem[]> {
  const had = loaded.get(key);
  if (had) return had;
  const made = LOAD[key]();
  loaded.set(key, made);
  made.catch(() => loaded.delete(key));
  return made;
}

const PREFIX: Record<string, CourseKey> = { daa: "DAA", sql: "DBMS", pl: "DBMS", ai: "AI", coa: "COA" };
export const courseOfProblem = (id: string): CourseKey | null => PREFIX[id.split("-")[0]] ?? null;

export type Show = "all" | "labs" | "asked" | "left";
export const SHOW: { value: Show; label: string }[] = [
  { value: "all", label: "All" },
  { value: "labs", label: "Lab programs" },
  { value: "asked", label: "In past papers" },
  { value: "left", label: "Not solved" },
];

export function pick(problems: Problem[], show: Show, solved: (id: string) => boolean): Problem[] {
  if (show === "labs") return problems.filter((p) => p.lab).sort((a, b) => a.lab! - b.lab!);
  if (show === "asked") return problems.filter((p) => p.papers).sort((a, b) => b.papers! - a.papers!);
  return show === "left" ? problems.filter((p) => !solved(p.id)) : problems;
}

/** "Lab 3 · in 6 past papers" */
export function whereFrom(p: Problem): string {
  return [p.lab && `Lab ${p.lab}`, p.papers && `in ${p.papers} past ${p.papers === 1 ? "paper" : "papers"}`].filter(Boolean).join(" · ");
}
