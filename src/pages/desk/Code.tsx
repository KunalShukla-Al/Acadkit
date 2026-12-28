import { use } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, ChevronRight } from "lucide-react";
import { CoursePills, Pills } from "@/components/desk/course-pills";
import { COURSES, pick, problemsOf, SHOW, whereFrom, type Show } from "@/gym/courses";
import { useGym } from "@/gym/progress";
import type { Problem } from "@/gym/types";
import { cn } from "@/lib/utils";

/** The coding gym (docs/gym.md): the programs each course asks for, to write and check here. */
export default function Code() {
  const [params, setParams] = useSearchParams();
  const course = COURSES.find((c) => c.key === params.get("course")) ?? COURSES[0];
  const problems = use(problemsOf(course.key));
  const progress = useGym((s) => s.progress);
  const solved = (id: string) => !!progress[id]?.solved;
  const options = SHOW.filter((s) => s.value !== "labs" || problems.some((p) => p.lab));
  const show = options.find((s) => s.value === params.get("show"))?.value ?? "all";
  const shown = pick(problems, show, solved);
  const done = problems.filter((p) => solved(p.id)).length;
  const set = (key: string, value: string) =>
    setParams(
      (p) => {
        p.set(key, value);
        return p;
      },
      { replace: true }
    );
  // Labs and past papers have an order of their own; the rest go by unit.
  const groups: [string, Problem[]][] =
    show === "labs" || show === "asked" ? [["", shown]] : [...new Set(shown.map((p) => p.unit))].map((u) => [`Unit ${u}`, shown.filter((p) => p.unit === u)]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <CoursePills courses={COURSES} value={course.key} onChange={(k) => set("course", k)} />
      <div className="px-1">
        <div className="flex items-end justify-between gap-3">
          <p className="min-w-0 text-sm font-bold">
            {course.name} <span className="font-medium text-muted">in {course.language}</span>
          </p>
          <p className="flex shrink-0 items-baseline gap-1.5">
            <span className="eyebrow text-muted">solved</span>{" "}
            <span className="text-lg font-extrabold leading-none tabular">
              {done}/{problems.length}
            </span>
          </p>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className="h-full bg-brand transition-[width]" style={{ width: `${(done / problems.length) * 100}%` }} />
        </div>
      </div>
      <div className="px-1">
        <Pills<Show> options={options} value={show} onChange={(v) => set("show", v)} label="Show" />
      </div>
      {groups.map(([title, list]) => (
        <section key={title} aria-label={title || "Problems"} className="space-y-2">
          {title && <h2 className="eyebrow px-1 text-muted">{title}</h2>}
          <ul className="card divide-y overflow-hidden p-0">
            {list.map((p) => (
              <li key={p.id}>
                <Row problem={p} solved={solved(p.id)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!shown.length && <p className="card px-4 py-8 text-center text-sm font-medium text-muted">Every problem here is solved.</p>}
    </div>
  );
}

function Row({ problem, solved }: { problem: Problem; solved: boolean }) {
  const from = whereFrom(problem);
  return (
    <Link to={`/desk/code/${problem.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2/50">
      <span
        className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", solved && "border-transparent bg-brand text-brand-ink")}
        role="img"
        aria-label={solved ? "Solved" : "Not solved"}
      >
        {solved && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{problem.title}</span>
        {from && <span className="block text-xs font-medium text-muted">{from}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
    </Link>
  );
}
