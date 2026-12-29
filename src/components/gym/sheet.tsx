import type { KeyboardEvent } from "react";
import { Check, X } from "lucide-react";
import { DrawnFigure } from "@/components/gym/figure";
import type { Ask, Given, Grid } from "@/gym/trace/kit";
import { cn } from "@/lib/utils";

/** What a question gives: words, tables and drawings. */
export function GivenParts({ given }: { given: Given[] }) {
  return given.map((g, i) => {
    if ("text" in g) return <pre key={i} tabIndex={0} className="overflow-auto whitespace-pre-wrap rounded-xl bg-surface-2/60 px-3 py-2 font-mono text-[13px] leading-relaxed [font-variant-ligatures:none]">{g.text}</pre>;
    if ("figure" in g) return <DrawnFigure key={i} figure={g.figure} />;
    return <GridTable key={i} grid={g.grid} label="Given" />;
  });
}

export type Mark = "right" | "wrong" | "shown" | null;
export interface Filling {
  typed: Record<string, string>;
  mark: (key: string) => Mark;
  /** Where the grid sits in the sheet, which starts every cell's key. */
  at: number;
  done: (row: number) => boolean;
  change: (key: string, text: string) => void;
  leave: (key: string) => void;
}

/** One table: only given values, or cells to fill when `fill` is passed. */
export function GridTable({ grid, label, fill }: { grid: Grid; label: string; fill?: Filling }) {
  const named = grid.rows.some((r) => r.name !== undefined);
  const width = Math.max(...grid.rows.map((r) => r.cells.length)) + (named ? 1 : 0);
  // A heading over the row names is optional in the data.
  const head = grid.head && (grid.head.length < width ? ["", ...grid.head] : grid.head);
  const plain = head?.every((h) => !h);
  const room = (k: number) => Math.min(24, Math.max(4, ...grid.rows.map((r) => (typeof r.cells[k] === "object" ? (r.cells[k] as Ask).want.length + ((r.cells[k] as Ask).as === "num" ? 2 : 4) : 0))));
  return (
    <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={grid.title ?? label}>
      <table className="text-left text-sm">
        {grid.title && <caption className="pb-1.5 text-left text-xs font-bold text-muted">{grid.title}</caption>}
        {head && !plain && (
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={i} scope="col" className="px-1.5 pb-1.5 align-bottom text-xs font-bold leading-tight text-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {grid.rows.map((r, j) => {
            const done = fill?.done(j);
            return (
              <Rows key={j}>
                <tr>
                  {named && (
                    <th scope="row" className={cn("sticky left-0 z-[1] whitespace-pre-line bg-surface px-1.5 py-1 font-semibold leading-snug", fill && "min-w-20 max-w-40 lg:max-w-60")}>
                      {r.name}
                    </th>
                  )}
                  {r.cells.map((c, k) => (
                    <td key={k} className={cn("px-1 py-1", typeof c === "string" && "whitespace-pre font-mono text-[13px] tabular", typeof c === "string" && !fill && "px-2.5")}>
                      {typeof c === "string" ? c : <Box ask={c} id={`${fill!.at}.${j}.${k}`} room={room(k)} fill={fill!} name={[r.name, head?.[named ? k + 1 : k]].filter(Boolean).join(", ") || grid.title || label} />}
                    </td>
                  ))}
                </tr>
                {done && r.why && (
                  <tr>
                    <td colSpan={width} className="max-w-0 px-1.5 pb-2 text-xs font-medium leading-relaxed text-muted">
                      {r.why}
                    </td>
                  </tr>
                )}
              </Rows>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
const Rows = ({ children }: { children: React.ReactNode }) => <>{children}</>;

/** Return goes to the next cell that isn't right yet. */
function onward(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const all = [...(e.currentTarget.closest("[data-sheet]")?.querySelectorAll<HTMLElement>("input, select") ?? [])];
  const next = all.slice(all.indexOf(e.currentTarget) + 1).find((x) => x.dataset.mark !== "right" && x.dataset.mark !== "shown");
  if (next) next.focus();
  else e.currentTarget.blur();
}

function Box({ ask, id, room, name, fill }: { ask: Ask; id: string; room: number; name: string; fill: Filling }) {
  const mark = fill.mark(id);
  const value = fill.typed[id] ?? "";
  const look = cn(
    "h-9 rounded-lg border bg-surface-2/60 text-[16px] font-semibold tabular text-ink lg:text-sm",
    mark === "right" && "border-good-deep bg-good/10",
    mark === "wrong" && "border-bad-deep bg-bad/10",
    mark === "shown" && "border-dashed text-muted"
  );
  const common = { "aria-label": name, "aria-invalid": mark === "wrong", "data-mark": mark ?? undefined, disabled: mark === "shown", onKeyDown: onward } as const;
  return (
    <span className="relative inline-flex items-center">
      {ask.options ? (
        <select {...common} value={value} onChange={(e) => fill.change(id, e.target.value)} className={cn(look, "min-w-24 px-2 pr-7")}>
          <option value="" />
          {ask.options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input
          {...common}
          value={value}
          onChange={(e) => fill.change(id, e.target.value)}
          onBlur={() => fill.leave(id)}
          inputMode={ask.as === "num" && !ask.want.startsWith("-") ? "decimal" : "text"}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          style={{ width: `calc(${room}ch + 1.6rem)` }}
          className={cn(look, "px-2", (mark === "right" || mark === "wrong") && "pr-6")}
        />
      )}
      {mark === "right" && <Check className="pointer-events-none absolute right-1.5 h-3.5 w-3.5 text-good-deep" strokeWidth={3} role="img" aria-label="Right" />}
      {mark === "wrong" && <X className="pointer-events-none absolute right-1.5 h-3.5 w-3.5 text-bad-deep" strokeWidth={3} role="img" aria-label="Wrong" />}
    </span>
  );
}
