import type { PGlite, Results } from "@electric-sql/pglite";
import { tableFault } from "../compare";
import type { Case, Fault, Runner, RunResult, SqlProblem, Table } from "../types";
import { split } from "./plsql";
import { TABLES } from "./tables";

const FRESH = `DROP SCHEMA public CASCADE; CREATE SCHEMA public; SET search_path TO public;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ravi') THEN CREATE ROLE ravi; END IF; END $$;`;

/** Numbers as Oracle prints them, without the zeros PostgreSQL keeps. */
const trimmed = (s: string) => s.replace(/(\d)\.(\d*?)0+(?!\d)/g, (_m, a: string, b: string) => (b ? `${a}.${b}` : a));

const DATE = 1082;
const NUMERIC = 1700;
function table(r: Results<unknown[]>): Table {
  return {
    columns: r.fields.map((f) => f.name),
    rows: r.rows.map((row) =>
      row.map((v, i) => {
        if (v === null || v === undefined) return null;
        if (v instanceof Date) return r.fields[i].dataTypeID === DATE ? v.toISOString().slice(0, 10) : v.toISOString().slice(0, 16).replace("T", " ");
        if (typeof v === "object") return JSON.stringify(v);
        return r.fields[i].dataTypeID === NUMERIC || typeof v === "number" ? trimmed(String(v)) : String(v);
      })
    ),
  };
}

interface PgError {
  message: string;
  code?: string;
  position?: string;
  where?: string;
  hint?: string;
}

/** PostgreSQL's error in plainer words, on the line that was typed. */
function fault(e: PgError, sql: string, line: number): Fault {
  const inBody = /line (\d+) at/.exec(e.where ?? "");
  const at = Number(e.position ?? 0);
  const body = sql.indexOf("$gym$") >= 0;
  const on = inBody && body ? line : at && !body ? line + sql.slice(0, at - 1).split("\n").length - 1 : at && body ? line + sql.slice(sql.indexOf("$gym$")).slice(0, at).split("\n").length - 1 : line;
  const near = /syntax error at or near "([^"]*)"/.exec(e.message)?.[1];
  const text = near
    ? `SQL can't read this from ${near} on`
    : /syntax error at end of input/.test(e.message)
      ? "This statement stops too early"
      : e.message.charAt(0).toUpperCase() + e.message.slice(1);
  const hint = e.hint && !/cast|operator/i.test(e.hint) ? `. ${e.hint}` : "";
  return { text: trimmed(text) + hint, line: on };
}

/** Runs SQL against a fresh set of tables each time. */
export function sqlRunner(db: PGlite): Runner {
  async function script(sql: string): Promise<RunResult> {
    const tables: Table[] = [];
    let output = "";
    for (const s of split(sql)) {
      try {
        const results = (await db.exec(s.sql, { rowMode: "array", onNotice: (n) => (output += n.severity === "NOTICE" && !/does not exist, skipping|will create implicit/.test(n.message ?? "") ? `${trimmed(n.message ?? "")}\n` : "") })) as Results<unknown[]>[];
        for (const r of results) if (r.fields.length) tables.push(table(r));
      } catch (e) {
        return { output, tables, error: fault(e as PgError, s.sql, s.line), notes: [] };
      }
    }
    return { output, tables, notes: [] };
  }
  async function fresh(problem: SqlProblem, more?: string) {
    await db.exec("ROLLBACK");
    await db.exec(FRESH);
    const setup = await script(`${problem.tables ? TABLES[problem.tables].sql : ""}\n${more ?? ""}`);
    if (setup.error) throw new Error(`${problem.id}: ${setup.error.text}`);
  }

  interface Outcome extends RunResult {
    after: { sql: string; table?: Table; refused?: string }[];
  }
  async function attempt(problem: SqlProblem, code: string, more?: string): Promise<Outcome> {
    await fresh(problem, more);
    const r = await script(code);
    const after: Outcome["after"] = [];
    if (!r.error)
      for (const sql of problem.after ?? []) {
        const one = await script(sql);
        r.output += one.output;
        after.push({ sql, table: one.tables[one.tables.length - 1], refused: one.error?.text });
      }
    return { ...r, after };
  }

  const sql = (p: { lang: string; id: string }) => {
    if (p.lang !== "sql") throw new Error(`Not SQL: ${p.id}`);
    return p as SqlProblem;
  };
  return {
    async run(problem, code) {
      await fresh(sql(problem));
      return script(code);
    },
    async check(problem0, code) {
      const problem = sql(problem0);
      const cases: Case[] = [];
      for (const [i, more] of (problem.more ? [undefined, problem.more] : [undefined]).entries()) {
        const got = await attempt(problem, code, more);
        const want = await attempt(problem, problem.answer, more);
        if (want.error) throw new Error(`${problem.id}: ${want.error.text}`);
        const name = i ? "With other rows" : "With these tables";
        if (got.error) {
          cases.push({ name, pass: false, error: got.error });
          break;
        }
        if (problem.judge === "output") {
          const clean = (s: string) => s.trim().replace(/[ \t]+/g, " ").toLowerCase();
          cases.push({ name, pass: clean(got.output) === clean(want.output), want: want.output, got: got.output || "Nothing was printed" });
        } else if (problem.judge === "after") {
          for (const [j, w] of want.after.entries()) {
            const g = got.after[j];
            const said = w.sql.replace(/\s+/g, " ");
            if (w.refused || g.refused) {
              const pass = !!w.refused === !!g.refused;
              cases.push({ name: said, pass, want: w.refused ? "Refused" : "Allowed", got: g.refused ? `Refused: ${g.refused}` : "Allowed", why: pass ? undefined : w.refused ? "This should be refused, and it was allowed" : "This should work, and it was refused" });
            } else if (w.table) {
              const why = tableFault(g.table, w.table, /order\s+by/i.test(w.sql));
              cases.push({ name: said, pass: !why, why: why ?? undefined, wantTable: w.table, gotTable: g.table });
            }
          }
        } else {
          const wantTable = want.tables[want.tables.length - 1];
          const gotTable = got.tables[got.tables.length - 1];
          const why = tableFault(gotTable, wantTable, problem.judge === "sorted");
          cases.push({ name, pass: !why, why: why ?? undefined, wantTable, gotTable });
        }
      }
      return { cases, notes: [] };
    },
  };
}
