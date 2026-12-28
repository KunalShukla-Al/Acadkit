import { use } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, ChevronRight } from "lucide-react";
import { CoursePills, Pills } from "@/components/desk/course-pills";
import { COURSES, drillsOf, HAND_COURSES, handKey, pick, problemsOf, SHOW, whereFrom, type HandKey, type Show } from "@/gym/courses";
import { useGym } from "@/gym/progress";
import type { Problem } from "@/gym/types";
import { cn } from "@/lib/utils";

type Listed = Pick<Problem, "id" | "unit" | "title" | "lab" | "papers">;
type By = "code" | "hand";
const BY: { value: By; label: string }[] = [
  { value: "code", label: "Write programs" },
  { value: "hand", label: "Work by hand" },
];

/** The coding gym (docs/gym.md): the programs each course asks for, and the methods to work by hand. */
export default function Code() {
  const [params, setParams] = useSearchParams();
  const course = HAND_COURSES.find((c) => c.key === params.get("course")) ?? HAND_COURSES[0];
  const programs = COURSES.find((c) => c.key === course.key);
  const by: By = !programs || params.get("by") === "hand" ? "hand" : "code";
  const list = use<Listed[]>(by === "hand" ? drillsOf(course.key as HandKey) : problemsOf(programs!.key));
  const progress = useGym((s) => s.progress);
  const solved = (id: string) => !!progress[by === "hand" ? handKey(id) : id]?.solved;
  const options = SHOW.filter((s) => s.value !== "labs" || list.some((p) => p.lab));
  const show = options.find((s) => s.value === params.get("show"))?.value ?? "all";
  const shown = pick(list, show, solved);
  const done = list.filter((p) => solved(p.id)).length;
  const set = (key: string, value: string) =>
    setParams(
      (p) => {
        p.set(key, value);
        return p;
      },
      { replace: true }
    );
  // Labs and past papers have an order of their own; the rest go by unit.
  const groups: [string, Listed[]][] =
    show === "labs" || show === "asked" ? [["", shown]] : [...new Set(shown.map((p) => p.unit))].map((u) => [`Unit ${u}`, shown.filter((p) => p.unit === u)]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <CoursePills courses={HAND_COURSES} value={course.key} onChange={(k) => set("course", k)} />
      <div className="px-1">
        <div className="flex items-end justify-between gap-3">
          <p className="min-w-0 text-sm font-bold">
            {course.name} <span className="font-medium text-muted">{by === "hand" ? "by hand" : `in ${programs!.language}`}</span>
          </p>
          <p className="flex shrink-0 items-baseline gap-1.5">
            <span className="eyebrow text-muted">solved</span>{" "}
            <span className="text-lg font-extrabold leading-none tabular">
              {done}/{list.length}
            </span>
          </p>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className="h-full bg-brand transition-[width]" style={{ width: `${(done / list.length) * 100}%` }} />
        </div>
      </div>
      <div className="space-y-2 px-1">
        {programs && <Pills<By> options={BY} value={by} onChange={(v) => set("by", v)} label="How" />}
        <Pills<Show> options={options} value={show} onChange={(v) => set("show", v)} label="Show" />
      </div>
      {groups.map(([title, items]) => (
        <section key={title} aria-label={title || "Problems"} className="space-y-2">
          {title && <h2 className="eyebrow px-1 text-muted">{title}</h2>}
          <ul className="card divide-y overflow-hidden p-0">
            {items.map((p) => (
              <li key={p.id}>
                <Row to={by === "hand" ? `/desk/code/hand/${p.id}` : `/desk/code/${p.id}`} item={p} solved={solved(p.id)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!shown.length && <p className="card px-4 py-8 text-center text-sm font-medium text-muted">{by === "hand" ? "Every sheet here is solved." : "Every problem here is solved."}</p>}
    </div>
  );
}

function Row({ to, item, solved }: { to: string; item: Listed; solved: boolean }) {
  const from = whereFrom(item);
  return (
    <Link to={to} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2/50">
      <span
        className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", solved && "border-transparent bg-brand text-brand-ink")}
        role="img"
        aria-label={solved ? "Solved" : "Not solved"}
      >
        {solved && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{item.title}</span>
        {from && <span className="block text-xs font-medium text-muted">{from}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
    </Link>
  );
}
