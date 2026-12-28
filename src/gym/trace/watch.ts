/** A recorded run of a program, to step through: what every variable held before each line. */
import type { Fault } from "../types";

/** A value as it is drawn. The same object is reused while nothing changes, so a change can be seen by comparing. */
export type View =
  | { k: "one"; v: string }
  /** Boxes in a row. Null hasn't been given a value. */
  | { k: "row"; cells: (string | null)[]; more?: boolean }
  | { k: "grid"; rows: (string | null)[][]; head?: string[]; more?: boolean }
  | { k: "pairs"; pairs: [string, string][]; more?: boolean };

export interface Var {
  name: string;
  view: View;
  /** Whose array this is, when it came in from somewhere else. */
  note?: string;
}
/** One call that hasn't come back yet. */
export interface Frame {
  fn: string;
  vars: Var[];
}
export interface Step {
  /** The line about to run, or 0 once the program has ended. */
  line: number;
  /** The newest call first. */
  frames: Frame[];
  /** Calls left out of `frames`, when there are many. */
  hidden?: number;
  /** What malloc() gave, for programs that link things together. */
  heap?: Var[];
  /** How much had been printed. */
  out: number;
  /** Calls that came back since the last step. */
  said?: string[];
}
export interface Trace {
  steps: Step[];
  output: string;
  error?: Fault;
  /** The run was longer than what is kept. */
  more: boolean;
  /** For each function's arrays, the variables used inside their [ ]. */
  uses: Record<string, Record<string, string[]>>;
}

export const MOST_STEPS = 2000;
