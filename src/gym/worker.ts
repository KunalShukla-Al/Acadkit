/**
 * Runs one language's programs away from the page, so a loop that never ends can't freeze it: the page stops the
 * worker instead (client.ts). Each language's engine loads only when a worker for it starts.
 */
import type { Trace } from "./trace/watch";
import type { CheckResult, Lang, Problem, Runner, RunResult } from "./types";

export type Job = { kind: "run"; problem: Problem; code: string; stdin: string } | { kind: "watch"; problem: Problem; code: string; stdin: string } | { kind: "check"; problem: Problem; code: string };
export type Result = RunResult | CheckResult | Trace;
export type ToWorker = { type: "open"; lang: Lang } | { type: "job"; id: number; job: Job };
export type FromWorker = { type: "ready" } | { type: "failed"; text: string } | { type: "done"; id: number; result: Result } | { type: "broke"; id: number; text: string };

async function load(lang: Lang): Promise<Runner> {
  switch (lang) {
    case "c":
      return (await import("./c/runner")).cRunner;
    case "asm":
      return (await import("./asm/runner")).asmRunner;
    case "python": {
      const [{ loadPyodide }, { pythonRunner }] = await Promise.all([import("pyodide"), import("./python/runner")]);
      return pythonRunner(await loadPyodide({ indexURL: __PYODIDE_URL__ }));
    }
    case "sql": {
      const [{ PGlite }, { sqlRunner }] = await Promise.all([import("@electric-sql/pglite"), import("./sql/runner")]);
      return sqlRunner(await PGlite.create());
    }
  }
}

async function does(runner: Runner, job: Job): Promise<Result> {
  if (job.kind === "check") return runner.check(job.problem, job.code);
  if (job.kind === "run") return runner.run(job.problem, job.code, job.stdin);
  if (!runner.watch) throw new Error(`${job.problem.lang} can't be stepped through`);
  return runner.watch(job.code, job.stdin);
}

const send = (m: FromWorker) => self.postMessage(m);
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

let engine: Promise<Runner> | null = null;
/** One job at a time: SQL's jobs share a database. */
let turn: Promise<void> = Promise.resolve();

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === "open") {
    engine = load(data.lang);
    engine.then(
      () => send({ type: "ready" }),
      (e) => send({ type: "failed", text: said(e) })
    );
    return;
  }
  const { id, job } = data;
  turn = turn.then(async () => {
    try {
      const runner = await engine!;
      const result = await does(runner, job);
      send({ type: "done", id, result });
    } catch (e) {
      send({ type: "broke", id, text: said(e) });
    }
  });
};
