import { CError } from "./lex";

/** A C value. A 64-bit whole number is a number while that is exact and a bigint past it. */
export type Val = number | bigint;

export interface Field {
  name: string;
  ty: Ty;
  off: number;
}
export interface IntTy {
  k: "int";
  size: 1 | 2 | 4 | 8;
  uns: boolean;
  name: string;
  con?: boolean;
}
export interface FltTy {
  k: "flt";
  size: 4 | 8;
  name: string;
  con?: boolean;
}
export interface PtrTy {
  k: "ptr";
  to: Ty;
  con?: boolean;
}
/** `len` is null for `int a[]`; `run` gives the length of an array sized while the program runs. */
export interface ArrTy {
  k: "arr";
  of: Ty;
  len: number | null;
  run?: () => number;
  /** Works that length out, when the array is declared. */
  set?: () => void;
  con?: boolean;
}
export interface StructTy {
  k: "struct";
  tag: string;
  union: boolean;
  fields: Field[] | null;
  size: number;
  align: number;
  con?: boolean;
}
export interface FnTy {
  k: "fn";
  ret: Ty;
  params: Ty[];
  names: (string | null)[];
  va: boolean;
  /** Declared with empty brackets, so any arguments are allowed. */
  open: boolean;
  con?: boolean;
}
export type Ty = { k: "void"; con?: boolean } | IntTy | FltTy | PtrTy | ArrTy | StructTy | FnTy;

const int = (size: IntTy["size"], uns: boolean, name: string): IntTy => ({ k: "int", size, uns, name });
export const VOID: Ty = { k: "void" };
export const BOOL = int(1, true, "bool");
export const CHAR = int(1, false, "char");
export const UCHAR = int(1, true, "unsigned char");
export const SHORT = int(2, false, "short");
export const USHORT = int(2, true, "unsigned short");
export const INT = int(4, false, "int");
export const UINT = int(4, true, "unsigned int");
export const LONG = int(8, false, "long");
export const ULONG = int(8, true, "unsigned long");
export const LLONG = int(8, false, "long long");
export const ULLONG = int(8, true, "unsigned long long");
export const FLOAT: FltTy = { k: "flt", size: 4, name: "float" };
export const DOUBLE: FltTy = { k: "flt", size: 8, name: "double" };
export const ptr = (to: Ty): PtrTy => ({ k: "ptr", to });

export const isNum = (t: Ty): t is IntTy | FltTy => t.k === "int" || t.k === "flt";
export const isScalar = (t: Ty) => isNum(t) || t.k === "ptr";
export const wide = (t: Ty) => t.k === "int" && t.size === 8;

/** The type as a C programmer writes it. */
export function tyName(t: Ty): string {
  switch (t.k) {
    case "void":
      return "void";
    case "int":
    case "flt":
      return t.name;
    case "ptr":
      return t.to.k === "fn" ? "pointer to a function" : `${tyName(t.to)} *`.replace("* *", "**");
    case "arr":
      return `${tyName(t.of)} array`;
    case "struct":
      return `${t.union ? "union" : "struct"} ${t.tag}`.trim();
    case "fn":
      return "function";
  }
}

/** The type with its article, for a sentence. */
export const aType = (t: Ty) => (/^[aeiou]/.test(tyName(t)) && !/^uni/.test(tyName(t)) ? `an ${tyName(t)}` : `a ${tyName(t)}`);

export const isVla = (t: Ty): boolean => t.k === "arr" && (t.run != null || isVla(t.of));

export function sizeOf(t: Ty, line: number): number {
  switch (t.k) {
    case "int":
    case "flt":
      return t.size;
    case "ptr":
      return 8;
    case "arr":
      if (t.len == null) throw new CError(line, "This array needs a size");
      return t.len * sizeOf(t.of, line);
    case "struct":
      if (!t.fields) throw new CError(line, `${tyName(t)} isn't defined`);
      return t.size;
    case "void":
      return 1;
    case "fn":
      return 1;
  }
}

/** The size in bytes, worked out while the program runs when the array's length is. */
export function sizeEv(t: Ty, line: number): () => number {
  if (t.k !== "arr" || !isVla(t)) {
    const n = sizeOf(t, line);
    return () => n;
  }
  const each = sizeEv(t.of, line);
  const { run, len } = t;
  return run ? () => run() * each() : () => (len ?? 0) * each();
}

export const alignOf = (t: Ty): number => (t.k === "arr" ? alignOf(t.of) : t.k === "struct" ? t.align : t.k === "ptr" ? 8 : isNum(t) ? t.size : 1);

/** Whether two types are the same, leaving out const. */
export function same(a: Ty, b: Ty): boolean {
  if (a.k === "int" && b.k === "int") return a.size === b.size && a.uns === b.uns;
  if (a.k === "flt" && b.k === "flt") return a.size === b.size;
  if (a.k === "ptr" && b.k === "ptr") return same(a.to, b.to);
  if (a.k === "arr" && b.k === "arr") return same(a.of, b.of) && (a.len == null || b.len == null || a.len === b.len);
  if (a.k === "struct" && b.k === "struct") return a.fields === b.fields && a.tag === b.tag;
  if (a.k === "fn" && b.k === "fn") return same(a.ret, b.ret) && (a.open || b.open || (a.params.length === b.params.length && a.params.every((p, i) => same(p, b.params[i]))));
  return a.k === b.k;
}

const LOW = BigInt(Number.MIN_SAFE_INTEGER);
const HIGH = BigInt(Number.MAX_SAFE_INTEGER);
/** A 64-bit result in its one form: a number when exact. */
export const norm = (v: bigint): Val => (v >= LOW && v <= HIGH ? Number(v) : v);
const wrap64 = (v: bigint, uns: boolean): Val => norm(uns ? BigInt.asUintN(64, v) : BigInt.asIntN(64, v));

/** Changes a value from one number type to another, as C does on assignment. Null when nothing changes. */
export function converter(from: Ty, to: Ty): ((v: Val) => Val) | null {
  if (to.k === "ptr" || from.k === "ptr") return wide(to) || to.k === "ptr" ? null : converter(ULONG, to);
  if (!isNum(from) || !isNum(to)) return null;
  if (to.k === "flt") {
    if (from.k === "flt" && from.size <= to.size) return null;
    if (to.size === 4) return (v) => Math.fround(Number(v));
    return wide(from) ? (v) => Number(v) : null;
  }
  if (to === BOOL || to.name === "bool") return (v) => (v ? 1 : 0);
  if (from.k === "flt") {
    if (to.size === 8) return (v) => (Number.isFinite(v as number) ? wrap64(BigInt(Math.trunc(v as number)), to.uns) : 0);
    const cut = converter(LONG, to)!;
    return (v) => cut(Math.trunc(v as number));
  }
  if (to.size === 8) return (from.size === 8 ? from.uns !== to.uns : to.uns && !from.uns) ? (v) => (typeof v === "number" && v >= 0 ? v : wrap64(BigInt(v), to.uns)) : null;
  if (from.size < to.size && (!to.uns || from.uns)) return null;
  if (from.size === to.size && from.uns === to.uns) return null;
  const num = from.size === 8 ? (v: Val) => (typeof v === "number" ? v : Number(BigInt.asIntN(32, v))) : (v: Val) => v as number;
  if (to.size === 4) return to.uns ? (v) => num(v) >>> 0 : (v) => num(v) | 0;
  const cut = 32 - to.size * 8;
  return to.uns ? (v) => (num(v) << cut) >>> cut : (v) => (num(v) << cut) >> cut;
}

export const promote = (t: IntTy | FltTy): IntTy | FltTy => (t.k === "int" && t.size < 4 ? INT : t);

/** The type two numbers meet in before + or <. */
export function common(a: IntTy | FltTy, b: IntTy | FltTy): IntTy | FltTy {
  if (a.k === "flt" || b.k === "flt") return (a.k === "flt" && a.size === 8) || (b.k === "flt" && b.size === 8) ? DOUBLE : a.k === "flt" && b.k === "flt" ? FLOAT : a.k === "flt" ? a : b;
  const x = promote(a) as IntTy;
  const y = promote(b) as IntTy;
  if (x.size !== y.size) return x.size > y.size ? x : y;
  return x.uns ? x : y;
}

export type Op = "+" | "-" | "*" | "/" | "%" | "&" | "|" | "^" | "<<" | ">>";

/** The arithmetic of one operator in one type. `zero` runs on a division by zero. */
export function arith(op: Op, t: IntTy | FltTy, zero: () => never): (a: Val, b: Val) => Val {
  if (t.k === "flt") {
    const f = t.size === 4 ? Math.fround : (x: number) => x;
    if (op === "+") return (a, b) => f((a as number) + (b as number));
    if (op === "-") return (a, b) => f((a as number) - (b as number));
    if (op === "*") return (a, b) => f((a as number) * (b as number));
    return (a, b) => f((a as number) / (b as number));
  }
  if (t.size === 8) {
    const { uns } = t;
    const big: Record<Op, (a: bigint, b: bigint) => bigint> = {
      "+": (a, b) => a + b,
      "-": (a, b) => a - b,
      "*": (a, b) => a * b,
      "/": (a, b) => a / b,
      "%": (a, b) => a % b,
      "&": (a, b) => a & b,
      "|": (a, b) => a | b,
      "^": (a, b) => a ^ b,
      "<<": (a, b) => a << (b & 63n),
      ">>": (a, b) => a >> (b & 63n),
    };
    const slow = (a: Val, b: Val) => wrap64(big[op](BigInt(a), BigInt(b)), uns);
    const fits = (r: number) => Number.isSafeInteger(r) && (r >= 0 || !uns);
    const quick = (f: (a: number, b: number) => number) => (a: Val, b: Val) => {
      if (typeof a === "number" && typeof b === "number") {
        const r = f(a, b);
        if (fits(r)) return r + 0;
      }
      return slow(a, b);
    };
    if (op === "+") return quick((a, b) => a + b);
    if (op === "-") return quick((a, b) => a - b);
    if (op === "*") return quick((a, b) => a * b);
    if (op === "/") {
      const f = quick((a, b) => Math.trunc(a / b));
      return (a, b) => (b ? (Math.abs(Number(a)) < 2 ** 52 ? f(a, b) : slow(a, b)) : zero());
    }
    if (op === "%") {
      const f = quick((a, b) => a % b);
      return (a, b) => (b ? f(a, b) : zero());
    }
    return slow;
  }
  const n = (f: (a: number, b: number) => number) => f as (a: Val, b: Val) => Val;
  if (t.uns) {
    if (op === "+") return n((a, b) => (a + b) >>> 0);
    if (op === "-") return n((a, b) => (a - b) >>> 0);
    if (op === "*") return n((a, b) => Math.imul(a, b) >>> 0);
    if (op === "/") return n((a, b) => (b ? (a / b) >>> 0 : zero()));
    if (op === "%") return n((a, b) => (b ? (a % b) >>> 0 : zero()));
    if (op === "&") return n((a, b) => (a & b) >>> 0);
    if (op === "|") return n((a, b) => (a | b) >>> 0);
    if (op === "^") return n((a, b) => (a ^ b) >>> 0);
    if (op === "<<") return n((a, b) => (a << b) >>> 0);
    return n((a, b) => a >>> b);
  }
  if (op === "+") return n((a, b) => (a + b) | 0);
  if (op === "-") return n((a, b) => (a - b) | 0);
  if (op === "*") return n((a, b) => Math.imul(a, b));
  if (op === "/") return n((a, b) => (b ? (a / b) | 0 : zero()));
  if (op === "%") return n((a, b) => (b ? (a % b) | 0 : zero()));
  if (op === "&") return n((a, b) => a & b);
  if (op === "|") return n((a, b) => a | b);
  if (op === "^") return n((a, b) => a ^ b);
  if (op === "<<") return n((a, b) => a << b);
  return n((a, b) => a >> b);
}
