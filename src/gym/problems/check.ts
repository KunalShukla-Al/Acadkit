import type { Problem, Runner } from "../types";
import { EXAMPLES } from "./examples";

/** What is wrong with a problem as it is written: its answer must pass, its starter must not. Used by the tests. */
export async function problemFaults(problem: Problem, runner: Runner): Promise<string[]> {
  const faults: string[] = [];
  const answer = await runner.check(problem, problem.answer);
  for (const c of answer.cases) if (!c.pass) faults.push(`${c.name}: ${c.error?.text ?? c.why ?? `${c.got} for ${c.want}`}`);
  if (!answer.cases.length) faults.push("nothing is checked");
  if ((problem.lang === "c" || problem.lang === "python") && answer.cases[0].want?.replace(/[ \t]+$/gm, "").trimEnd() !== EXAMPLES[problem.id]) faults.push("examples.ts doesn't show what it prints");
  const starter = await runner.check(problem, problem.starter);
  if (starter.cases.every((c) => c.pass)) faults.push("the starter already passes");
  if (problem.hints.length < 1) faults.push("no hints");
  if (/\t/.test(problem.starter + problem.answer)) faults.push("a tab in the code");
  return faults;
}
