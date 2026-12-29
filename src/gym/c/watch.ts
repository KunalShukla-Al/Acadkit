import type { Frame, Step, Trace, Var, View } from "../trace/watch";
import { MOST_STEPS } from "../trace/watch";
import { compile } from "./compile";
import { CError } from "./lex";
import { Exit, Machine, SET, TEXT, type Fn, type Named, type Watcher } from "./machine";
import type { ArrTy, Ty, Val } from "./types";
import * as T from "./types";

/** An array this short is drawn whole, with its empty places; a longer one only as far as it is used. */
const WHOLE = 10;
const MOST_CELLS = 40;
const MOST_ROWS = 24;
const MOST_FRAMES = 12;
const MOST_BLOCKS = 40;

/** Thrown when enough has been recorded. */
class Enough {}

interface Call {
  fn: Fn;
  fp: number;
  vars: Named[];
  /** How it was called, such as fact(3). */
  as: string;
}
interface Place {
  name: string;
  a: number;
  size: number;
  ty: Ty;
}

class Recorder implements Watcher {
  readonly steps: Step[] = [];
  more = false;
  globals: Named[] = [];
  private readonly m: Machine;
  private readonly calls: Call[] = [];
  private readonly views = new Map<string, View>();
  private said: string[] = [];
  /** How far each long array has been used, so its picture doesn't shrink again. */
  private readonly used = new Map<number, [number, number]>();
  /** Numbers for the blocks malloc() gave, in the order they are met. */
  private readonly numbers = new Map<number, number>();
  // Worked out again for each step.
  private places: Place[] = [];
  private queue: { a: number; ty: Ty }[] = [];

  constructor(m: Machine) {
    this.m = m;
  }

  enter(fn: Fn) {
    this.calls.push({ fn, fp: this.m.fp, vars: [], as: fn.name });
    const names = fn.ty.names.map((name, i): Named => ({ name: name!, ty: fn.ty.params[i], addr: () => this.m.fp + fn.params[i] }));
    const args = names.map((n) => (T.isNum(n.ty) ? this.text(n.ty, n.addr()) : n.name));
    this.calls[this.calls.length - 1].as = `${fn.name}(${args.join(", ")})`;
  }
  leave(fn: Fn, gave: Val | undefined) {
    const call = this.calls.pop()!;
    if (!this.calls.length) return;
    this.said.push(gave === undefined || fn.ty.ret.k === "struct" ? `${call.as} is done` : `${call.as} gave ${this.shown(fn.ty.ret, gave)}`);
  }

  step(line: number, vars: Named[]) {
    if (this.steps.length >= MOST_STEPS) {
      this.more = true;
      throw new Enough();
    }
    this.calls[this.calls.length - 1].vars = vars;
    this.keep(line);
  }
  /** Notes everything as it is now. Line 0 is after the end. */
  keep(line: number) {
    const { m } = this;
    const { fp } = m;
    const shown = this.calls.length > MOST_FRAMES ? [this.calls[0], ...this.calls.slice(1 - MOST_FRAMES)] : this.calls;
    this.places = [];
    this.queue = [];
    const at = (c: Call | null, f: (vars: Named[]) => void) => {
      m.fp = c ? c.fp : fp;
      f(c ? c.vars : this.globals);
    };
    at(null, (vars) => this.find(vars, ""));
    for (const c of shown) at(c, (vars) => this.find(vars, c === shown[shown.length - 1] ? "" : c.fn.name));
    const frames: Frame[] = [];
    for (const c of [...shown].reverse()) at(c, (vars) => frames.push({ fn: c.as, vars: vars.flatMap((v) => this.variable(v)) }));
    at(null, (vars) => vars.length && frames.push({ fn: "", vars: vars.flatMap((v) => this.variable(v, true)) }));
    m.fp = fp;
    const heap = this.linked();
    this.steps.push({ line, frames, ...(shown.length < this.calls.length && { hidden: this.calls.length - shown.length }), ...(heap.length && { heap }), out: m.printed, ...(this.said.length && { said: this.said }) });
    this.said = [];
  }

  /** Where each variable is, so a pointer can be said to point at it. */
  private find(vars: Named[], owner: string) {
    for (const v of vars) {
      const size = v.ty.k === "arr" && T.isVla(v.ty) ? T.sizeEv(v.ty, 0)() : T.sizeOf(v.ty, 0);
      const a = v.addr();
      if (this.m.state[a] !== undefined && a > 0) this.places.push({ name: owner ? `${owner}'s ${v.name}` : v.name, a, size, ty: v.ty });
    }
  }
  private set(a: number, n: number) {
    const { state } = this.m;
    return (state[a] === SET || state[a] === TEXT) && (state[a + n - 1] === SET || state[a + n - 1] === TEXT);
  }
  private one(v: View): View {
    const key = JSON.stringify(v);
    const had = this.views.get(key);
    if (!had) this.views.set(key, v);
    return had ?? v;
  }

  private shown(ty: Ty, v: Val): string {
    if (ty.k === "ptr") return this.pointer(ty.to, Number(v));
    if (ty.k === "flt") return String(Number(Number(v).toPrecision(6)));
    if (ty.k === "int" && ty.size === 1 && ty.name !== "bool") return v >= 32 && v < 127 ? `'${String.fromCharCode(Number(v))}'` : v === 0 ? "'\\0'" : String(v);
    return String(v);
  }
  /** What is at an address, in a few characters; "?" when it has no value yet. */
  private text(ty: Ty, a: number): string {
    if (ty.k === "struct") return `{${(ty.fields ?? []).map((f) => this.text(f.ty, a + f.off)).join(", ")}}`;
    if (ty.k === "arr") {
      const v = this.array(ty, a, false);
      return v.k === "one" ? v.v : v.k === "row" ? `[${v.cells.map((c) => c ?? "?").join(" ")}${v.more ? " …" : ""}]` : "[…]";
    }
    if (!T.isScalar(ty)) return "";
    if (!this.set(a, ty.k === "ptr" ? 8 : (ty as T.IntTy).size)) return "?";
    return this.shown(ty, this.m.reader(ty)(a));
  }
  /** Where a pointer goes. */
  private pointer(to: Ty, a: number): string {
    if (a === 0) return "NULL";
    if (to.k === "fn") return this.m.fns[(a - 16) / 8]?.name ?? "?";
    if (to.k === "int" && to.size === 1 && this.set(a, 1)) return this.words(a) ?? "?";
    const block = this.block(a);
    if (block) {
      if (to.k === "struct") this.queue.push({ a: block[0], ty: to });
      const i = to.k === "void" ? 0 : (a - block[0]) / T.sizeOf(to, 0);
      return `→ #${this.number(block[0])}${i ? `[${i}]` : ""}`;
    }
    const p = this.places.find((x) => a >= x.a && a < x.a + x.size);
    if (!p) return "→ ?";
    let [name, ty, off] = [p.name, p.ty, a - p.a];
    while (ty.k === "arr" && !T.same(ty, to)) {
      const each = T.isVla(ty.of) ? T.sizeEv(ty.of, 0)() : T.sizeOf(ty.of, 0);
      name += `[${Math.floor(off / each)}]`;
      off %= each;
      ty = ty.of;
    }
    return `→ ${name}`;
  }
  private words(a: number): string | null {
    let s = "";
    for (; this.set(a, 1) && s.length < 60; a++) {
      const c = this.m.bytes[a];
      if (c === 0) return `"${s}"`;
      s += c < 32 ? " " : String.fromCharCode(c);
    }
    return null;
  }
  private block = (a: number) => this.m.heap().find(([at, n]) => a >= at && a < at + n);
  private number(a: number) {
    if (!this.numbers.has(a)) this.numbers.set(a, this.numbers.size + 1);
    return this.numbers.get(a)!;
  }

  private variable(v: Named, global = false): Var[] {
    const { ty, name } = v;
    const a = v.addr();
    if (ty.k === "arr") return [{ name, view: this.array(ty, a, global) }];
    if (ty.k === "struct") return [{ name, view: this.fields(ty, a) }];
    if (ty.k === "ptr" && this.set(a, 8)) {
      const to = Number(this.m.reader(ty)(a));
      const inside = this.behind(ty.to, to, v.wasArray);
      if (inside) return [{ name, ...inside }];
    }
    if (!T.isScalar(ty)) return [];
    const text = this.text(ty, a);
    return [{ name, view: this.one({ k: "one", v: text }) }];
  }
  /** The array a pointer stands for: a parameter's, or a malloc() block of numbers. */
  private behind(to: Ty, a: number, wasArray?: boolean): Omit<Var, "name"> | null {
    const block = this.block(a);
    if (block && block[0] === a && to.k !== "struct" && to.k !== "void") {
      const n = Math.floor(block[1] / T.sizeOf(to, 0));
      if (n > 1 || to.k === "ptr") return { view: this.array({ k: "arr", of: to, len: n }, a, false) };
      return null;
    }
    if (block && wasArray && to.k === "struct") return { view: this.array({ k: "arr", of: to, len: Math.floor((block[0] + block[1] - a) / to.size) }, a, false) };
    if (!wasArray || (to.k === "int" && to.size === 1 && this.words(a))) return null;
    const p = this.places.find((x) => a >= x.a && a < x.a + x.size && x.ty.k === "arr");
    if (!p) return null;
    const size = T.isVla(to) ? T.sizeEv(to, 0)() : T.sizeOf(to, 0);
    const from = Math.floor((a - p.a) / size);
    return { view: this.array({ k: "arr", of: to, len: Math.floor(p.size / size) - from }, a, false), note: from ? `${p.name}, from place ${from}` : p.name };
  }

  private array(ty: ArrTy, a: number, global: boolean): View {
    const n = ty.len ?? ty.run?.() ?? 0;
    const { of } = ty;
    const size = T.isVla(of) ? T.sizeEv(of, 0)() : T.sizeOf(of, 0);
    if (of.k === "int" && of.size === 1 && of.name !== "bool") {
      const words = this.words(a);
      if (words !== null) return this.one({ k: "one", v: words });
    }
    const letters = of.k === "arr" && of.of.k === "int" && of.of.size === 1;
    if (of.k === "arr" && !(letters && T.isScalar(of.of) && range(n).every((i) => !this.set(a + i * size, 1) || this.words(a + i * size) !== null))) {
      const m = of.len ?? of.run?.() ?? 0;
      const each = size / Math.max(m, 1);
      const [r, c] = this.extent(a, n, m, (i, j) => this.live(a + i * size + j * each, each, global));
      const rows = range(Math.min(r, MOST_ROWS)).map((i) => range(Math.min(c, MOST_ROWS)).map((j) => this.cell(of.of, a + i * size + j * each)));
      return this.one({ k: "grid", rows, ...((r < n || c < m) && { more: true }) });
    }
    if (of.k === "ptr" && (of.to.k === "int" || of.to.k === "flt") && (of.to as T.IntTy).size > 1) {
      // Rows from malloc() one by one.
      const rows = range(Math.min(n, MOST_ROWS)).map((i) => (this.set(a + i * 8, 8) ? this.behind(of.to, this.m.dv.getFloat64(a + i * 8, true)) : null));
      if (rows.some((x) => x?.view.k === "row")) return this.one({ k: "grid", rows: rows.map((x) => (x?.view.k === "row" ? x.view.cells : [null])) });
    }
    if (of.k === "struct") {
      const [r] = this.extent(a, n, 1, (i) => range(size).some((b) => this.live(a + i * size + b, 1, global)));
      const fields = of.fields ?? [];
      return this.one({ k: "grid", head: fields.map((f) => f.name), rows: range(Math.min(r, MOST_ROWS)).map((i) => fields.map((f) => this.cell(f.ty, a + i * size + f.off))), ...(r < n && { more: true }) });
    }
    const [r] = this.extent(a, n, 1, (i) => this.live(a + i * size, size, global));
    return this.one({ k: "row", cells: range(Math.min(r, MOST_CELLS)).map((i) => this.cell(of, a + i * size)), ...(r < n && { more: true }) });
  }
  private cell(ty: Ty, a: number): string | null {
    const s = this.text(ty, a);
    return s === "?" ? null : s;
  }
  /** Whether a place has been used. One outside every function starts at 0, so there 0 doesn't count. */
  private live(a: number, n: number, global: boolean): boolean {
    return this.set(a, n) && (!global || range(n).some((i) => this.m.bytes[a + i] !== 0));
  }
  private extent(a: number, n: number, m: number, live: (i: number, j: number) => boolean): [number, number] {
    if (n <= WHOLE && m <= WHOLE) return [n, m];
    const had = this.used.get(a) ?? [1, 1];
    let [r, c] = had;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if ((i >= r || j >= c) && live(i, j)) [r, c] = [Math.max(r, i + 1), Math.max(c, j + 1)];
    this.used.set(a, [r, c]);
    return [n <= WHOLE ? n : r, m <= WHOLE ? m : c];
  }
  private fields(ty: T.StructTy, a: number): View {
    return this.one({ k: "pairs", pairs: (ty.fields ?? []).map((f) => [f.name, this.text(f.ty, a + f.off)]) });
  }
  /** The structs that pointers lead to, and the ones those lead to. */
  private linked(): Var[] {
    const out: Var[] = [];
    const seen = new Set<number>();
    for (let i = 0; i < this.queue.length && out.length < MOST_BLOCKS; i++) {
      const { a, ty } = this.queue[i];
      if (seen.has(a) || ty.k !== "struct" || !ty.fields) continue;
      seen.add(a);
      const n = Math.floor((this.block(a)?.[1] ?? 0) / ty.size);
      out.push({ name: `#${this.number(a)}`, view: n > 1 ? this.array({ k: "arr", of: ty, len: n }, a, false) : this.fields(ty, a) });
    }
    return out.sort((x, y) => Number(x.name.slice(1)) - Number(y.name.slice(1)));
  }
}
const range = (n: number) => Array.from({ length: Math.max(0, n) }, (_, i) => i);

/** Runs a C program and records it. */
export function watchC(src: string, stdin = "", ms = 5000): Trace {
  const m = new Machine(stdin, ms);
  const rec = new Recorder(m);
  m.watcher = rec;
  let uses: Trace["uses"] = {};
  const done = (error?: Trace["error"]): Trace => ({ steps: rec.steps, output: m.output, error, more: rec.more, uses });
  try {
    const program = compile(src, m);
    ({ uses } = program);
    rec.globals = program.globals;
    try {
      program.run();
    } catch (e) {
      if (e instanceof RangeError) m.tooDeep();
      throw e;
    }
    rec.keep(0);
    return done();
  } catch (e) {
    if (e instanceof Enough) return done();
    if (e instanceof Exit) {
      rec.keep(0);
      return done();
    }
    if (e instanceof CError) return done({ line: e.line, text: e.message });
    throw e;
  }
}
