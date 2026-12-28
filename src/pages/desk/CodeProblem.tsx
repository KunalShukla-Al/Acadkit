import { use, useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Footprints, ListChecks, Play, RotateCcw, Square } from "lucide-react";
import { Editor, type EditorHandle } from "@/components/gym/editor";
import { CheckOutput, Printed, RunOutput, TableView } from "@/components/gym/results";
import { Steps } from "@/components/gym/steps";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { checkCode, closeEngine, runCode, warmEngine, watchCode } from "@/gym/client";
import { courseOfProblem, LANG_NAME, PAIRS, problemsOf, whereFrom } from "@/gym/courses";
import { EXAMPLES } from "@/gym/problems/examples";
import { saveCode, savedCode, useGym } from "@/gym/progress";
import { tableNames, TABLES } from "@/gym/sql/tables";
import type { Trace } from "@/gym/trace/watch";
import type { CheckResult, CourseKey, Problem, RunResult, SqlProblem, Table } from "@/gym/types";
import { useMediaQuery, WIDE } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

/** One problem of the coding gym: what to write, an editor, and its result. */
export default function CodeProblem() {
  const { id = "" } = useParams();
  const course = courseOfProblem(id);
  // The engine stays open from one problem to the next, and goes with the page.
  useEffect(() => () => closeEngine(), []);
  if (!course) return <Navigate to="/desk/code" replace />;
  return <Open course={course} id={id} />;
}

function Open({ course, id }: { course: CourseKey; id: string }) {
  const problems = use(problemsOf(course));
  const at = problems.findIndex((p) => p.id === id);
  if (at < 0) return <Navigate to={`/desk/code?course=${course}`} replace />;
  return <Workbench key={id} course={course} problem={problems[at]} before={problems[at - 1]} after={problems[at + 1]} />;
}

/** The line of the starter where the writing begins: the first that isn't in the answer. */
function toWrite({ starter, answer }: Problem): number {
  const theirs = answer.split("\n");
  const at = starter.split("\n").findIndex((line, i) => line !== theirs[i]);
  return Math.max(at, 0) + 1;
}

type Kind = "run" | "check" | "watch";
type Outcome = { kind: "run"; result: RunResult } | { kind: "check"; result: CheckResult } | { kind: "watch"; result: Trace; code: string };

function Workbench({ course, problem, before, after }: { course: CourseKey; problem: Problem; before?: Problem; after?: Problem }) {
  const editor = useRef<EditorHandle>(null);
  const results = useRef<HTMLElement>(null);
  const [initial] = useState(() => savedCode(problem.id) ?? problem.starter);
  const program = problem.lang === "c" || problem.lang === "python";
  const [stdin, setStdin] = useState(program ? problem.tests[0] : "");
  const [busy, setBusy] = useState<Kind | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const progress = useGym((s) => s.progress[problem.id]);
  const setProgress = useGym((s) => s.set);
  const from = whereFrom(problem);
  const wide = useMediaQuery(WIDE);
  const hand = PAIRS.find(([program]) => program === problem.id)?.[1];

  const start = async (kind: Kind) => {
    if (busy) return;
    setBusy(kind);
    const code = editor.current?.text() ?? initial;
    let next: Outcome;
    try {
      if (kind === "check") next = { kind, result: await checkCode(problem, code) };
      else if (kind === "watch") next = { kind, result: await watchCode(problem, code, stdin), code };
      else next = { kind, result: await runCode(problem, code, stdin) };
    } catch (e) {
      next = { kind: "run", result: { output: "", tables: [], notes: [], error: { text: e instanceof Error ? e.message : String(e) } } };
    }
    setOutcome(next);
    setBusy(null);
    // While stepping, the line that stops it is marked when the steps reach it.
    const fault = next.kind === "run" ? next.result.error : next.kind === "check" ? next.result.cases.find((c) => c.error)?.error : undefined;
    editor.current?.mark(fault?.line ?? null);
    if (next.kind === "check" && next.result.cases.length > 0 && next.result.cases.every((c) => c.pass)) setProgress(problem.id, { solved: true });
  };
  // A result below the window comes up into it.
  useEffect(() => {
    // On a wide window the steps are beside the editor, already in view.
    if (!outcome || (outcome.kind === "watch" && wide)) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    results.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [outcome, wide]);
  const goTo = (line: number) => editor.current?.goTo(line);
  const stepping = outcome?.kind === "watch" && !busy;
  // A new recording starts from its first step.
  const steps = stepping && <Steps key={outcome.result.steps.length + outcome.result.output} trace={outcome.result} code={outcome.code} goTo={goTo} onLine={(line) => editor.current?.follow(line)} onClose={() => setOutcome(null)} />;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 px-1">
        <Link
          to={`/desk/code?course=${course}`}
          aria-label="Back to the problems"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted hover:text-ink"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h2 className="text-balance text-xl font-extrabold leading-tight tracking-tight lg:text-2xl">{problem.title}</h2>
          <p className="text-xs font-medium text-muted">{[`${course} unit ${problem.unit}`, from, progress?.solved && "solved"].filter(Boolean).join(" · ")}</p>
        </div>
        <Step to={before} label="Previous problem" icon={ChevronLeft} />
        <Step to={after} label="Next problem" icon={ChevronRight} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          {wide && steps && (
            <section className="card overflow-hidden p-0" aria-label="Step by step">
              {steps}
            </section>
          )}
          <section className="card space-y-3 p-4" aria-label="The problem">
            <p className="text-[15px] font-medium leading-relaxed">{problem.ask}</p>
            {program && (
              <>
                <Sample label="For this input" text={problem.tests[0]} />
                <Sample label="it prints" text={EXAMPLES[problem.id]} />
              </>
            )}
            {problem.lang === "sql" && problem.tables && (
              <ul className="space-y-0.5 font-mono text-[13px] leading-relaxed">
                {TABLES[problem.tables].about.match(/\w+\([^)]*\)/g)!.map((t) => (
                  <li key={t} className="wrap-break-word">
                    <span className="font-bold">{t.slice(0, t.indexOf("("))}</span>
                    {t.slice(t.indexOf("("))}
                  </li>
                ))}
              </ul>
            )}
            {hand && (
              <Link to={`/desk/code/hand/${hand}`} className="inline-block text-sm font-bold underline underline-offset-2">
                Work it by hand
              </Link>
            )}
          </section>
          {problem.lang === "sql" && problem.tables && (
            <section className="card overflow-hidden p-0">
              <Disclosure title="See the rows">
                <TableRows problem={problem} />
              </Disclosure>
            </section>
          )}
          <Help problem={problem} />
        </div>

        <div className="space-y-4">
          <section className="card overflow-hidden p-0" aria-label="Editor">
            <div className="flex items-center gap-2 border-b px-3 py-2">
              <span className="min-w-0 truncate pl-1 text-sm font-bold">{LANG_NAME[problem.lang]}</span>
              <span className="min-w-0 flex-1 truncate pl-1 text-xs font-medium text-muted">
                <span className="hidden lg:inline">⌘↵ runs, ⌘⇧↵ checks</span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Start over"
                title="Start over (undo brings your code back)"
                onClick={() => editor.current?.replace(problem.starter)}
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
              {busy ? (
                <Button variant="danger" size="sm" onClick={() => closeEngine()}>
                  <Square className="h-3.5 w-3.5" />
                  Stop
                </Button>
              ) : (
                <>
                  {program && (
                    <Button variant="secondary" size="sm" title="Step through it line by line" aria-label="Step through" onClick={() => void start("watch")}>
                      <Footprints className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Step</span>
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" title="Run (⌘ Return)" onClick={() => void start("run")}>
                    <Play className="h-3.5 w-3.5" />
                    Run
                  </Button>
                  <Button size="sm" title="Check (⌘ Shift Return)" onClick={() => void start("check")}>
                    <ListChecks className="h-4 w-4" />
                    Check
                  </Button>
                </>
              )}
            </div>
            <Editor
              ref={editor}
              lang={problem.lang}
              initial={initial}
              startLine={initial === problem.starter ? toWrite(problem) : 1}
              onChange={(text) => {
                saveCode(problem.id, text === problem.starter ? null : text);
                // The steps were of the code as it was.
                setOutcome((o) => (o?.kind === "watch" ? null : o));
              }}
              onRun={() => void start("run")}
              onCheck={() => void start("check")}
              onFocus={() => warmEngine(problem.lang)}
            />
            {program && (
              <label className="block border-t px-4 py-3">
                <span className="text-xs font-bold text-muted">Input for Run and Step</span>
                <textarea
                  value={stdin}
                  onChange={(e) => setStdin(e.target.value)}
                  rows={Math.min(4, stdin.trimEnd().split("\n").length)}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  className="mt-1 block w-full resize-y rounded-xl border bg-surface-2/60 px-3 py-2 font-mono text-[16px] leading-relaxed text-ink lg:text-[13px]"
                />
              </label>
            )}
          </section>

          <section ref={results} className={cn("card scroll-mb-28 overflow-hidden p-0 lg:scroll-mb-6", !busy && !outcome && "hidden lg:block")} aria-label="Result" role={steps ? undefined : "status"}>
            {busy ? (
              <Working lang={problem.lang} kind={busy} />
            ) : steps && !wide ? (
              steps
            ) : outcome?.kind === "run" ? (
              <RunOutput result={outcome.result} lang={problem.lang} onLine={goTo} />
            ) : outcome?.kind === "check" ? (
              <CheckOutput key={JSON.stringify(outcome.result.cases.map((c) => c.pass))} result={outcome.result} onLine={goTo} />
            ) : (
              <p className="p-4 text-sm font-medium text-muted">Run shows what your code does. {program && "Step shows it line by line. "}Check tries it on every test.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Sample({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-bold text-muted">{label}</p>
      <Printed text={text} />
    </div>
  );
}

function Step({ to, label, icon: Icon }: { to?: Problem; label: string; icon: typeof ChevronLeft }) {
  if (!to) return null;
  return (
    <Link to={`/desk/code/${to.id}`} aria-label={`${label}: ${to.title}`} title={to.title} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted hover:text-ink">
      <Icon className="h-5 w-5" />
    </Link>
  );
}

/** What a run is doing. SQL and Python fetch their engine the first time, which takes a while on a slow connection. */
function Working({ lang, kind }: { lang: Problem["lang"]; kind: Kind }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 1500);
    return () => clearTimeout(timer);
  }, []);
  const fetching = slow && (lang === "sql" || lang === "python");
  return (
    <p className="p-4 text-sm font-medium text-muted">
      {{ run: "Running", check: "Checking", watch: "Recording" }[kind]}…{fetching && ` The first time, this fetches ${LANG_NAME[lang]} (up to ${lang === "sql" ? 10 : 6} MB).`}
    </p>
  );
}

/** The rows of a problem's tables, read from the database itself. */
function TableRows({ problem }: { problem: SqlProblem }) {
  const [rows, setRows] = useState<{ names: string[]; tables: Table[] } | string>("Loading…");
  useEffect(() => {
    let open = true;
    const names = tableNames(problem.tables!);
    runCode(problem, names.map((n) => `SELECT * FROM ${n};`).join("\n")).then(
      (r) => open && setRows({ names, tables: r.tables }),
      (e: Error) => open && setRows(e.message)
    );
    return () => {
      open = false;
    };
  }, [problem]);
  return (
    <div className="space-y-3 px-4 pb-4">
      {typeof rows === "string" ? <p className="text-sm font-medium text-muted">{rows}</p> : rows.tables.map((t, i) => <TableView key={rows.names[i]} name={rows.names[i]} table={t} />)}
    </div>
  );
}

/** The hints one by one, and the worked answer whenever it is wanted. */
function Help({ problem }: { problem: Problem }) {
  const progress = useGym((s) => s.progress[problem.id]);
  const set = useGym((s) => s.set);
  const shown = Math.min(progress?.hints ?? 0, problem.hints.length);
  const all = shown === problem.hints.length;
  const answer = !!progress?.answer;
  return (
    <section className="card space-y-3 p-4" aria-label="Help">
      {shown > 0 && (
        <ol className="space-y-2.5">
          {problem.hints.slice(0, shown).map((h, i) => (
            <li key={i} className="flex gap-2.5 text-sm font-medium leading-relaxed">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-extrabold">{i + 1}</span>
              <span className="min-w-0">{h}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        {!all && (
          <Button variant="secondary" size="sm" onClick={() => set(problem.id, { hints: shown + 1 })}>
            {shown ? "Next hint" : "Give me a hint"} ({shown + 1} of {problem.hints.length})
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => set(problem.id, { answer: !answer })} aria-expanded={answer}>
          {answer ? "Hide the answer" : "Show the answer"}
        </Button>
      </div>
      {answer && <Answer code={problem.answer} />}
      {problem.exam && (answer || progress?.solved) && (
        <p className="border-t pt-3 text-sm font-medium leading-relaxed">
          <span className="font-extrabold">In the exam: </span>
          {problem.exam}
        </p>
      )}
    </section>
  );
}

function Answer({ code }: { code: string }) {
  return (
    <pre tabIndex={0} aria-label="The answer" className="max-h-[70vh] overflow-auto whitespace-pre-wrap rounded-xl bg-surface-2/60 px-3 py-2.5 font-mono text-[13px] leading-relaxed [font-variant-ligatures:none]">
      {code.trimEnd()}
    </pre>
  );
}
