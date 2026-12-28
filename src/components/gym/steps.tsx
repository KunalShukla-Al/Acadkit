import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Pause, Play, X } from "lucide-react";
import { FaultLine, Printed } from "@/components/gym/results";
import { Button } from "@/components/ui/button";
import type { Frame, Step, Trace, Var, View } from "@/gym/trace/watch";
import { cn } from "@/lib/utils";

const PLAY_MS = 700;

/** A recorded run, played line by line: what is next, each call's variables, and what has been printed. */
export function Steps({ trace, code, onLine, onClose, goTo }: { trace: Trace; code: string; onLine: (line: number | null) => void; onClose: () => void; goTo: (line: number) => void }) {
  const { steps } = trace;
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const slider = useRef<HTMLInputElement>(null);
  const last = steps.length - 1;
  const step: Step | undefined = steps[at];
  const tell = useRef(onLine);
  useEffect(() => {
    tell.current = onLine;
  });
  useEffect(() => {
    tell.current(step?.line || null);
  }, [step]);
  useEffect(() => () => tell.current(null), []);
  // The arrow keys work at once.
  useEffect(() => slider.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      setAt((i) => Math.min(i + 1, last));
      if (at + 1 >= last) setPlaying(false);
    }, PLAY_MS);
    return () => clearTimeout(timer);
  }, [playing, at, last]);

  const go = (to: number) => {
    setPlaying(false);
    setAt(Math.max(0, Math.min(last, to)));
  };
  const before = steps[at - 1];
  const source = step?.line ? code.split("\n")[step.line - 1]?.trim() : "";
  const ended = at === last;

  return (
    <div className="space-y-4 p-4">
      <div className="space-y-2">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="First step" disabled={at <= 0} onClick={() => go(0)}>
            <ChevronsLeft className="h-4 w-4" />
          </Button>
          <Button variant="secondary" size="icon" aria-label="One step back" disabled={at <= 0} onClick={() => go(at - 1)}>
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <Button
            size="icon"
            aria-label={playing ? "Pause" : "Play"}
            disabled={last < 1}
            onClick={() => {
              if (!playing && ended) setAt(0);
              setPlaying(!playing);
            }}
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </Button>
          <Button variant="secondary" size="icon" aria-label="One step on" disabled={ended} onClick={() => go(at + 1)}>
            <ChevronRight className="h-5 w-5" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Last step" disabled={ended} onClick={() => go(last)}>
            <ChevronsRight className="h-4 w-4" />
          </Button>
          <span className="min-w-0 flex-1 text-right text-xs font-bold tabular text-muted">{steps.length ? `${at + 1}/${steps.length}` : ""}</span>
          <Button variant="ghost" size="icon" aria-label="Stop stepping" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        {last > 0 && (
          <input
            ref={slider}
            type="range"
            min={0}
            max={last}
            value={at}
            onChange={(e) => go(Number(e.target.value))}
            aria-label="Step"
            aria-valuetext={step?.line ? `Step ${at + 1}, line ${step.line} is next` : `Step ${at + 1}, the end`}
            className="block h-5 w-full cursor-pointer accent-[hsl(var(--brand))]"
          />
        )}
      </div>

      {step && (
        <div className="space-y-1 text-sm font-medium leading-relaxed">
          <p className="font-bold">
            {step.line ? (
              <>
                Line <span className="tabular">{step.line}</span> {trace.error && ended ? "stops it" : "is next"}
              </>
            ) : (
              "The program has ended"
            )}
          </p>
          {source && <p className="truncate whitespace-pre font-mono text-[13px] [font-variant-ligatures:none]">{source}</p>}
          {step.said?.map((s, i) => (
            <p key={i} className="font-mono text-[13px] text-good-deep [font-variant-ligatures:none]">
              {s}
            </p>
          ))}
        </div>
      )}
      {trace.error && (ended || !step) && <FaultLine fault={trace.error} onLine={goTo} />}
      {trace.more && ended && <p className="text-sm font-medium text-muted">It goes on from here. Only the first {steps.length} steps are kept, so try a smaller input to see the end.</p>}

      {step?.frames.map((f, i) => (
        <Call key={step.frames.length - i} frame={f} step={step} trace={trace} old={same(before, step, i)} current={i === 0} hidden={step.hidden && i === step.frames.length - 2 ? step.hidden : 0} />
      ))}
      {step?.heap && (
        <section aria-label="Made with malloc" className="space-y-2">
          <h3 className="text-xs font-bold text-muted">Made with malloc</h3>
          <Vars vars={step.heap} old={before?.heap} />
        </section>
      )}
      {step && step.out > 0 && (
        <section aria-label="Printed so far">
          <h3 className="mb-1 text-xs font-bold text-muted">Printed so far</h3>
          <Printed text={trace.output.slice(0, step.out)} />
        </section>
      )}
    </div>
  );
}

/** The same call one step earlier. Calls are counted from the oldest, which stays put as others come and go. */
function same(before: Step | undefined, now: Step, i: number): Var[] | undefined {
  const old = before?.frames[before.frames.length - (now.frames.length - i)];
  return old?.fn === now.frames[i].fn ? old.vars : undefined;
}

const plainName = (f: Frame) => f.fn.split("(")[0];

function Call({ frame, step, trace, old, current, hidden }: { frame: Frame; step: Step; trace: Trace; old?: Var[]; current: boolean; hidden: number }) {
  const outside = !frame.fn;
  // Something outside every function is used by the call that is running.
  const readers = outside && !current ? [frame, step.frames[0]] : [frame];
  const spots = (array: string): Spots => {
    const out: Spots = {};
    for (const f of readers)
      for (const name of trace.uses[plainName(f)]?.[array] ?? []) {
        const v = f.vars.find((x) => x.name === name)?.view ?? step.frames[step.frames.length - 1].vars.find((x) => x.name === name)?.view;
        if (v?.k === "one" && /^\d+$/.test(v.v) && !out[v.v]?.includes(name)) (out[v.v] ??= []).push(name);
      }
    return out;
  };
  // An array that came in from another call is drawn there, and in the call that is using it.
  const vars = current ? frame.vars : frame.vars.filter((v) => !v.note);
  if (!vars.length && !frame.fn) return null;
  return (
    <section aria-label={frame.fn || "Outside functions"} className={cn("space-y-2", !current && "border-t pt-3")}>
      {hidden > 0 && <p className="text-xs font-medium text-muted">{hidden} more calls between these</p>}
      {(frame.fn || !current) && <h3 className={cn("font-mono text-[13px] font-bold [font-variant-ligatures:none]", !current && "text-muted")}>{frame.fn || "Outside functions"}</h3>}
      <Vars vars={vars} old={old} spots={spots} />
      {!frame.vars.length && <p className="text-xs font-medium text-muted">No variables yet</p>}
    </section>
  );
}

/** Which places the variables used in [ ] are at now. */
type Spots = Record<string, string[]>;

function Vars({ vars, old, spots }: { vars: Var[]; old?: Var[]; spots?: (array: string) => Spots }) {
  const was = (v: Var) => old?.find((x) => x.name === v.name)?.view;
  const small = vars.filter((v) => v.view.k === "one");
  const big = vars.filter((v) => v.view.k !== "one");
  return (
    <>
      {small.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {small.map((v) => {
            const text = (v.view as { v: string }).v;
            const changed = !!old && was(v) !== v.view;
            return (
              <li key={v.name} className={cn("max-w-full break-words rounded-lg border px-2 py-1 font-mono text-[13px] [font-variant-ligatures:none]", changed ? "border-transparent bg-brand text-brand-ink" : "bg-surface-2/60")}>
                <span className={changed ? "" : "text-muted"}>{v.name}</span> <span className={cn("font-bold", text === "?" && "opacity-50")}>{text}</span>
              </li>
            );
          })}
        </ul>
      )}
      {big.map((v) => (
        <div key={v.name}>
          <p className="mb-1 font-mono text-[13px] [font-variant-ligatures:none]">
            {v.name}
            {v.note && <span className="ml-2 font-sans text-xs font-medium text-muted">{v.note}</span>}
          </p>
          <Picture view={v.view} old={old ? was(v) : undefined} name={v.name} down={spots?.(v.name)} across={spots?.(`${v.name}[ ]`)} />
        </div>
      ))}
    </>
  );
}

const box = "min-w-8 border px-1.5 py-1 text-center font-mono text-[13px] font-semibold tabular whitespace-nowrap [font-variant-ligatures:none]";
const lit = "bg-brand text-brand-ink";

function Picture({ view, old, name, down, across }: { view: View; old?: View; name: string; down?: Spots; across?: Spots }) {
  const more = view.k !== "one" && view.more;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={name}>
      {view.k === "row" && (
        <table>
          <tbody>
            <tr>
              {view.cells.map((c, i) => (
                <td key={i} className={cn(box, old?.k === "row" && (old.cells[i] ?? null) !== c && lit)}>
                  {c}
                </td>
              ))}
              {more && <td className="px-2 text-muted">…</td>}
            </tr>
            <tr>
              {view.cells.map((_, i) => (
                <th key={i} scope="col" className="px-1 pt-0.5 text-center align-top text-[10px] font-medium leading-tight tabular text-muted">
                  {i}
                  <Spot names={down?.[i]} />
                </th>
              ))}
            </tr>
          </tbody>
        </table>
      )}
      {view.k === "grid" && (
        <table>
          <thead>
            <tr>
              <td />
              {(view.head ?? view.rows[0]?.map((_, j) => String(j)) ?? []).map((h, j) => (
                <th key={j} scope="col" className="px-1 pb-0.5 text-center align-bottom text-[10px] font-medium leading-tight tabular text-muted">
                  <Spot names={view.head ? undefined : across?.[j]} />
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.rows.map((r, i) => (
              <tr key={i}>
                <th scope="row" className="whitespace-nowrap pr-1.5 text-right text-[10px] font-medium tabular text-muted">
                  <Spot names={down?.[i]} beside /> {i}
                </th>
                {r.map((c, j) => (
                  <td key={j} className={cn(box, old?.k === "grid" && (old.rows[i]?.[j] ?? null) !== c && lit)}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {view.k === "pairs" && (
        <table className="text-left">
          <tbody>
            {view.pairs.map(([k, v], i) => (
              <tr key={i}>
                <th scope="row" className="border bg-surface-2/60 px-2 py-1 font-mono text-[13px] font-medium text-muted [font-variant-ligatures:none]">
                  {k}
                </th>
                <td className={cn(box, "text-left", old?.k === "pairs" && old.pairs.find((p) => p[0] === k)?.[1] !== v && lit)}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {more && view.k !== "row" && <p className="pt-1 text-xs font-medium text-muted">Only the part in use is drawn.</p>}
    </div>
  );
}

/** The variables that are at a place now, such as i and j under an array. */
function Spot({ names, beside }: { names?: string[]; beside?: boolean }) {
  if (!names?.length) return null;
  return <span className={cn("font-mono text-[11px] font-extrabold text-accent-deep", !beside && "block")}>{names.join(" ")}</span>;
}
