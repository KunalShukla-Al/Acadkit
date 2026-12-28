import type { Table } from "./types";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const isNumber = (s: string) => /^-?(\d*\.\d+|\d+)$/.test(s);
const alike = (a: string, b: string) => a === b || (isNumber(a) && isNumber(b) && /\./.test(a + b) && Math.abs(Number(a) - Number(b)) < 0.005);
/** Words such as "Enter n:" or "The answer is", which may come before the answer. */
const isPrompt = (extra: string[]) => !extra.length || (!extra.some(isNumber) && /[:=?]$|^(is|are)$/i.test(extra[extra.length - 1]));

/** Whether a program printed the right answer. Spacing doesn't count, and prompts before the answer are fine. */
export function sameOutput(got: string, want: string): boolean {
  const g = words(got);
  const w = words(want);
  if (!w.length) return !g.length;
  const from = g.length - w.length;
  if (from < 0) return false;
  // A prompt such as "Enter n:" can run into the first word of the answer.
  const joined = /^(.*[:=?])(.+)$/.exec(g[from]);
  if (joined && !alike(g[from], w[0])) return alike(joined[2], w[0]) && isPrompt([...g.slice(0, from), joined[1]]) && w.slice(1).every((x, i) => alike(g[from + 1 + i], x));
  return isPrompt(g.slice(0, from)) && w.every((x, i) => alike(g[from + i], x));
}

const rowText = (r: (string | null)[]) => r.map((c) => (c === null ? "\0" : /^-?\d*\.?\d+$/.test(c) ? String(Math.round(Number(c) * 100) / 100) : c)).join("\x01");

/** Whether two results hold the same rows, and what is different in words. */
export function tableFault(got: Table | undefined, want: Table | undefined, sorted: boolean): string | null {
  if (!want) return null;
  if (!got) return "Your code doesn't show a result. End with a SELECT";
  if (got.columns.length !== want.columns.length) return `Your result has ${count(got.columns.length, "column")}, and it should have ${want.columns.length}: ${want.columns.join(", ")}`;
  if (got.rows.length !== want.rows.length) return `Your result has ${count(got.rows.length, "row")}, and it should have ${want.rows.length}`;
  const g = got.rows.map(rowText);
  const w = want.rows.map(rowText);
  if (g.every((r, i) => r === w[i])) return null;
  const same = [...g].sort().join("\n") === [...w].sort().join("\n");
  if (same) return sorted ? "The rows are right, and their order isn't. Check ORDER BY" : null;
  const cols = (t: Table) => t.rows.map((r) => r.map((c) => rowText([c])).sort().join("\x01")).sort().join("\n");
  if (want.columns.length > 1 && cols(got) === cols(want)) return `The values are right, and the columns are in another order. It should be ${want.columns.join(", ")}`;
  return "Some values are different";
}

const count = (n: number, what: string) => `${n || "no"} ${what}${n === 1 ? "" : "s"}`;
