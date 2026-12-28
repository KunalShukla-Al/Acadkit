import type { Trace } from "./trace/watch";
import type { FromWorker, Job, Result, ToWorker } from "./worker";
import type { CheckResult, Lang, RunResult } from "./types";

/** Why a job gave no result, in words for the page. */
export class Halted extends Error {}

/** How long a job may run once its engine is ready. Each engine has a shorter limit of its own that names the line. */
const LIMIT_MS: Record<Lang, number> = { c: 30_000, asm: 5_000, python: 40_000, sql: 12_000 };

interface Waiting {
  resolve: (r: Result) => void;
  reject: (e: Error) => void;
  timer?: ReturnType<typeof setTimeout>;
}
interface Engine {
  lang: Lang;
  worker: Worker;
  ready: Promise<void>;
  /** Tells whoever waits for `ready` that it won't come. */
  giveUp: (e: Error) => void;
  waiting: Map<number, Waiting>;
}

let engine: Engine | null = null;
let nextId = 1;

const post = (e: Engine, m: ToWorker) => e.worker.postMessage(m);

function open(lang: Lang): Engine {
  if (engine?.lang === lang) return engine;
  closeEngine();
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, Waiting>();
  let giveUp!: Engine["giveUp"];
  const ready = new Promise<void>((resolve, reject) => {
    giveUp = reject;
    const failed = () => {
      const why = "This couldn't load. It needs the internet the first time.";
      reject(new Halted(why));
      if (engine === made) closeEngine(why);
    };
    worker.onerror = failed;
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === "ready") return resolve();
      if (data.type === "failed") return failed();
      const job = waiting.get(data.id);
      if (!job) return;
      waiting.delete(data.id);
      clearTimeout(job.timer);
      if (data.type === "done") job.resolve(data.result);
      else job.reject(new Halted(`Something went wrong while running this: ${data.text}`));
    };
  });
  // Whoever sends a job hears of a failed load; warming up alone doesn't report it.
  ready.catch(() => {});
  const made: Engine = { lang, worker, ready, giveUp, waiting };
  engine = made;
  post(made, { type: "open", lang });
  return made;
}

/** Get a language ready before it is needed. */
export function warmEngine(lang: Lang) {
  open(lang);
}

/** Stop whatever is running. The next job starts a new worker. */
export function closeEngine(why = "Stopped") {
  if (!engine) return;
  const { worker, giveUp, waiting } = engine;
  engine = null;
  worker.terminate();
  giveUp(new Halted(why));
  for (const w of waiting.values()) {
    clearTimeout(w.timer);
    w.reject(new Halted(why));
  }
}

async function send(lang: Lang, job: Job): Promise<Result> {
  const e = open(lang);
  await e.ready;
  if (engine !== e) throw new Halted("Stopped");
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      if (engine === e) closeEngine(`Still running after ${LIMIT_MS[lang] / 1000} seconds. Check that every loop can end`);
    }, LIMIT_MS[lang]);
    e.waiting.set(id, { resolve, reject, timer });
    post(e, { type: "job", id, job });
  });
}

export const runCode = (problem: Job["problem"], code: string, stdin = "") => send(problem.lang, { kind: "run", problem, code, stdin }) as Promise<RunResult>;
export const watchCode = (problem: Job["problem"], code: string, stdin = "") => send(problem.lang, { kind: "watch", problem, code, stdin }) as Promise<Trace>;
export const checkCode = (problem: Job["problem"], code: string) => send(problem.lang, { kind: "check", problem, code }) as Promise<CheckResult>;
