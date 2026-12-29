import { sameOutput } from "./compare";
import type { Trace } from "./trace/watch";
import type { Case, CheckResult, Note, Problem, RunResult, Runner } from "./types";

/** Runs a program on some input. */
export type RunProgram = (code: string, stdin: string) => RunResult | Promise<RunResult>;

const shown = (s: string) => (s.length > 2000 ? `${s.slice(0, 2000)}\n…` : s);

/** Checks a program by running it and the worked answer on the same input. `watch` records a run to step through. */
export function programRunner(run: RunProgram, watch?: (code: string, stdin: string) => Trace): Runner {
  return {
    watch,
    run: async (_problem, code, stdin) => run(code, stdin),
    async check(problem: Problem, code: string): Promise<CheckResult> {
      if (problem.lang !== "c" && problem.lang !== "python") throw new Error(`Not a program: ${problem.id}`);
      const cases: Case[] = [];
      let notes: Note[] = [];
      for (const [i, stdin] of problem.tests.entries()) {
        const got = await run(code, stdin);
        const want = await run(problem.answer, stdin);
        notes = got.notes;
        cases.push({
          name: `Test ${i + 1}`,
          pass: !got.error && sameOutput(got.output, want.output),
          given: stdin.trimEnd(),
          want: shown(want.output),
          got: shown(got.output),
          error: got.error,
        });
        // A program that doesn't compile, or never ends, does the same on every test.
        if (got.error && (i === 0 || /Still running/.test(got.error.text))) break;
      }
      return { cases, notes };
    },
  };
}
