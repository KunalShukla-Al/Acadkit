import { useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import type { Case, CheckResult, Fault, Lang, Note, RunResult, Table } from "@/gym/types";
import { cn } from "@/lib/utils";

/** What a run or a check gave, under the editor. */
export function RunOutput({ result, lang, onLine }: { result: RunResult; lang: Lang; onLine: (line: number) => void }) {
  const { output, tables, error, notes } = result;
  return (
    <div className="space-y-3 p-4">
      {output && <Printed text={output} />}
      {tables.map((t, i) => (
        <TableView key={i} table={t} />
      ))}
      {!output && !tables.length && !error && <p className="text-sm font-medium text-muted">{lang === "sql" ? "It ran without errors. Add a SELECT at the end to look at the rows." : "It ran, and printed nothing."}</p>}
      {error && <FaultLine fault={error} onLine={onLine} />}
      <Notes notes={notes} onLine={onLine} />
    </div>
  );
}

export function CheckOutput({ result, onLine }: { result: CheckResult; onLine: (line: number) => void }) {
  const { cases, notes } = result;
  const right = cases.filter((c) => c.pass).length;
  const all = right === cases.length;
  const stopped = cases.find((c) => c.error);
  return (
    <div className="space-y-3 p-4">
      <p className={cn("flex items-center gap-2 text-sm font-extrabold", all ? "text-good-deep" : "text-bad-deep")}>
        {all ? <Check className="h-5 w-5" /> : <X className="h-5 w-5" />}
        {all ? "All tests pass" : stopped ? "It stopped with an error" : `${right} of ${cases.length} tests pass`}
      </p>
      {stopped?.error && <FaultLine fault={stopped.error} onLine={onLine} />}
      <ul className="divide-y rounded-2xl border">
        {cases.map((c, i) => (
          <CaseRow key={i} item={c} open={c === cases.find((x) => !x.pass)} />
        ))}
      </ul>
      <Notes notes={notes} onLine={onLine} />
    </div>
  );
}

function CaseRow({ item, open: startOpen }: { item: Case; open: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const parts: [string, string | undefined, Table | undefined][] = [
    ["Input", item.given, undefined],
    ["Should give", item.want, item.wantTable],
    ["Yours gave", item.got, item.gotTable],
  ];
  const more = parts.some(([, text, table]) => text || table);
  return (
    <li>
      <button type="button" aria-expanded={open} disabled={!more} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm font-semibold">
        {item.pass ? <Check className="h-4 w-4 shrink-0 text-good-deep" aria-label="Right" /> : <X className="h-4 w-4 shrink-0 text-bad-deep" aria-label="Wrong" />}
        <span className="min-w-0 flex-1 wrap-break-word">{item.name}</span>
        {more && <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />}
      </button>
      {open && more && (
        <div className="space-y-2.5 px-3 pb-3">
          {item.why && <p className="text-sm font-medium">{item.why}.</p>}
          {parts.map(([label, text, table]) =>
            text || table ? (
              <div key={label}>
                <p className="mb-1 text-xs font-bold text-muted">{label}</p>
                {text && <Printed text={text} />}
                {table && <TableView table={table} />}
              </div>
            ) : null
          )}
        </div>
      )}
    </li>
  );
}

export function Printed({ text }: { text: string }) {
  return (
    <pre tabIndex={0} className="max-h-72 overflow-auto rounded-xl bg-surface-2/60 px-3 py-2 font-mono text-[13px] leading-relaxed [font-variant-ligatures:none]">
      {text.replace(/\n$/, "")}
    </pre>
  );
}

export function TableView({ table, name }: { table: Table; name?: string }) {
  return (
    <div className="max-h-80 overflow-auto rounded-xl border" tabIndex={0} role="group" aria-label={name ?? "Result"}>
      <table className="w-full text-left font-mono text-[13px]">
        {name && <caption className="px-3 pt-2 text-left font-sans text-xs font-bold text-muted">{name}</caption>}
        <thead>
          <tr className="border-b">
            {table.columns.map((c, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-1.5 font-bold">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i} className="border-b last:border-0">
              {row.map((v, j) => (
                <td key={j} className="whitespace-nowrap px-3 py-1">
                  {v ?? <span className="text-muted">null</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!table.rows.length && <p className="px-3 py-2 text-xs font-medium text-muted">No rows</p>}
    </div>
  );
}

export function FaultLine({ fault, onLine }: { fault: Fault; onLine: (line: number) => void }) {
  return (
    <p className="rounded-xl bg-bad/10 px-3 py-2.5 text-sm font-medium text-bad-deep">
      {fault.line ? <LineButton line={fault.line} onLine={onLine} /> : null}
      {fault.text}
      {/[.!?]$/.test(fault.text) ? "" : "."}
    </p>
  );
}

function Notes({ notes, onLine }: { notes: Note[]; onLine: (line: number) => void }) {
  if (!notes.length) return null;
  return (
    <ul className="space-y-1.5 text-sm font-medium text-muted" aria-label="Worth a look">
      {notes.map((n, i) => (
        <li key={i}>
          <LineButton line={n.line} onLine={onLine} />
          {n.text}
        </li>
      ))}
    </ul>
  );
}

function LineButton({ line, onLine }: { line: number; onLine: (line: number) => void }) {
  return (
    <button type="button" onClick={() => onLine(line)} className="mr-1.5 font-extrabold underline underline-offset-2">
      Line {line}
    </button>
  );
}
