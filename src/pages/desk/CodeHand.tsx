import { use, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Dices } from "lucide-react";
import { GivenParts, GridTable, type Mark } from "@/components/gym/sheet";
import { Button } from "@/components/ui/button";
import { courseOfDrill, drillsOf, handKey, PAIRS, whereFrom, type HandKey } from "@/gym/courses";
import { useGym } from "@/gym/progress";
import { asks, Dice, right, type Drill } from "@/gym/trace/kit";
import { fresh, savedWork, saveWork, type Sheetwork } from "@/gym/trace/saved";
import { cn } from "@/lib/utils";

/** One method worked by hand: a question with its own numbers, and its steps to fill in and have marked. */
export default function CodeHand() {
  const { id = "" } = useParams();
  const course = courseOfDrill(id);
  if (!course) return <Navigate to="/desk/code?by=hand" replace />;
  return <Open course={course} id={id} />;
}

function Open({ course, id }: { course: HandKey; id: string }) {
  const drills = use(drillsOf(course));
  const at = drills.findIndex((d) => d.id === id);
  if (at < 0) return <Navigate to={`/desk/code?by=hand&course=${course}`} replace />;
  return <Worksheet key={id} course={course} drill={drills[at]} before={drills[at - 1]} after={drills[at + 1]} />;
}

function Worksheet({ course, drill, before, after }: { course: HandKey; drill: Drill; before?: Drill; after?: Drill }) {
  const [work, setWork] = useState(() => savedWork(drill.id));
  // Cells being typed in; every other filled cell is marked.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const solved = useGym((s) => !!s.progress[handKey(drill.id)]?.solved);
  const setProgress = useGym((s) => s.set);
  const sheet = useMemo(() => drill.make(new Dice(work.seed)), [drill, work.seed]);
  const cells = useMemo(() => asks(sheet), [sheet]);
  const program = PAIRS.find(([, hand]) => hand === drill.id)?.[0];

  const isRight = (w: Sheetwork, key: string) => right(cells.find((c) => c.key === key)!.ask, w.typed[key] ?? "");
  const settled = (key: string) => work.shown.includes(key) || (!open.has(key) && isRight(work, key));
  const mark = (key: string): Mark => (work.shown.includes(key) ? "shown" : open.has(key) || !work.typed[key]?.trim() ? null : isRight(work, key) ? "right" : "wrong");
  const good = cells.filter((c) => settled(c.key)).length;
  const next = cells.find((c) => !settled(c.key));

  const update = (w: Sheetwork) => {
    setWork(w);
    saveWork(drill.id, w);
    if (!w.shown.length && cells.every((c) => isRight(w, c.key))) setProgress(handKey(drill.id), { solved: true });
  };
  const change = (key: string, text: string) => {
    const pickOne = !!cells.find((c) => c.key === key)!.ask.options;
    setOpen((o) => {
      const now = new Set(o);
      if (pickOne) now.delete(key);
      else now.add(key);
      return now;
    });
    update({ ...work, typed: { ...work.typed, [key]: text } });
  };
  const leave = (key: string) =>
    setOpen((o) => {
      const now = new Set(o);
      now.delete(key);
      return now;
    });
  const showStep = () => {
    if (!next) return;
    const row = cells.filter((c) => c.row === next.row && !settled(c.key));
    update({ ...work, shown: [...work.shown, ...row.map((c) => c.key)], typed: { ...work.typed, ...Object.fromEntries(row.map((c) => [c.key, c.ask.want])) } });
  };
  const again = () => {
    setOpen(new Set());
    const w = fresh();
    setWork(w);
    saveWork(drill.id, w);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 px-1">
        <Link to={`/desk/code?by=hand&course=${course}`} aria-label="Back to the sheets" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted hover:text-ink">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h2 className="text-balance text-xl font-extrabold leading-tight tracking-tight lg:text-2xl">{drill.title}</h2>
          <p className="text-xs font-medium text-muted">{[`${course} unit ${drill.unit}`, whereFrom(drill), solved && "solved"].filter(Boolean).join(" · ")}</p>
        </div>
        <Step to={before} label="Previous sheet" icon={ChevronLeft} />
        <Step to={after} label="Next sheet" icon={ChevronRight} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          <section className="card space-y-3 p-4" aria-label="The question">
            <p className="whitespace-pre-line text-[15px] font-medium leading-relaxed">{sheet.ask}</p>
            {sheet.given && <GivenParts given={sheet.given} />}
          </section>
          <section className="card space-y-2 p-4" aria-label="The method">
            <p className="text-sm font-medium leading-relaxed">
              <span className="font-extrabold">Work it this way. </span>
              {drill.rule}
            </p>
            {program && (
              <Link to={`/desk/code/${program}`} className="inline-block text-sm font-bold underline underline-offset-2">
                Write it as a program
              </Link>
            )}
          </section>
        </div>

        <section className="card overflow-hidden p-0" aria-label="Your working">
          <div className="flex items-center gap-2 border-b px-3 py-2">
            <p className="min-w-0 flex-1 pl-1 text-sm font-bold" role="status">
              {next ? (
                <>
                  <span className="tabular">
                    {good}/{cells.length}
                  </span>{" "}
                  <span className="font-medium text-muted">{good ? "done" : "Each box is marked when you leave it"}</span>
                </>
              ) : (
                <span className={cn(!work.shown.length && "text-good-deep")}>{work.shown.length ? "All filled in" : "All right"}</span>
              )}
            </p>
            {next && (
              <Button variant="secondary" size="sm" onClick={showStep}>
                Show this step
              </Button>
            )}
            <Button variant={next ? "secondary" : "primary"} size="sm" onClick={again}>
              <Dices className="h-4 w-4" />
              New numbers
            </Button>
          </div>
          <div className="space-y-5 p-4" data-sheet>
            {sheet.grids.map((grid, i) => (
              <GridTable
                key={`${work.seed}.${i}`}
                grid={grid}
                label={`Part ${i + 1}`}
                fill={{ typed: work.typed, at: i, mark, change, leave, done: (j) => cells.filter((c) => c.row === `${i}.${j}`).every((c) => settled(c.key)) }}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Step({ to, label, icon: Icon }: { to?: Drill; label: string; icon: typeof ChevronLeft }) {
  if (!to) return null;
  return (
    <Link to={`/desk/code/hand/${to.id}`} aria-label={`${label}: ${to.title}`} title={to.title} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted hover:text-ink">
      <Icon className="h-5 w-5" />
    </Link>
  );
}
