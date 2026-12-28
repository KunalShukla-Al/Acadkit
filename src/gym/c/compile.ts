import { CError, lex, type Tok } from "./lex";
import { CONSTANTS, MISSING, formatFault, library, type Lib } from "./libc";
import { BREAK, CONTINUE, GAP, NEXT, NONE, RETURN, SET, UNSET, type Fn, type Machine, type Named } from "./machine";
import * as T from "./types";
import type { ArrTy, FltTy, FnTy, IntTy, Op, StructTy, Ty, Val } from "./types";

type Run = () => number;

/** One expression: its type and how to work it out. A struct or an array is worked out to its address. */
interface Node {
  ty: Ty;
  line: number;
  ev: () => Val;
  /** Where it is in memory, for what can be assigned to. */
  addr?: () => number;
  /** The same for `&a[n]`, which may point one past the end. */
  edge?: () => number;
  /** Its value, when that is known before running. */
  c?: Val;
  /** Runs it as a statement, when the value isn't used. */
  bare?: () => unknown;
  /** The variable's name, for messages. */
  name?: string;
  /** A plain `=`, which is often a mistake inside if (). */
  assign?: boolean;
  /** Text in quotes. */
  text?: string;
  /** The function itself, when it is called by name. */
  fn?: Fn;
  lib?: Lib;
}

type Sym =
  | { k: "var"; ty: Ty; addr: () => number; off?: number; wasArray?: boolean }
  | { k: "type"; ty: Ty }
  | { k: "const"; ty: Ty; v: Val }
  | { k: "fn"; fn: Fn };

interface Scope {
  syms: Map<string, Sym>;
  tags: Map<string, Ty>;
}

export interface Warning {
  line: number;
  text: string;
}

const KEYWORD_TYPES = new Set(["void", "char", "short", "int", "long", "float", "double", "signed", "unsigned", "struct", "union", "enum", "const", "volatile", "static", "extern", "register", "auto", "inline", "typedef", "bool", "_Bool"]);
const NAMED_TYPES: Record<string, { ty: Ty; header: string }> = {
  size_t: { ty: T.ULONG, header: "" },
  ptrdiff_t: { ty: T.LONG, header: "stddef.h" },
  int8_t: { ty: { ...T.CHAR, name: "int8_t" }, header: "stdint.h" },
  uint8_t: { ty: T.UCHAR, header: "stdint.h" },
  int16_t: { ty: T.SHORT, header: "stdint.h" },
  uint16_t: { ty: T.USHORT, header: "stdint.h" },
  int32_t: { ty: T.INT, header: "stdint.h" },
  uint32_t: { ty: T.UINT, header: "stdint.h" },
  int64_t: { ty: T.LLONG, header: "stdint.h" },
  uint64_t: { ty: T.ULLONG, header: "stdint.h" },
  time_t: { ty: T.LONG, header: "time.h" },
  clock_t: { ty: T.LONG, header: "time.h" },
  FILE: { ty: T.VOID, header: "stdio.h" },
};
const RESERVED = new Set([...KEYWORD_TYPES, "if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "return", "sizeof", "goto"]);
const LEVELS: string[][] = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="]);

interface Params {
  scope: Scope;
  offs: number[];
  frame: number;
  sets: (() => void)[];
}

class Compiler {
  private readonly toks: Tok[];
  private readonly headers: Set<string>;
  private readonly m: Machine;
  private p = 0;
  private scopes: Scope[] = [{ syms: new Map(), tags: new Map() }];
  private frame = 0;
  private fn: Fn | null = null;
  private loops = 0;
  private switches = 0;
  private vla = false;
  private params: Params | null = null;
  private readonly start: (() => void)[] = [];
  /** For each function's arrays, the variables that are used inside their [ ]. */
  readonly uses: Record<string, Record<string, string[]>> = {};
  readonly warnings: Warning[] = [];

  constructor(src: string, m: Machine) {
    const { toks, headers } = lex(src);
    this.toks = toks;
    this.headers = headers;
    this.m = m;
  }

  // Tokens

  private get tok() {
    return this.toks[this.p];
  }
  private get line() {
    return this.tok.line;
  }
  private get before() {
    return this.toks[Math.max(0, this.p - 1)].line;
  }
  private is(v: string, at = 0) {
    const t = this.toks[this.p + at];
    return t !== undefined && t.v === v && (t.t === "p" || t.t === "id");
  }
  private eat(v: string) {
    if (!this.is(v)) return false;
    this.p++;
    return true;
  }
  private fail(text: string, line = this.line): never {
    throw new CError(line, text);
  }
  private need(v: string, why?: string) {
    if (this.eat(v)) return;
    if (v === ";") this.fail("A ; is missing at the end of this line", this.before);
    const found = this.tok.t === "eof" ? "the program ends" : `there is ${this.tok.t === "str" ? "text in quotes" : this.tok.v}`;
    this.fail(why ?? `A ${v} is missing here; ${found} instead`, v === "}" || this.tok.t === "eof" ? this.line : this.before);
  }
  private warn(line: number, text: string) {
    if (!this.warnings.some((w) => w.line === line && w.text === text)) this.warnings.push({ line, text });
  }

  // Names

  private get scope() {
    return this.scopes[this.scopes.length - 1];
  }
  private find(name: string): Sym | undefined {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const s = this.scopes[i].syms.get(name);
      if (s) return s;
    }
    return undefined;
  }
  /** The variables a line can see, from `scope` 1 (a function's own) or 0 (everyone's). */
  visible(scopes = this.scopes.slice(1)): Named[] {
    const seen = new Map<string, Named>();
    for (const s of scopes) for (const [name, sym] of s.syms) if (sym.k === "var") seen.set(name, Object.assign(sym, { name }));
    return [...seen.values()];
  }
  get globals(): Named[] {
    return this.visible([this.scopes[0]]);
  }
  /** What tells the watcher that `line` is next, or null when nobody watches. */
  private look(line: number): (() => void) | null {
    const { watcher } = this.m;
    if (!watcher) return null;
    const vars = this.visible();
    return () => watcher.step(line, vars);
  }
  /** Notes which variables are inside a [ ], given the tokens from `from` to here. */
  private subscript(array: string | undefined, from: number) {
    if (!this.m.watcher || !array || !this.fn) return;
    const into = ((this.uses[this.fn.name] ??= {})[array] ??= []);
    let depth = 0;
    for (const t of this.toks.slice(from, this.p)) {
      if (t.t === "p" && (t.v === "[" || t.v === "]")) depth += t.v === "[" ? 1 : -1;
      const s = t.t === "id" && !depth ? this.find(t.v) : undefined;
      if (s?.k === "var" && s.ty.k === "int" && !into.includes(t.v)) into.push(t.v);
    }
  }
  private inScope<R>(f: () => R): R {
    this.scopes.push({ syms: new Map(), tags: new Map() });
    try {
      return f();
    } finally {
      this.scopes.pop();
    }
  }
  private declare(name: string, sym: Sym, line: number) {
    const old = this.scope.syms.get(name);
    if (old && !(old.k === "fn" && sym.k === "fn")) this.fail(`${name} is already declared in this block`, line);
    this.scope.syms.set(name, sym);
  }
  private header(name: string, header: string, line: number) {
    if (header && !this.headers.has(header)) this.fail(`${name} needs #include <${header}> at the top`, line);
  }

  // Types

  private isType(at = 0): boolean {
    const t = this.toks[this.p + at];
    if (t?.t !== "id") return false;
    if (KEYWORD_TYPES.has(t.v)) return true;
    const s = this.find(t.v);
    return s ? s.k === "type" : t.v in NAMED_TYPES;
  }

  private specifiers(): { ty: Ty; store: "typedef" | "static" | "extern" | null } {
    const line = this.line;
    const seen: string[] = [];
    let store: "typedef" | "static" | "extern" | null = null;
    let con = false;
    let ty: Ty | null = null;
    for (;;) {
      const { v, t } = this.tok;
      if (t !== "id") break;
      if (v === "const") con = true;
      else if (v === "typedef" || v === "static" || v === "extern") store = v;
      else if (v === "volatile" || v === "register" || v === "auto" || v === "inline") {
        // These change nothing here.
      } else if (v === "struct" || v === "union") {
        this.p++;
        ty = this.struct(v === "union");
        continue;
      } else if (v === "enum") {
        this.p++;
        ty = this.enumeration();
        continue;
      } else if (KEYWORD_TYPES.has(v)) {
        if ((v === "bool") && !this.headers.has("stdbool.h")) this.fail("bool needs #include <stdbool.h> at the top");
        seen.push(v);
      } else if (!ty && !seen.length && this.isType()) {
        const s = this.find(v);
        if (s?.k === "type") ty = s.ty;
        else {
          this.header(v, NAMED_TYPES[v].header, line);
          ty = NAMED_TYPES[v].ty;
        }
      } else break;
      this.p++;
    }
    if (!ty) {
      const has = (w: string) => seen.includes(w);
      const longs = seen.filter((w) => w === "long").length;
      const uns = has("unsigned");
      if (!seen.length) this.fail("A type such as int is missing here", line);
      if (has("void")) ty = T.VOID;
      else if (has("bool") || has("_Bool")) ty = T.BOOL;
      else if (has("float")) ty = T.FLOAT;
      else if (has("double")) ty = T.DOUBLE;
      else if (has("char")) ty = uns ? T.UCHAR : T.CHAR;
      else if (has("short")) ty = uns ? T.USHORT : T.SHORT;
      else if (longs) ty = longs > 1 ? (uns ? T.ULLONG : T.LLONG) : uns ? T.ULONG : T.LONG;
      else ty = uns ? T.UINT : T.INT;
    }
    return { ty: con && ty.k !== "struct" ? { ...ty, con } : ty, store };
  }

  private tag(name: string | null): Ty | undefined {
    if (name) for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].tags.has(name)) return this.scopes[i].tags.get(name);
    return undefined;
  }

  private struct(union: boolean): Ty {
    const line = this.line;
    const name = this.tok.t === "id" ? this.toks[this.p++].v : null;
    const old = this.is("{") ? (name ? this.scope.tags.get(name) : undefined) : this.tag(name);
    if (!name && !this.is("{")) this.fail("This struct needs a name or its { fields }");
    const ty: StructTy = old?.k === "struct" ? old : { k: "struct", tag: name ?? "", union, fields: null, size: 0, align: 1 };
    if (name && !old) this.scope.tags.set(name, ty);
    if (!this.eat("{")) return ty;
    if (ty.fields) this.fail(`struct ${name} is already defined`, line);
    const fields: T.Field[] = [];
    let end = 0;
    while (!this.eat("}")) {
      if (this.tok.t === "eof") this.fail("This struct is missing its closing }", line);
      const base = this.specifiers().ty;
      if (this.eat(";")) continue;
      do {
        const d = this.declarator(base);
        if (!d.name) this.fail("This field needs a name");
        if (this.is(":")) this.fail("Fields sized in bits aren't supported here");
        if (this.is("=")) this.fail("A field can't be given a value inside the struct");
        const size = T.sizeOf(d.ty, d.line);
        const align = T.alignOf(d.ty);
        if (fields.some((f) => f.name === d.name)) this.fail(`This struct already has a field ${d.name}`, d.line);
        const off = union ? 0 : Math.ceil(end / align) * align;
        fields.push({ name: d.name, ty: d.ty, off });
        end = Math.max(end, off + size);
        ty.align = Math.max(ty.align, align);
      } while (this.eat(","));
      this.need(";");
    }
    ty.size = Math.max(1, Math.ceil(end / ty.align) * ty.align);
    ty.fields = fields;
    return ty;
  }

  private enumeration(): Ty {
    if (this.tok.t === "id" && !this.is("{")) this.p++;
    if (!this.eat("{")) return T.INT;
    let v = 0;
    while (!this.eat("}")) {
      const name = this.name("name in this enum");
      if (this.eat("=")) v = Number(this.constant());
      this.declare(name, { k: "const", ty: T.INT, v: v++ }, this.before);
      if (!this.is("}")) this.need(",");
    }
    return T.INT;
  }

  private name(what: string): string {
    const t = this.tok;
    if (t.t !== "id") this.fail(`A ${what} is missing here`);
    if (RESERVED.has(t.v)) this.fail(`${t.v} is a C word, so it can't be a name`);
    this.p++;
    return t.v;
  }

  private constant(): Val {
    const n = this.conditional();
    if (n.c === undefined) this.fail("This must be a fixed number", n.line);
    return n.c;
  }

  private declarator(base: Ty): { ty: Ty; name: string | null; line: number } {
    let ty = base;
    while (this.eat("*")) {
      ty = T.ptr(ty);
      while (this.is("const") || this.is("volatile")) {
        if (this.is("const")) ty = { ...ty, con: true };
        this.p++;
      }
    }
    // A bracket here is either `(*name)` or, with no name, the parameters.
    if (this.is("(") && (this.is("*", 1) || (this.is("(", 1) && !this.isType(1)) || (this.toks[this.p + 1].t === "id" && !this.isType(1)))) {
      const inner = ++this.p;
      this.declarator(T.INT);
      this.need(")");
      ty = this.suffix(ty);
      const end = this.p;
      const params = this.params;
      this.p = inner;
      const d = this.declarator(ty);
      this.p = end;
      this.params = params;
      return d;
    }
    const line = this.line;
    const name = this.tok.t === "id" && !this.isType() ? this.name("name") : null;
    return { ty: this.suffix(ty), name, line };
  }

  private suffix(ty: Ty): Ty {
    const line = this.line;
    if (this.eat("[")) {
      if (this.eat("]")) return { k: "arr", of: this.suffix(ty), len: null };
      const n = this.expression();
      this.need("]");
      const of = this.suffix(ty);
      if (of.k === "arr" && of.len == null && !of.run) this.fail("Only the first [ ] can be left empty", line);
      if (n.ty.k !== "int") this.fail("An array's size must be a whole number", line);
      if (n.c !== undefined) {
        if (n.c < 0) this.fail("An array can't have a negative size", line);
        return { k: "arr", of, len: Number(n.c) };
      }
      if (this.scopes.length === 1) this.fail("Outside a function an array needs a fixed size", line);
      const { m } = this;
      const slot = this.slot(8);
      return {
        k: "arr",
        of,
        len: null,
        run: () => m.dv.getInt32(m.fp + slot, true),
        set: () => {
          const v = Number(n.ev());
          if (v < 1) m.fail(`This array is given the size ${v}`);
          m.dv.setInt32(m.fp + slot, v, true);
        },
      };
    }
    if (this.eat("(")) {
      const { params, names, va, open } = this.parameters();
      const ret = this.suffix(ty);
      if (ret.k === "arr") this.fail("A function can't return an array", line);
      return { k: "fn", ret, params, names, va, open };
    }
    return ty;
  }

  private parameters() {
    const { frame } = this;
    this.frame = 0;
    const scope: Scope = { syms: new Map(), tags: new Map() };
    this.scopes.push(scope);
    const params: Ty[] = [];
    const names: (string | null)[] = [];
    const offs: number[] = [];
    const sets: (() => void)[] = [];
    let va = false;
    let open = false;
    if (this.is("void") && this.is(")", 1)) this.p++;
    else if (this.is(")")) open = true;
    else
      do {
        if (this.eat("...")) {
          va = true;
          break;
        }
        const at = this.line;
        if (!this.isType()) this.fail(this.tok.t === "id" ? `${this.tok.v} needs a type here, such as int ${this.tok.v}` : "A type such as int is missing here");
        const d = this.declarator(this.specifiers().ty);
        const wasArray = d.ty.k === "arr";
        const ty = d.ty.k === "arr" ? T.ptr(d.ty.of) : d.ty.k === "fn" ? T.ptr(d.ty) : d.ty;
        if (ty.k === "void") this.fail("A parameter can't be void", at);
        this.collect(ty, sets);
        const off = this.slot(ty.k === "struct" ? T.sizeOf(ty, at) + GAP : 8);
        params.push(ty);
        names.push(d.name);
        offs.push(off);
        const { m } = this;
        if (d.name) this.declare(d.name, { k: "var", ty, off, addr: () => m.fp + off, wasArray }, at);
      } while (this.eat(","));
    this.need(")");
    this.scopes.pop();
    this.params = { scope, offs, frame: this.frame, sets };
    this.frame = frame;
    return { params, names, va, open };
  }

  /** The steps that fix the sizes of arrays whose length isn't known until now. */
  private collect(ty: Ty, into: (() => void)[]) {
    if (ty.k === "ptr") this.collect(ty.to, into);
    if (ty.k === "arr") {
      if (ty.set) into.push(ty.set);
      this.collect(ty.of, into);
    }
  }

  /** Room for `n` bytes among the function's locals. */
  private slot(n: number): number {
    const off = this.frame;
    this.frame = (off + n + 7) & ~7;
    return off;
  }

  private typeName(): Ty {
    const base = this.specifiers().ty;
    const d = this.declarator(base);
    if (d.name) this.fail(`${d.name} doesn't belong inside this type`, d.line);
    return d.ty;
  }

  // Expressions

  private node(ty: Ty, line: number, ev: () => Val, more?: Partial<Node>): Node {
    return { ty, line, ev, ...more };
  }
  private value(ty: Ty, line: number, v: Val): Node {
    return { ty, line, ev: () => v, c: v };
  }

  /** Something in memory. */
  private place(ty: Ty, line: number, addr: () => number, more?: Partial<Node>): Node {
    if (!T.isScalar(ty)) return { ty, line, ev: addr, addr, ...more };
    const read = this.m.reader(ty);
    return { ty, line, ev: () => read(addr()), addr, ...more };
  }

  /** An array used as a value is the address of its first place; a function is its own address. */
  private decay(n: Node): Node {
    if (n.ty.k === "arr") return { ty: T.ptr(n.ty.of), line: n.line, ev: n.ev, name: n.name, text: n.text };
    if (n.ty.k === "fn") return { ...n, ty: T.ptr(n.ty) };
    return n;
  }

  private number(n: Node, op: string): Node & { ty: IntTy | FltTy } {
    if (n.ty.k === "void") this.fail(`This gives nothing back, so ${op} has nothing to work on`, n.line);
    if (!T.isNum(n.ty)) this.fail(`${op} doesn't work on ${n.ty.k === "struct" ? `${T.aType(n.ty)}` : n.ty.k === "arr" ? "a whole array" : "a pointer"}`, n.line);
    return n as Node & { ty: IntTy | FltTy };
  }
  private test(n: Node): () => boolean {
    const d = this.decay(n);
    if (!T.isScalar(d.ty)) this.fail(d.ty.k === "void" ? "This gives nothing back, so it can't be a condition" : "This can't be a condition", n.line);
    const { ev } = d;
    return () => ev() !== 0;
  }

  /** The value as another number type. */
  private as(n: Node, to: Ty): Node {
    const f = T.converter(n.ty, to);
    if (!f) return n.ty === to ? n : { ...n, ty: to, addr: undefined, edge: undefined };
    const { ev } = n;
    return { ty: to, line: n.line, ev: () => f(ev()), c: n.c === undefined ? undefined : f(n.c) };
  }

  /** The value as it goes into a variable, parameter or return of type `to`, or an error saying why it can't. */
  private fit(n0: Node, to: Ty, where: string): Node {
    const n = this.decay(n0);
    const from = n.ty;
    if (from.k === "void") this.fail(`This gives nothing back, so there is nothing for ${where}`, n.line);
    if (T.isNum(to)) {
      if (T.isNum(from)) return this.as(n, to);
      if (to.name === "bool" && from.k === "ptr") return this.node(to, n.line, () => (n.ev() ? 1 : 0));
      this.fail(from.k === "ptr" ? `${where} is ${T.aType(to)} and this is an address. Is a * or [ ] missing?` : `${T.aType(from).replace(/^a/, "A")} can't go into ${where}, which is ${T.aType(to)}`, n.line);
    }
    if (to.k === "ptr") {
      if (from.k === "ptr") {
        const loose = (a: Ty, b: Ty) => a.k === "void" || b.k === "void" || T.same(a, b) || (a.k === "int" && b.k === "int" && a.size === b.size);
        if (!loose(from.to, to.to)) this.warn(n.line, `${where} is ${T.aType(to)} and this is ${T.aType(from)}`);
        return { ...n, ty: to };
      }
      if (n.c === 0) return { ...n, ty: to };
      if (T.isNum(from)) this.fail(`${where} is a pointer and this is ${T.aType(from)}. Is a & missing?`, n.line);
    }
    if (to.k === "struct" && T.same(from, to)) return n;
    return this.fail(`${T.aType(from).replace(/^a/, "A")} can't go into ${where}, which is ${T.aType(to)}`, n.line);
  }

  private expression(): Node {
    let n = this.assignment();
    while (this.is(",")) {
      this.p++;
      const a = n.bare ?? n.ev;
      const b = this.assignment();
      n = this.node(b.ty, b.line, () => (a(), b.ev()), { bare: () => (a(), (b.bare ?? b.ev)()) });
    }
    return n;
  }

  private assignment(): Node {
    const left = this.conditional();
    const op = this.tok.v;
    if (this.tok.t !== "p" || !ASSIGN.has(op)) return left;
    const { line } = this;
    this.p++;
    const right = this.assignment();
    const { addr, ty } = left;
    const name = left.name ?? "this";
    if (ty.k === "arr") this.fail(`${left.name ?? "An array"} is an array, so it can't be set with =. ${ty.of.k === "int" && ty.of.size === 1 ? "Use strcpy()" : "Copy it with a loop"}`, line);
    if (!addr) this.fail(`The left side of ${op} must be a variable`, line);
    if (ty.con) this.fail(`${name} is const, so it can't be changed`, line);
    const { m } = this;
    if (op === "=") {
      const v = this.fit(right, ty, left.name ?? "the left side");
      if (ty.k === "struct") {
        const { size } = ty;
        return this.node(ty, line, () => {
          const a = addr();
          m.copy(a, v.ev() as number, size);
          return a;
        });
      }
      const write = m.writer(ty);
      const { ev } = v;
      return this.node(ty, line, () => {
        const x = ev();
        write(addr(), x);
        return x;
      }, { assign: true });
    }
    return this.update(left, op.slice(0, -1) as Op, right, line, false);
  }

  /** `a += b`, `a++` and the like: the place is worked out once. */
  private update(left: Node, op: Op, right: Node, line: number, old: boolean): Node {
    const { m } = this;
    const { ty } = left;
    const addr = left.addr!;
    const read = m.reader(ty);
    const write = m.writer(ty);
    let next: (a: Val, b: Val) => Val;
    let by = this.decay(right);
    if (ty.k === "ptr") {
      if (op !== "+" && op !== "-") this.fail(`${op}= doesn't work on a pointer`, line);
      if (by.ty.k !== "int") this.fail("A pointer only moves by a whole number", line);
      const size = T.sizeEv(ty.to, line);
      const sign = op === "+" ? 1 : -1;
      next = (a, b) => (a as number) + sign * Number(b) * size();
    } else {
      const l = this.number(left, `${op}=`);
      by = this.number(by, `${op}=`);
      const shift = op === "<<" || op === ">>";
      const t = shift ? T.promote(l.ty) : T.common(l.ty, by.ty as IntTy | FltTy);
      this.whole(op, t, line);
      if (!shift) by = this.as(by, t);
      const up = T.converter(ty, t) ?? ((v: Val) => v);
      const down = T.converter(t, ty) ?? ((v: Val) => v);
      const f = T.arith(op, t, this.zero);
      next = (a, b) => down(f(up(a), b));
    }
    const { ev } = by;
    return this.node(ty, line, () => {
      const b = ev();
      const a = addr();
      const was = read(a);
      const now = next(was, b);
      write(a, now);
      return old ? was : now;
    });
  }

  private readonly zero = (): never => this.m.fail("This divides by zero");

  private whole(op: string, t: Ty, line: number) {
    if (t.k === "flt" && !["+", "-", "*", "/"].includes(op)) this.fail(op === "%" ? "% only works on whole numbers. Use fmod() for these" : `${op} only works on whole numbers`, line);
  }

  private conditional(): Node {
    const n = this.binary(0);
    if (!this.is("?")) return n;
    const { line } = this;
    this.p++;
    const cond = this.test(n);
    let a = this.decay(this.expression());
    this.need(":");
    let b = this.decay(this.conditional());
    let ty = a.ty;
    if (T.isNum(a.ty) && T.isNum(b.ty)) {
      ty = T.common(a.ty, b.ty);
      a = this.as(a, ty);
      b = this.as(b, ty);
    } else if (a.ty.k === "ptr" && (b.ty.k === "ptr" || b.c === 0)) ty = a.ty.to.k === "void" && b.ty.k === "ptr" ? b.ty : a.ty;
    else if (b.ty.k === "ptr" && a.c === 0) ty = b.ty;
    else if (!T.same(a.ty, b.ty)) this.fail("The two sides of : are different types", line);
    const x = a.ev;
    const y = b.ev;
    return this.node(ty, line, () => (cond() ? x() : y()), { c: n.c === undefined ? undefined : n.c !== 0 ? a.c : b.c });
  }

  private binary(level: number): Node {
    if (level === LEVELS.length) return this.cast();
    let n = this.binary(level + 1);
    while (this.tok.t === "p" && LEVELS[level].includes(this.tok.v)) {
      const { v: op, line } = this.tok;
      this.p++;
      n = this.combine(op, n, this.binary(level + 1), line);
    }
    return n;
  }

  private combine(op: string, a0: Node, b0: Node, line: number): Node {
    if (op === "&&" || op === "||") {
      const a = this.test(a0);
      const b = this.test(b0);
      return this.node(T.INT, line, op === "&&" ? () => (a() && b() ? 1 : 0) : () => (a() || b() ? 1 : 0));
    }
    const a = this.decay(a0);
    const b = this.decay(b0);
    const compare = ["==", "!=", "<", ">", "<=", ">="].includes(op);
    if (a.ty.k === "ptr" || b.ty.k === "ptr") {
      if (compare) {
        if (a0.text !== undefined || b0.text !== undefined) this.warn(line, `${op} compares addresses, not the text. Use strcmp()`);
        if ((a.ty.k !== "ptr" && a.c !== 0) || (b.ty.k !== "ptr" && b.c !== 0)) this.fail("This compares an address with a number. Is a * or [ ] missing?", line);
        return this.node(T.INT, line, this.comparing(op, a.ev, b.ev));
      }
      if (a.ty.k === "ptr" && b.ty.k === "ptr" && op === "-") {
        const size = T.sizeEv(a.ty.to, line);
        return this.node(T.LONG, line, () => ((a.ev() as number) - (b.ev() as number)) / size());
      }
      const [p, i] = a.ty.k === "ptr" ? [a, b] : [b, a];
      if (i.ty.k !== "int" || !(op === "+" || (op === "-" && p === a))) this.fail(`${op} doesn't work on ${a.ty.k === "ptr" && b.ty.k === "ptr" ? "two pointers" : "a pointer and this"}`, line);
      const size = T.sizeEv((p.ty as T.PtrTy).to, line);
      const sign = op === "+" ? 1 : -1;
      return this.node(p.ty, line, () => (p.ev() as number) + sign * Number(i.ev()) * size(), { name: p.name });
    }
    const x = this.number(a, op);
    const y = this.number(b, op);
    if (op === "<<" || op === ">>") {
      const t = T.promote(x.ty);
      this.whole(op, t, line);
      this.whole(op, y.ty, line);
      const f = T.arith(op, t, this.zero);
      const l = this.as(x, t);
      return this.node(t, line, () => f(l.ev(), y.ev()), { c: l.c !== undefined && y.c !== undefined ? f(l.c, y.c) : undefined });
    }
    const t = T.common(x.ty, y.ty);
    const l = this.as(x, t);
    const r = this.as(y, t);
    const known = l.c !== undefined && r.c !== undefined;
    if (compare) {
      const f = this.comparing(op, l.ev, r.ev);
      return this.node(T.INT, line, f, { c: known ? f() : undefined });
    }
    this.whole(op, t, line);
    if ((op === "/" || op === "%") && r.c === 0 && t.k === "int") this.fail("This divides by zero", line);
    const f = T.arith(op as Op, t, this.zero);
    const le = l.ev;
    const re = r.ev;
    return this.node(t, line, () => f(le(), re()), { c: known ? f(l.c!, r.c!) : undefined });
  }

  private comparing(op: string, a: () => Val, b: () => Val): () => number {
    switch (op) {
      case "==":
        return () => (a() === b() ? 1 : 0);
      case "!=":
        return () => (a() !== b() ? 1 : 0);
      case "<":
        return () => (a() < b() ? 1 : 0);
      case ">":
        return () => (a() > b() ? 1 : 0);
      case "<=":
        return () => (a() <= b() ? 1 : 0);
      default:
        return () => (a() >= b() ? 1 : 0);
    }
  }

  private cast(): Node {
    if (!this.is("(") || !this.isType(1)) return this.unary();
    const { line } = this;
    this.p++;
    const ty = this.typeName();
    this.need(")");
    if (this.is("{")) return this.literal(ty, line);
    const n = this.decay(this.cast());
    if (ty.k === "void") return this.node(ty, line, n.ev);
    if (!T.isScalar(ty) || !T.isScalar(n.ty)) this.fail(`This can't be turned into ${T.aType(ty)}`, line);
    return { ...this.as(n, ty), name: undefined, text: undefined };
  }

  /** `(struct point){1, 2}` */
  private literal(ty: Ty, line: number): Node {
    const steps: ((a: number) => void)[] = [];
    const done = this.initial(ty, steps);
    const size = T.sizeOf(done, line);
    const off = this.slot(size + GAP);
    const { m } = this;
    return this.place(done, line, () => {
      const a = m.fp + off;
      m.state.fill(SET, a, a + size);
      m.bytes.fill(0, a, a + size);
      for (const s of steps) s(a);
      return a;
    });
  }

  private unary(): Node {
    const { v: op, line, t } = this.tok;
    if (t === "id" && op === "sizeof") return this.sizeof();
    if (t !== "p") return this.postfix();
    switch (op) {
      case "++":
      case "--": {
        this.p++;
        const n = this.unary();
        if (!n.addr || !T.isScalar(n.ty)) this.fail(`${op} needs a variable`, line);
        if (n.ty.con) this.fail(`${n.name ?? "This"} is const, so it can't be changed`, line);
        return this.update(n, op === "++" ? "+" : "-", this.value(T.INT, line, 1), line, false);
      }
      case "&": {
        this.p++;
        const n = this.cast();
        if (n.ty.k === "fn") return this.decay(n);
        const at = n.edge ?? n.addr;
        if (!at) this.fail("& needs a variable", line);
        return this.node(T.ptr(n.ty), line, at, { name: n.name });
      }
      case "*": {
        this.p++;
        const n = this.decay(this.cast());
        if (n.ty.k !== "ptr") this.fail(`* needs a pointer, and ${n.name ?? "this"} is ${T.aType(n.ty)}`, line);
        if (n.ty.to.k === "void") this.fail("A void * must be turned into another pointer type first, such as (int *)", line);
        if (n.ty.to.k === "fn") return this.node(n.ty.to, line, n.ev);
        return this.place(n.ty.to, line, n.ev as () => number);
      }
      case "-":
      case "+":
      case "~": {
        this.p++;
        const n = this.number(this.cast(), op);
        const ty = T.promote(n.ty);
        const x = this.as(n, ty);
        if (op === "+") return this.node(ty, line, x.ev, { c: x.c });
        if (op === "~") {
          this.whole("~", ty, line);
          const f = T.arith("^", ty, this.zero);
          const ones = T.converter(T.INT, ty)?.(-1) ?? -1;
          return this.node(ty, line, () => f(x.ev(), ones), { c: x.c === undefined ? undefined : f(x.c, ones) });
        }
        if (ty.k === "flt") return this.node(ty, line, () => -(x.ev() as number), { c: x.c === undefined ? undefined : -(x.c as number) });
        const f = T.arith("-", ty, this.zero);
        return this.node(ty, line, () => f(0, x.ev()), { c: x.c === undefined ? undefined : f(0, x.c) });
      }
      case "!": {
        this.p++;
        const n = this.cast();
        const yes = this.test(n);
        return this.node(T.INT, line, () => (yes() ? 0 : 1), { c: n.c === undefined ? undefined : n.c !== 0 ? 0 : 1 });
      }
      default:
        return this.postfix();
    }
  }

  private sizeof(): Node {
    const { line } = this;
    this.p++;
    let ty: Ty;
    if (this.is("(") && this.isType(1)) {
      this.p++;
      ty = this.typeName();
      this.need(")");
    } else {
      const n = this.unary();
      ty = n.ty;
      const s = n.name ? this.find(n.name) : undefined;
      if (s?.k === "var" && s.wasArray && ty.k === "ptr" && n.addr) this.warn(line, `Inside a function ${n.name} is only a pointer, so sizeof gives 8 and not the array's size. Pass the length in`);
    }
    if (T.isVla(ty)) {
      const size = T.sizeEv(ty, line);
      return this.node(T.ULONG, line, size);
    }
    return this.value(T.ULONG, line, T.sizeOf(ty, line));
  }

  private postfix(): Node {
    let n = this.primary();
    for (;;) {
      const { line } = this;
      if (this.tok.t !== "p") return n;
      if (this.eat("[")) {
        const from = this.p;
        const i = this.expression();
        this.subscript(n.name, from);
        this.need("]");
        n = this.index(n, i, line);
      } else if (this.eat("(")) n = this.call(n, line);
      else if (this.is(".") || this.is("->")) {
        const arrow = this.toks[this.p++].v === "->";
        const field = this.name("field name");
        n = this.member(n, field, arrow, line);
      } else if (this.is("++") || this.is("--")) {
        const op = this.toks[this.p++].v;
        if (!n.addr || !T.isScalar(n.ty)) this.fail(`${op} needs a variable`, line);
        if (n.ty.con) this.fail(`${n.name ?? "This"} is const, so it can't be changed`, line);
        const now = this.update(n, op === "++" ? "+" : "-", this.value(T.INT, line, 1), line, true);
        n = now;
      } else return n;
    }
  }

  private index(base0: Node, i0: Node, line: number): Node {
    const [base, i] = base0.ty.k === "int" && i0.ty.k !== "int" ? [i0, base0] : [base0, i0];
    if (base.ty.k !== "arr" && base.ty.k !== "ptr") this.fail(`${base.name ?? "This"} isn't an array, so [ ] doesn't work on it`, line);
    if (i.ty.k !== "int") this.fail("The place inside [ ] must be a whole number", line);
    const of = base.ty.k === "arr" ? base.ty.of : base.ty.to;
    if (of.k === "void") this.fail("A void * must be turned into another pointer type first, such as (int *)", line);
    const at = base.ev as () => number;
    const { ev } = i;
    const { m } = this;
    const name = base.name ?? "the array";
    const fixed = T.isVla(of) ? 0 : T.sizeOf(of, line);
    const size = T.sizeEv(of, line);
    const more = { name: base.name && `${base.name}[ ]` };
    if (base.ty.k === "ptr" || (base.ty.len == null && !base.ty.run)) return this.place(of, line, fixed ? () => at() + Number(ev()) * fixed : () => at() + Number(ev()) * size(), more);
    const { len, run } = base.ty as ArrTy;
    const upTo = (last: number) => () => {
      const a = at();
      const k = Number(ev());
      const n = len ?? run!();
      if (k < 0 || k >= n + last) m.fail(`${name.replace("[ ]", "[…]")}[${k}] is outside the array, which has ${n} ${n === 1 ? "place" : "places"}${n > 1 ? `, 0 to ${n - 1}` : ", 0"}`);
      return a + k * (fixed || size());
    };
    return this.place(of, line, upTo(0), { ...more, edge: upTo(1) });
  }

  private member(n: Node, field: string, arrow: boolean, line: number): Node {
    const base = arrow ? this.decay(n) : n;
    const st = arrow && base.ty.k === "ptr" ? base.ty.to : base.ty;
    if (st.k !== "struct" || (arrow && base.ty.k !== "ptr")) this.fail(st.k === "ptr" && st.to.k === "struct" ? `${n.name ?? "This"} is a pointer, so use -> and not .` : `${n.name ?? "This"} isn't a struct, so it has no .${field}`, line);
    if (arrow && base.ty.k !== "ptr") this.fail(`${n.name ?? "This"} isn't a pointer, so use . and not ->`, line);
    if (!st.fields) this.fail(`${T.tyName(st)} isn't defined`, line);
    const f = st.fields.find((x) => x.name === field);
    if (!f) this.fail(`${T.tyName(st)} has no field called ${field}`, line);
    const { off } = f;
    const { m } = this;
    const at = (arrow ? base.ev : (base.addr ?? base.ev)) as () => number;
    const more = { name: `${n.name ?? ""}${arrow ? "->" : "."}${field}` };
    if (!arrow) return this.place(f.ty, line, () => at() + off, base.addr ? more : { ...more });
    return this.place(f.ty, line, () => {
      const a = at();
      if (a === 0) m.fail(`${n.name ?? "This pointer"} is NULL, so it has no ${field}`);
      return a + off;
    }, more);
  }

  private call(target: Node, line: number): Node {
    const args: Node[] = [];
    if (!this.eat(")")) {
      do args.push(this.assignment());
      while (this.eat(","));
      this.need(")");
    }
    const { m } = this;
    const { name } = target;
    const what = name ? `${name}()` : "This function";
    const lib = target.lib;
    const ty = target.ty.k === "ptr" ? target.ty.to : target.ty;
    if (ty.k !== "fn") this.fail(`${name ?? "This"} isn't a function`, line);
    const most = ty.params.length;
    if (!ty.open && (args.length < most || (args.length > most && !ty.va))) this.fail(`${what} takes ${most === 0 ? "nothing" : `${most} ${most === 1 ? "value" : "values"}`}, and this gives ${args.length}`, line);
    const given = args.map((a, i) => {
      if (i < most) return this.fit(a, ty.params[i], ty.names[i] ?? `value ${i + 1} of ${what}`);
      const d = this.decay(a);
      if (d.ty.k === "void") this.fail(`Value ${i + 1} gives nothing back`, a.line);
      return d.ty.k === "flt" ? this.as(d, T.DOUBLE) : d.ty.k === "int" ? this.as(d, T.promote(d.ty)) : d;
    });
    if (name && ty.va) {
      const f = most - 1;
      const { text } = args[f];
      if (text !== undefined) {
        const bad = formatFault(name, text, args.slice(most).map((a) => a.ty));
        if (bad) this.fail(bad, line);
      }
    }
    const evs = given.map((g) => g.ev);
    const n = evs.length;
    const take = () => {
      const out = new Array<Val>(n);
      for (let i = 0; i < n; i++) out[i] = evs[i]();
      return out;
    };
    if (lib) {
      const types = given.map((g) => g.ty);
      const run = () => lib.run(m, take(), types);
      return this.node(ty.ret, line, run as () => Val, { bare: run });
    }
    const fn = target.fn;
    const ptr = target.ev as () => number;
    const pick = fn ? () => fn : () => m.fnAt(ptr());
    if (ty.ret.k === "struct") {
      const size = T.sizeOf(ty.ret, line);
      const off = this.slot(size + GAP);
      return this.node(ty.ret, line, () => {
        const a = m.fp + off;
        const f = pick();
        const given = take();
        m.state.fill(UNSET, a, a + size);
        if (m.call(f, given, { a, n: size }) === undefined) m.fail(`${f.name}() ended without a return`);
        return a;
      });
    }
    const bare = () => m.call(pick(), take());
    if (ty.ret.k === "void") return this.node(ty.ret, line, bare as () => Val, { bare });
    return this.node(ty.ret, line, () => {
      const r = bare();
      if (r === undefined) m.fail(`${what} ended without a return, so it gives no value here`);
      return r!;
    }, { bare });
  }

  private primary(): Node {
    const tok = this.tok;
    const { line } = tok;
    const { m } = this;
    if (tok.t === "num") {
      this.p++;
      return this.literalNumber(tok.v, line);
    }
    if (tok.t === "chr") {
      this.p++;
      const c = tok.v.charCodeAt(0);
      return this.value(T.INT, line, c > 127 ? c - 256 : c);
    }
    if (tok.t === "str") {
      let s = "";
      while (this.tok.t === "str") s += this.toks[this.p++].v;
      const bytes = [...new TextEncoder().encode(s)].map((b) => String.fromCharCode(b)).join("");
      const a = m.text(bytes);
      return { ty: { k: "arr", of: T.CHAR, len: bytes.length + 1 }, line, ev: () => a, addr: () => a, text: bytes };
    }
    if (this.eat("(")) {
      const n = this.expression();
      this.need(")");
      return { ...n, assign: false };
    }
    if (tok.t !== "id") this.fail(tok.t === "eof" ? "The program ends in the middle. Is a } missing?" : `Something is missing before ${tok.v}`, tok.t === "eof" ? line : this.before === line ? line : this.before);
    if (RESERVED.has(tok.v)) this.fail(tok.v === "else" ? "This else has no if just before it. Is there a ; or a missing } above?" : `${tok.v} can't be used here`);
    this.p++;
    const s = this.find(tok.v);
    if (!s) return this.outside(tok.v, line);
    if (s.k === "const") return this.value(s.ty, line, s.v);
    if (s.k === "type") this.fail(`${tok.v} is a type, not a variable`, line);
    if (s.k === "fn") return { ty: s.fn.ty, line, ev: () => s.fn.addr, name: tok.v, fn: s.fn };
    const { ty, off } = s;
    if (off === undefined || !T.isScalar(ty)) return this.place(ty, line, s.addr, { name: tok.v });
    const read = m.reader(ty);
    const { state } = m;
    const unset = () => m.fail(`${tok.v} is used before it is given a value`);
    return {
      ty,
      line,
      name: tok.v,
      addr: s.addr,
      ev: () => {
        const a = m.fp + off;
        if (state[a] === UNSET) unset();
        return read(a);
      },
    };
  }

  /** A name the program doesn't declare: the standard library's, or a mistake. */
  private outside(name: string, line: number): Node {
    const lib = library.get(name);
    if (lib) {
      this.header(`${name}()`, lib.header, line);
      return { ty: lib.ty, line, name, lib, ev: () => this.wrap(name) };
    }
    const c = CONSTANTS[name];
    if (c) {
      this.header(name, c.header, line);
      return this.value(c.ty, line, c.v);
    }
    if (name in MISSING) this.fail(MISSING[name], line);
    if (name in NAMED_TYPES) this.header(name, NAMED_TYPES[name].header, line);
    const near = this.near(name);
    if (this.is("(")) this.fail(`There is no function called ${name}${near ? `. Did you mean ${near}?` : ". Write it above this one, or check the spelling"}`, line);
    return this.fail(`${name} isn't declared${near ? `. Did you mean ${near}?` : ""}`, line);
  }

  /** A standard function passed as a value, such as qsort's comparison. */
  private wrap(name: string): number {
    return this.m.fail(`${name}() can't be passed around here. Write a small function that calls it`);
  }

  private near(name: string): string | null {
    const names = [...this.scopes.flatMap((s) => [...s.syms.keys()]), ...(this.is("(") ? library.keys() : [])];
    const far = (a: string, b: string) => {
      let row = Array.from({ length: b.length + 1 }, (_, i) => i);
      let last = row;
      for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
          next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], last[j - 2] + 1);
        }
        last = row;
        row = next;
      }
      return row[b.length];
    };
    if (name.length < 3) return names.find((n) => n.toLowerCase() === name.toLowerCase()) ?? null;
    return names.find((n) => n.length > 2 && far(n.toLowerCase(), name.toLowerCase()) <= (name.length > 5 ? 2 : 1)) ?? null;
  }

  private literalNumber(v: string, line: number): Node {
    const hex = /^0[xX]/.test(v);
    const tail = (hex ? /[uUlL]*$/ : /[uUlLfF]*$/).exec(v)![0].toLowerCase();
    const body = v.slice(0, v.length - tail.length);
    if (!hex && /[.eE]/.test(body)) return this.value(tail.includes("f") ? T.FLOAT : T.DOUBLE, line, tail.includes("f") ? Math.fround(Number(body)) : Number(body));
    if (tail.includes("f")) this.fail(`${v} needs a point: ${body}.0f`, line);
    const oct = /^0\d/.test(body);
    if (oct && /[89]/.test(body)) this.fail(`A number starting with 0 is read in base 8, so ${body} can't have an 8 or 9`, line);
    const n = T.norm(BigInt(oct ? `0o${body.slice(1)}` : body));
    const uns = tail.includes("u");
    const longs = (tail.match(/l/g) ?? []).length;
    const small = n <= (uns || hex || oct ? 0xffffffff : 0x7fffffff) && !longs;
    const ty = small ? (uns || n > 0x7fffffff ? T.UINT : T.INT) : longs > 1 ? (uns ? T.ULLONG : T.LLONG) : uns ? T.ULONG : T.LONG;
    return this.value(ty, line, n);
  }

  // Starting values

  /** Reads what follows = into steps that fill memory at an address. Returns the type, with an open [ ] filled in. */
  private initial(ty: Ty, steps: ((a: number) => void)[]): Ty {
    if (ty.k === "arr" && ty.len == null) {
      if (this.isText(ty)) {
        const text = this.primary().text!;
        this.fillText(0, text, steps, text.length + 1);
        return { ...ty, len: text.length + 1 };
      }
      if (!this.eat("{")) this.fail("An array's starting values go inside { }");
      return { ...ty, len: Math.max(1, this.list(ty, 0, steps, true)) };
    }
    this.one(ty, 0, steps);
    return ty;
  }

  private isText(ty: Ty): boolean {
    return ty.k === "arr" && ty.of.k === "int" && ty.of.size === 1 && this.tok.t === "str";
  }
  private fillText(off: number, text: string, steps: ((a: number) => void)[], room: number) {
    if (text.length > room) this.fail(`This text needs ${text.length + 1} places, with one for the '\\0', and the array has ${room}`, this.before);
    const { m } = this;
    steps.push((a) => {
      for (let i = 0; i < text.length; i++) m.bytes[a + off + i] = text.charCodeAt(i);
    });
  }

  private one(ty: Ty, off: number, steps: ((a: number) => void)[]) {
    const { m, line } = this;
    if (ty.k === "arr" && this.isText(ty)) return this.fillText(off, this.primary().text!, steps, ty.len ?? 0);
    if (ty.k === "arr" || ty.k === "struct") {
      if (this.eat("{")) return void this.list(ty, off, steps, true);
      if (ty.k === "struct") {
        const { p } = this;
        const n = this.isType(1) || this.tok.t === "id" ? this.assignment() : null;
        if (n && T.same(n.ty, ty)) {
          steps.push((a) => m.copy(a + off, n.ev() as number, ty.size));
          return;
        }
        this.p = p;
      }
      return void this.list(ty, off, steps, false);
    }
    const braced = this.eat("{");
    const n = this.fit(this.assignment(), ty, "this variable");
    if (braced) this.need("}");
    const write = m.writer(ty);
    const { ev } = n;
    steps.push((a) => {
      m.line = line;
      write(a + off, ev());
    });
  }

  private list(ty: ArrTy | StructTy, off: number, steps: ((a: number) => void)[], braced: boolean): number {
    const count = ty.k === "arr" ? (ty.len ?? Infinity) : ty.union ? 1 : (ty.fields?.length ?? 0);
    const { line } = this;
    let i = 0;
    let most = 0;
    while (!this.is("}")) {
      if (braced && this.eat("[")) {
        i = Number(this.constant());
        this.need("]");
        this.need("=");
      } else if (braced && ty.k === "struct" && this.is(".")) {
        this.p++;
        const name = this.name("field name");
        i = ty.fields!.findIndex((f) => f.name === name);
        if (i < 0) this.fail(`${T.tyName(ty)} has no field called ${name}`);
        this.need("=");
      }
      if (i >= count) this.fail(ty.k === "arr" ? `This gives more values than the array's ${count} places` : `This gives more values than ${T.tyName(ty)} has fields`, line);
      if (ty.k === "arr") this.one(ty.of, off + i * T.sizeOf(ty.of, line), steps);
      else this.one(ty.fields![i].ty, off + ty.fields![i].off, steps);
      most = Math.max(most, ++i);
      if (!braced && (i >= count || this.is("}", 1))) break;
      if (!this.eat(",")) break;
    }
    if (braced) this.need("}");
    return most;
  }

  // Declarations

  /** Declares variables in a function and returns the step that sets them up. */
  private locals(): Run {
    const { ty: base, store } = this.specifiers();
    const { m } = this;
    const runs: (() => void)[] = [];
    if (this.eat(";")) return () => NEXT;
    do {
      const d = this.declarator(base);
      const { line } = d;
      if (!d.name) this.fail("A name is missing here");
      const { name } = d;
      if (store === "typedef") {
        this.declare(name, { k: "type", ty: d.ty }, line);
        continue;
      }
      if (d.ty.k === "fn") {
        this.prototype(name, d.ty, line);
        continue;
      }
      if (d.ty.k === "void") this.fail(`${name} can't be void`, line);
      if (store === "static") {
        this.global(name, d.ty, line);
        continue;
      }
      if (T.isVla(d.ty)) {
        const sets: (() => void)[] = [];
        this.collect(d.ty, sets);
        const size = T.sizeEv(d.ty, line);
        const slot = this.slot(8);
        this.vla = true;
        this.declare(name, { k: "var", ty: d.ty, addr: () => m.dv.getInt32(m.fp + slot, true) }, line);
        if (this.is("=")) this.fail(`${name}'s size isn't fixed, so it can't have starting values. Fill it with a loop`);
        runs.push(() => {
          m.line = line;
          for (const s of sets) s();
          const n = size();
          const a = ((m.sp + 15) & ~15) + GAP;
          if (a + n + GAP > 8 * 1024 * 1024) m.fail(`${name} is too big`);
          m.sp = a + n + GAP;
          m.state.fill(UNSET, a, a + n);
          m.dv.setInt32(m.fp + slot, a, true);
        });
        continue;
      }
      // The name counts from here, so `int *p = malloc(sizeof *p)` works; its place is set once its size is known.
      let off = 0;
      const sym: Sym = { k: "var", ty: d.ty, addr: () => m.fp + off };
      if (T.isScalar(d.ty)) {
        const { size } = d.ty.k === "ptr" ? { size: 8 } : (d.ty as IntTy | FltTy);
        off = this.slot(size + 8);
        sym.off = off;
        this.declare(name, sym, line);
        if (!this.eat("=")) {
          runs.push(() => m.state.fill(UNSET, m.fp + off, m.fp + off + size));
          continue;
        }
        if (this.is("{")) this.p++;
        const n = this.fit(this.assignment(), d.ty, name);
        this.eat("}");
        const write = m.writer(d.ty);
        const { ev } = n;
        runs.push(() => {
          m.line = line;
          const v = ev();
          const a = m.fp + off;
          m.state.fill(UNSET, a, a + size);
          write(a, v);
        });
        continue;
      }
      this.declare(name, sym, line);
      const steps: ((a: number) => void)[] = [];
      const set = this.eat("=");
      if (set) sym.ty = this.initial(d.ty, steps);
      const size = T.sizeOf(sym.ty, line);
      off = this.slot(size + GAP);
      runs.push(() => {
        const a = m.fp + off;
        m.line = line;
        m.state.fill(set ? SET : UNSET, a, a + size);
        if (set) m.bytes.fill(0, a, a + size);
        for (const s of steps) s(a);
      });
    } while (this.eat(","));
    this.need(";");
    if (runs.length === 1) {
      const [only] = runs;
      return () => (only(), NEXT);
    }
    return () => {
      for (const r of runs) r();
      return NEXT;
    };
  }

  private global(name: string, ty: Ty, line: number) {
    const { m } = this;
    let a = 0;
    const sym: Sym = { k: "var", ty, addr: () => a };
    const old = this.scope.syms.get(name);
    if (old?.k === "var" && T.same(old.ty, ty) && !this.is("=")) return;
    this.declare(name, sym, line);
    const steps: ((a: number) => void)[] = [];
    if (this.eat("=")) sym.ty = this.initial(ty, steps);
    a = m.reserve(T.sizeOf(sym.ty, line), SET);
    if (!a) this.fail(`${name} is too big for the memory here`, line);
    if (steps.length)
      this.start.push(() => {
        m.line = line;
        for (const s of steps) s(a);
      });
  }

  private prototype(name: string, ty: FnTy, line: number): Fn {
    const old = this.scopes[0].syms.get(name);
    if (old?.k === "fn") {
      if (!T.same(old.fn.ty, ty)) this.fail(`${name}() was declared differently on line ${old.fn.line}`, line);
      return old.fn;
    }
    if (old) this.fail(`${name} is already declared`, line);
    const fn = this.m.addFn({ name, ty, line, frame: 0, params: [], body: null, enter: [] });
    this.scopes[0].syms.set(name, { k: "fn", fn });
    return fn;
  }

  private outer() {
    if (this.eat(";")) return;
    const { line } = this;
    if (!this.isType()) {
      const { v } = this.tok;
      if (v === "}") this.fail("There is one } too many here");
      if (this.tok.t === "id" && this.is("(", 1)) this.fail(v === "main" ? "Write int main()" : RESERVED.has(v) || library.has(v) ? `This is outside every function. Is there an extra } above?` : `${v}() needs a type in front, such as int or void`);
      this.fail(this.tok.t === "id" && RESERVED.has(v) ? `This ${v} is outside every function. Is there an extra } above?` : this.tok.t === "id" ? `${v} isn't a type C knows` : `${v} can't start a line here`);
    }
    const { ty: base, store } = this.specifiers();
    if (this.eat(";")) return;
    do {
      const d = this.declarator(base);
      if (!d.name) this.fail("A name is missing here", d.line);
      const { name } = d;
      if (store === "typedef") {
        this.declare(name, { k: "type", ty: d.ty }, d.line);
        continue;
      }
      if (d.ty.k === "fn") {
        const fn = this.prototype(name, d.ty, d.line);
        if (!this.is("{")) continue;
        this.define(fn, d.ty, line);
        return;
      }
      if (d.ty.k === "void") this.fail(`${name} can't be void`, d.line);
      if (store !== "extern" || this.is("=")) this.global(name, d.ty, d.line);
    } while (this.eat(","));
    this.need(";", this.is("{") ? "A function needs ( ) after its name" : undefined);
  }

  private define(fn: Fn, ty: FnTy, line: number) {
    if (fn.body) this.fail(`${fn.name}() is written twice`, line);
    if (fn.name === "main" && ty.ret.k === "void") this.warn(line, "main should be int main(), and end with return 0");
    ty.names.forEach((n, i) => {
      if (!n) this.fail(`Value ${i + 1} of ${fn.name}() needs a name`, line);
    });
    const params = this.params!;
    // Set before the body is read, so the function can call itself.
    fn.ty = ty;
    fn.params = params.offs;
    fn.enter = params.sets;
    this.frame = params.frame;
    this.fn = fn;
    this.vla = false;
    this.scopes.push(params.scope);
    const body = this.block(line);
    // Falling off the end shows what the last line did; a return shows it on its own line.
    const show = this.look(this.before);
    this.scopes.pop();
    fn.body = show
      ? () => {
          const r = body();
          if (r === NEXT) show();
          return r;
        }
      : body;
    fn.frame = (this.frame + GAP + 15) & ~15;
    this.fn = null;
  }

  // Statements

  /** What is between { and }, in the current scope. */
  private block(open: number): Run {
    this.need("{");
    const outer = this.vla;
    this.vla = false;
    const list: Run[] = [];
    while (!this.eat("}")) {
      if (this.tok.t === "eof") this.fail("This { is never closed with a }", open);
      list.push(this.isType() && !this.is(":", 1) ? this.declared() : this.statement());
    }
    const run = this.sequence(list);
    const own = this.vla;
    this.vla = outer;
    if (!own) return run;
    const { m } = this;
    return () => {
      const { sp } = m;
      const r = run();
      m.state.fill(NONE, sp, m.sp);
      m.sp = sp;
      return r;
    };
  }

  /** Declarations as a line of their own, which is worth a stop only when something is given a value. */
  private declared(): Run {
    const show = this.look(this.line);
    const from = this.p;
    const run = this.locals();
    if (!show || !this.toks.slice(from, this.p).some((t) => t.t === "p" && t.v === "=")) return run;
    return () => (show(), run());
  }

  private sequence(list: Run[]): Run {
    if (list.length === 1) return list[0];
    if (list.length === 2) {
      const [a, b] = list;
      return () => a() || b();
    }
    return () => {
      for (let i = 0; i < list.length; i++) {
        const r = list[i]();
        if (r) return r;
      }
      return NEXT;
    };
  }

  private condition(what: string): () => boolean {
    this.need("(", `${what} needs its condition in ( )`);
    const n = this.expression();
    this.need(")");
    if (n.assign) this.warn(n.line, "= puts a value in here. Use == to compare");
    return this.test(n);
  }

  /** The part an if or a loop runs. */
  private inner(what: string): Run {
    if (this.is(";") && this.is("{", 1)) this.warn(this.line, `The ; ends this ${what} here, so the { } below always runs once`);
    if (this.isType()) this.fail("Put a declaration here inside { }");
    return this.statement();
  }
  private loop(what: string): Run {
    this.loops++;
    const { switches } = this;
    this.switches = 0;
    const body = this.inner(what);
    this.loops--;
    this.switches = switches;
    return body;
  }

  private statement(): Run {
    const { line, v, t } = this.tok;
    // A loop stops at its own condition on every turn, and { } and ; do nothing themselves.
    const show = (t === "p" && (v === "{" || v === ";")) || (t === "id" && (v === "while" || v === "do" || v === "for")) ? null : this.look(line);
    const run = this.plain();
    return show ? () => (show(), run()) : run;
  }
  private plain(): Run {
    const { line, v } = this.tok;
    const { m } = this;
    if (this.tok.t === "p") {
      if (v === "{") return this.inScope(() => this.block(line));
      if (this.eat(";")) return () => NEXT;
    }
    if (this.tok.t === "id") {
      switch (v) {
        case "if": {
          this.p++;
          const cond = this.condition("if");
          const yes = this.inner("if");
          const no = this.eat("else") ? this.inner("else") : null;
          return () => {
            m.line = line;
            return cond() ? yes() : no ? no() : NEXT;
          };
        }
        case "while": {
          this.p++;
          const show = this.look(line);
          const cond = this.condition("while");
          const body = this.loop("while");
          return () => {
            for (;;) {
              m.line = line;
              m.tick();
              show?.();
              if (!cond()) return NEXT;
              const r = body();
              if (r === BREAK) return NEXT;
              if (r === RETURN) return r;
            }
          };
        }
        case "do": {
          this.p++;
          const body = this.loop("do");
          const show = this.look(this.line);
          if (!this.eat("while")) this.fail("do { } needs while ( ) after it", this.before);
          const cond = this.condition("while");
          this.need(";");
          return () => {
            for (;;) {
              m.tick();
              const r = body();
              if (r === BREAK) return NEXT;
              if (r === RETURN) return r;
              m.line = line;
              show?.();
              if (!cond()) return NEXT;
            }
          };
        }
        case "for":
          return this.inScope(() => this.forLoop(line));
        case "switch":
          return this.inScope(() => this.switchOn(line));
        case "break":
          this.p++;
          if (!this.loops && !this.switches) this.fail("break only works inside a loop or a switch", line);
          this.need(";");
          return () => BREAK;
        case "continue":
          this.p++;
          if (!this.loops) this.fail("continue only works inside a loop", line);
          this.need(";");
          return () => CONTINUE;
        case "return":
          return this.back(line);
        case "goto":
          this.fail("goto isn't supported here. Use a loop, break or return");
          break;
        case "case":
        case "default":
          this.fail(`${v} only works directly inside a switch`);
      }
      if (this.is(":", 1)) this.fail("Labels for goto aren't supported here");
    }
    const n = this.expression();
    const run = n.bare ?? n.ev;
    if (n.name && (n.ty.k === "fn" || n.addr) && !n.bare) this.warn(line, n.ty.k === "fn" ? `${n.name} needs ( ) to run` : "This line does nothing");
    this.need(";");
    return () => {
      m.line = line;
      run();
      return NEXT;
    };
  }

  private forLoop(line: number): Run {
    const { m } = this;
    this.p++;
    this.need("(", "for needs ( ; ; )");
    const enter = this.look(line);
    let first: Run = () => NEXT;
    if (this.isType()) first = this.locals();
    else if (!this.eat(";")) {
      const n = this.expression();
      this.need(";", "The three parts of a for are split with ;");
      const run = n.bare ?? n.ev;
      first = () => (run(), NEXT);
    }
    let cond = () => true;
    if (!this.is(";")) {
      const n = this.expression();
      if (n.assign) this.warn(n.line, "= puts a value in here. Use == to compare");
      cond = this.test(n);
    }
    this.need(";", "The three parts of a for are split with ;");
    const step = this.is(")") ? null : this.expression();
    this.need(")");
    const next = step ? (step.bare ?? step.ev) : () => 0;
    const show = this.look(line);
    const body = this.loop("for");
    return () => {
      m.line = line;
      enter?.();
      first();
      for (;;) {
        if (!cond()) return NEXT;
        const r = body();
        if (r === BREAK) return NEXT;
        if (r === RETURN) return r;
        m.line = line;
        m.tick();
        show?.();
        next();
      }
    };
  }

  private switchOn(line: number): Run {
    this.p++;
    const { m } = this;
    this.need("(", "switch needs its value in ( )");
    const n = this.expression();
    this.need(")");
    if (n.ty.k !== "int") this.fail("switch only works on whole numbers and characters", line);
    this.need("{");
    this.switches++;
    const at = new Map<Val, number>();
    let other = -1;
    const list: Run[] = [];
    while (!this.eat("}")) {
      if (this.tok.t === "eof") this.fail("This switch is never closed with a }", line);
      if (this.eat("case")) {
        const v = this.constant();
        this.need(":", "case needs a : after its value");
        if (at.has(v)) this.fail(`There are two cases for ${v}`, this.before);
        at.set(v, list.length);
      } else if (this.is("default")) {
        this.p++;
        this.need(":", "default needs a : after it");
        other = list.length;
      } else list.push(this.isType() ? this.declared() : this.statement());
    }
    this.switches--;
    return () => {
      m.line = line;
      const from = at.get(n.ev()) ?? other;
      if (from < 0) return NEXT;
      for (let i = from; i < list.length; i++) {
        const r = list[i]();
        if (r === BREAK) return NEXT;
        if (r) return r;
      }
      return NEXT;
    };
  }

  private back(line: number): Run {
    this.p++;
    const { m } = this;
    const fn = this.fn!;
    const { ret } = fn.ty;
    if (this.eat(";")) {
      if (ret.k !== "void" && fn.name !== "main") this.fail(`${fn.name}() should return ${T.aType(ret)}`, line);
      return () => RETURN;
    }
    const n = this.expression();
    this.need(";");
    if (ret.k === "void") {
      if (fn.name !== "main" && n.ty.k !== "void") this.fail(`${fn.name}() is void, so it can't return a value`, line);
      return () => (m.line = line, n.ev(), RETURN);
    }
    const { ev } = this.fit(n, ret, `what ${fn.name}() returns`);
    return () => {
      m.line = line;
      const v = ev();
      m.ret = v;
      return RETURN;
    };
  }

  /** Reads the whole program. Returns what starts it. */
  program(): () => Val {
    while (this.tok.t !== "eof") this.outer();
    const main = this.scopes[0].syms.get("main");
    if (main?.k !== "fn" || !main.fn.body) this.fail("There is no main(), which is where a program starts", 1);
    const { fn } = main;
    const { m } = this;
    return () => {
      for (const s of this.start) s();
      m.line = fn.line;
      return m.call(fn, fn.params.map(() => 0)) ?? 0;
    };
  }
}

export function compile(src: string, m: Machine) {
  const c = new Compiler(src, m);
  const run = c.program();
  return { run, warnings: c.warnings, globals: c.globals, uses: c.uses };
}
