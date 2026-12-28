import type { Case, Runner } from "../types";
import { runAsm, type AsmResult } from "./index";

const values = (v: Record<string, number>) =>
  Object.entries(v)
    .map(([k, n]) => `${k} = ${n}`)
    .join(", ");
const trace = (r: AsmResult) => r.steps.map((s) => `${s.text.padEnd(18)} ${s.after}`).join("\n");

export const asmRunner: Runner = {
  async run(problem, code) {
    if (problem.lang !== "asm") throw new Error(`Not a machine program: ${problem.id}`);
    const r = runAsm(problem.machine, code, problem.tests[0]);
    return { output: `${values(problem.tests[0])}\n\n${trace(r)}`, tables: [], error: r.error, notes: [] };
  },
  async check(problem, code) {
    if (problem.lang !== "asm") throw new Error(`Not a machine program: ${problem.id}`);
    const cases: Case[] = [];
    for (const [i, vars] of problem.tests.entries()) {
      const { result } = problem;
      const got = runAsm(problem.machine, code, vars);
      const want = runAsm(problem.machine, problem.answer, vars).memory[result];
      const has = got.memory[result];
      cases.push({
        name: `Test ${i + 1}`,
        pass: !got.error && has !== undefined && Math.abs(has - want) < 1e-9,
        given: values(vars),
        want: `${result} = ${want}`,
        got: has === undefined ? `${result} is never given a value` : `${result} = ${has}`,
        error: got.error,
      });
      if (got.error) break;
    }
    return { cases, notes: [] };
  },
};
