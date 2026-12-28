import type { MachineKind } from "./asm";
import type { Trace } from "./trace/watch";

export type CourseKey = "DAA" | "DBMS" | "AI" | "COA";
export type Lang = "c" | "sql" | "python" | "asm";

interface Base {
  /** Kept in the browser beside the code written for it, so it never changes. */
  id: string;
  unit: number;
  title: string;
  /** Which lab it is, for the courses that have one. */
  lab?: number;
  /** How many past papers have a written question on this topic. */
  papers?: number;
  /** What to write, in plain words. */
  ask: string;
  starter: string;
  /** Small steps towards it, shown one at a time. */
  hints: string[];
  answer: string;
  /** What to say or write about it in the exam. */
  exam?: string;
}

/** A program that reads what is typed in and prints its answer. */
export interface ProgramProblem extends Base {
  lang: "c" | "python";
  tests: string[];
}

export interface SqlProblem extends Base {
  lang: "sql";
  /** The tables it starts with (sql/tables.ts), or none. */
  tables?: string;
  /** More rows for a second check, so an answer can't fit one set of rows by luck. */
  more?: string;
  /** What is compared: the last result, in any order or as sorted; the printed lines; or what `after` finds. */
  judge: "rows" | "sorted" | "output" | "after";
  /** Statements run afterwards. One that should be refused counts as right when it is. */
  after?: string[];
}

export interface AsmProblem extends Base {
  lang: "asm";
  machine: MachineKind;
  /** Values to try it with. */
  tests: Record<string, number>[];
  /** Where the result must end up. */
  result: string;
}

export type Problem = ProgramProblem | SqlProblem | AsmProblem;

export interface Fault {
  text: string;
  line?: number;
}
export interface Note {
  line: number;
  text: string;
}
export interface Table {
  columns: string[];
  rows: (string | null)[][];
}

/** What one run of someone's code gave. */
export interface RunResult {
  output: string;
  tables: Table[];
  error?: Fault;
  notes: Note[];
}

/** One test of an answer. */
export interface Case {
  name: string;
  pass: boolean;
  /** What was typed in, or the values used. */
  given?: string;
  want?: string;
  got?: string;
  wantTable?: Table;
  gotTable?: Table;
  /** Why it isn't right, when more can be said than "different". */
  why?: string;
  error?: Fault;
}
export interface CheckResult {
  cases: Case[];
  notes: Note[];
}

/** What each language can do; the workers and the tests share it. */
export interface Runner {
  run(problem: Problem, code: string, stdin: string): Promise<RunResult>;
  check(problem: Problem, code: string): Promise<CheckResult>;
  /** Records a run to step through, in the languages that can. */
  watch?(code: string, stdin: string): Trace;
}
