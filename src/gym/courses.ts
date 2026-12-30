import type { Drill } from "./trace/kit";
import type { CourseKey, Lang, Problem } from "./types";

/** The courses with something to work by hand. Probability and Statistics has nothing to program. */
export type HandKey = CourseKey | "PS";
export const COURSES: { key: CourseKey; name: string; language: string }[] = [
  { key: "DAA", name: "Design and Analysis of Algorithms", language: "C" },
  { key: "DBMS", name: "Database Management Systems", language: "SQL and PL/SQL" },
  { key: "AI", name: "Artificial Intelligence", language: "Python" },
  { key: "DIP", name: "Digital Image Processing", language: "Python" },
];

export const HAND_COURSES: { key: HandKey; name: string }[] = [...COURSES, { key: "PS", name: "Probability and Statistics" }];

export const LANG_NAME: Record<Lang, string> = { c: "C", sql: "SQL", python: "Python" };

const LOAD: Record<CourseKey, () => Promise<Problem[]>> = {
  DAA: async () => (await import("./problems/daa")).DAA,
  DBMS: async () => (await import("./problems/dbms")).DBMS,
  AI: async () => (await import("./problems/ai")).AI,
  DIP: async () => (await import("./problems/dip")).DIP,
};
const LOAD_HAND: Record<HandKey, () => Promise<Drill[]>> = {
  DAA: async () => (await import("./trace/daa")).DAA,
  DBMS: async () => (await import("./trace/dbms")).DBMS,
  AI: async () => (await import("./trace/ai")).AI,
  DIP: async () => (await import("./trace/dip")).DIP,
  PS: async () => (await import("./trace/ps")).PS,
};

/** Loads each key once. The same promise each time, so a component can `use` it. */
function once<K, V>(load: (key: K) => Promise<V>): (key: K) => Promise<V> {
  const loaded = new Map<K, Promise<V>>();
  return (key) => {
    const had = loaded.get(key);
    if (had) return had;
    const made = load(key);
    loaded.set(key, made);
    made.catch(() => loaded.delete(key));
    return made;
  };
}
/** A course's problems, in the order they are listed. */
export const problemsOf = once((key: CourseKey) => LOAD[key]());
/** A course's sheets to work by hand, in the order they are listed. */
export const drillsOf = once((key: HandKey) => LOAD_HAND[key]());

const PREFIX: Record<string, CourseKey> = { daa: "DAA", sql: "DBMS", pl: "DBMS", ai: "AI", dip: "DIP" };
export const courseOfProblem = (id: string): CourseKey | null => PREFIX[id.split("-")[0]] ?? null;

const HAND_PREFIX: Record<string, HandKey> = { daa: "DAA", dbms: "DBMS", ai: "AI", dip: "DIP", ps: "PS" };
export const courseOfDrill = (id: string): HandKey | null => HAND_PREFIX[id.split("-")[0]] ?? null;
/** A sheet's progress is kept beside the programs', whose ids can be the same. */
export const handKey = (id: string) => `hand:${id}`;

/** Programs whose method can also be worked by hand: the problem, then the sheet. */
export const PAIRS: [string, string][] = [
  ["daa-insertion", "daa-insertion"],
  ["daa-merge", "daa-merge"],
  ["daa-quick", "daa-quick"],
  ["daa-binary", "daa-bsearch"],
  ["daa-subarray", "daa-maxsub"],
  ["daa-strassen", "daa-strassen"],
  ["daa-huffman", "daa-huffman"],
  ["daa-fracknap", "daa-fknap"],
  ["daa-knapsack", "daa-01knap"],
  ["daa-kruskal", "daa-kruskal"],
  ["daa-prim", "daa-prim"],
  ["daa-mcm", "daa-mcm"],
  ["daa-lcs", "daa-lcs"],
  ["daa-obst", "daa-obst"],
  ["daa-queens", "daa-queens"],
  ["daa-subsets", "daa-subset"],
  ["daa-tsp", "daa-tsp"],
  ["daa-floyd", "daa-floyd"],
  ["daa-bfs", "daa-bfs"],
  ["daa-dfs", "daa-dfs"],
  ["daa-rabin", "daa-rk"],
  ["daa-hiring", "daa-hiring"],
  ["daa-cover", "daa-cover"],
  ["ai-bfs", "ai-bfs"],
  ["ai-dfs", "ai-dfs"],
  ["ai-ucs", "ai-ucs"],
  ["ai-greedy", "ai-greedy"],
  ["ai-astar", "ai-astar"],
  ["ai-puzzle", "ai-puzzle"],
  ["ai-tictactoe", "ai-tictac"],
  ["ai-minimax", "ai-minimax"],
  ["ai-alphabeta", "ai-alphabeta"],
  ["ai-colouring", "ai-colour"],
  ["ai-truth", "ai-truth"],
  ["ai-unify", "ai-unify"],
  ["ai-bayes", "ai-bayes"],
  ["dip-size", "dip-size"],
  ["dip-distance", "dip-distance"],
  ["dip-hsi", "dip-hsi"],
  ["dip-dft", "dip-dft"],
  ["dip-points", "dip-points"],
  ["dip-histeq", "dip-histeq"],
  ["dip-match", "dip-match"],
  ["dip-mean", "dip-smooth"],
  ["dip-laplacian", "dip-sharpen"],
  ["dip-means", "dip-means"],
  ["dip-order", "dip-order"],
  ["dip-wiener", "dip-wiener"],
  ["dip-lbp", "dip-lbp"],
  ["dip-glcm", "dip-glcm"],
  ["dip-huffman", "dip-huffman"],
  ["dip-runs", "dip-predict"],
  ["dip-pca", "dip-pca"],
  ["dip-iou", "dip-iou"],
];

export type Show = "all" | "labs" | "asked" | "left";
export const SHOW: { value: Show; label: string }[] = [
  { value: "all", label: "All" },
  { value: "labs", label: "Lab programs" },
  { value: "asked", label: "In past papers" },
  { value: "left", label: "Not solved" },
];

/** Anything the lists show: a program to write or a sheet to work. */
type Listed = Pick<Problem, "id" | "unit" | "title" | "lab" | "papers">;
export function pick<P extends Listed>(problems: P[], show: Show, solved: (id: string) => boolean): P[] {
  if (show === "labs") return problems.filter((p) => p.lab).sort((a, b) => a.lab! - b.lab!);
  if (show === "asked") return problems.filter((p) => p.papers).sort((a, b) => b.papers! - a.papers!);
  return show === "left" ? problems.filter((p) => !solved(p.id)) : problems;
}

/** "Lab 3 · in 6 past papers" */
export function whereFrom(p: Pick<Problem, "lab" | "papers">): string {
  return [p.lab && `Lab ${p.lab}`, p.papers && `in ${p.papers} past ${p.papers === 1 ? "paper" : "papers"}`].filter(Boolean).join(" · ");
}
