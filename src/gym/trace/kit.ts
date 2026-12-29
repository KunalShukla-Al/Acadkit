/** How a trace is written down and marked. A sheet is one question with its own numbers: what is given, then tables with cells to fill. */

export interface Ask {
  want: string;
  /** Other right answers. */
  or?: string[];
  /**
   * How it is compared: a number; words; a list in order; a set in any order; bits, where spaces don't count; a
   * fraction's bits, where zeros at the end don't either; or keys, a set whose letters may come in any order.
   */
  as: "num" | "text" | "list" | "set" | "bits" | "frac" | "keys";
  /** How far a number may be from the right one. */
  near?: number;
  options?: string[];
}
/** Text is given; the rest is asked. */
export type Cell = string | Ask;
export interface Row {
  name?: string;
  cells: Cell[];
  /** What happens in this step, shown once the row is done. */
  why?: string;
}
export interface Grid {
  title?: string;
  head?: string[];
  rows: Row[];
}
export interface Figure {
  nodes: { id: string; x: number; y: number; note?: string; box?: boolean }[];
  edges: { a: string; b: string; note?: string }[];
  directed?: boolean;
}
export type Given = { text: string } | { grid: Grid } | { figure: Figure };
export interface Sheet {
  ask: string;
  given?: Given[];
  grids: Grid[];
}
export interface Drill {
  /** Kept in the browser once it's solved, so it never changes. */
  id: string;
  unit: number;
  title: string;
  /** How many past papers have a written question on this topic. */
  papers?: number;
  /** The way of working the marking follows. */
  rule: string;
  make: (d: Dice) => Sheet;
}

/** The same numbers for the same seed, so a reload keeps the question. */
export class Dice {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(from: number, to: number): number {
    return from + Math.floor(this.next() * (to - from + 1));
  }
  pick<T>(list: readonly T[]): T {
    return list[this.int(0, list.length - 1)];
  }
  shuffle<T>(list: readonly T[]): T[] {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  ints(n: number, from: number, to: number): number[] {
    return Array.from({ length: n }, () => this.int(from, to));
  }
  distinct(n: number, from: number, to: number): number[] {
    return this.shuffle(range(from, to)).slice(0, n);
  }
  /** Tries until `make` gives something, for questions that must have one right answer. */
  until<T>(make: () => T | null | undefined | false): T {
    for (let i = 0; i < 20_000; i++) {
      const v = make();
      if (v) return v;
    }
    throw new Error("No question fits");
  }
}

export const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
export const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);
export const letter = (i: number) => String.fromCharCode(65 + i);
/** Up to `d` decimals, with no zeros at the end. */
export const fix = (v: number, d = 4) => String(Number(v.toFixed(d))).replace(/^-0$/, "0");
export const bin = (v: number, bits: number) => (v < 0 ? v + 2 ** bits : v).toString(2).padStart(bits, "0");
export const signed = (bits: string) => parseInt(bits, 2) - (bits[0] === "1" ? 2 ** bits.length : 0);

// Cells to fill

/** A number, right to `d` decimals. A little rounding on the way there is forgiven. */
export const num = (v: number, d = 0): Ask => ({ want: fix(v, d), as: "num", near: d === 0 ? 0 : Math.max(1.5 * 10 ** -d, Math.abs(v) * 0.003) });
export const word = (want: string, ...or: string[]): Ask => ({ want, or, as: "text" });
export const list = (a: readonly (string | number)[]): Ask => ({ want: a.join(" "), as: "list" });
export const set = (a: readonly (string | number)[]): Ask => ({ want: a.length ? a.join(" ") : "none", or: a.length ? [] : ["-", "empty", "0", "{}"], as: "set" });
export const bits = (want: string): Ask => ({ want, as: "bits" });
export const choose = (want: string, options: string[], ...or: string[]): Ask => ({ want, options, or, as: "text" });
export const yes = (v: boolean): Ask => choose(v ? "yes" : "no", ["yes", "no"]);
export const INF = "∞";
/** A distance, which may be infinite. */
export const dist = (v: number): Ask => (Number.isFinite(v) ? num(v) : word(v < 0 ? "-∞" : INF));
export const far = (v: number) => (v === Infinity ? INF : v === -Infinity ? "−∞" : String(v));

const plain = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^(-?)\+?(inf|infinity|infinite|oo|∞)$/, "$1∞");
/** The items of a list however they are divided: "a, b", "a b", "{a, b}", or "ab" when each is one letter. */
function items(s: string, single: boolean): string[] {
  const t = plain(s).replace(/[{}()[\]]/g, " ");
  const parts = t.split(/[\s,;:|]+|(?<=\w)-+>?(?=\w)|→/).filter(Boolean);
  return single ? parts.flatMap((p) => (/^[a-z]+$/.test(p) ? [...p] : [p])) : parts;
}
function value(s: string): number {
  const t = plain(s).replace(/,/g, "").replace(/%$/, "");
  const part = /^(-?[\d.]+)\s*\/\s*([\d.]+)$/.exec(t);
  if (part) return Number(part[1]) / Number(part[2]);
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}

/** Whether what was typed is right. */
export function right(ask: Ask, typed: string): boolean {
  if (!typed.trim()) return false;
  return [ask.want, ...(ask.or ?? [])].some((want) => {
    if (ask.as === "num") return Math.abs(value(typed) - value(want)) <= (ask.near ?? 0) + 1e-9;
    if (ask.as === "text") return plain(typed).replace(/ /g, "") === plain(want).replace(/ /g, "");
    if (ask.as === "bits" || ask.as === "frac") {
      const clean = (s: string) => (ask.as === "frac" ? s.replace(/\s/g, "").replace(/0+$/, "") : s.replace(/\s/g, "")).toLowerCase();
      return clean(typed) === clean(want);
    }
    if (ask.as === "keys") {
      const keys = (s: string) => plain(s).split(/[\s,;]+/).filter(Boolean).map((k) => [...k].sort().join("")).sort().join(" ");
      return keys(typed) === keys(want);
    }
    const single = items(want, false).every((p) => /^[a-z]$/.test(p));
    const a = items(typed, single);
    const b = items(want, single);
    if (ask.as === "set") return a.sort().join(" ") === b.sort().join(" ");
    return a.join(" ") === b.join(" ");
  });
}

/** Every cell to fill, by where it is. */
export function asks(sheet: Sheet): { key: string; row: string; ask: Ask }[] {
  return sheet.grids.flatMap((g, i) => g.rows.flatMap((r, j) => r.cells.flatMap((c, k) => (typeof c === "string" ? [] : [{ key: `${i}.${j}.${k}`, row: `${i}.${j}`, ask: c }]))));
}
