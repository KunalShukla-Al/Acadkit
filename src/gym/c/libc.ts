import { Exit, SET, type Machine } from "./machine";
import { CHAR, DOUBLE, INT, LLONG, LONG, UINT, ULLONG, ULONG, VOID, isNum, norm, ptr, aType, type FnTy, type Ty, type Val } from "./types";

/** A standard function: its header, its type, and what it does. `types` are the arguments' own types. */
export interface Lib {
  header: string;
  ty: FnTy;
  run: (m: Machine, args: Val[], types: Ty[]) => Val | undefined;
}

const STR = ptr(CHAR);
const ANY = ptr(VOID);
const fn = (ret: Ty, params: Ty[], va = false): FnTy => ({ k: "fn", ret, params, names: params.map(() => null), va, open: false });

export const FILES = { stdin: 1, stdout: 2, stderr: 3 } as const;

/** Constants and the header each comes from. */
export const CONSTANTS: Record<string, { header: string; ty: Ty; v: Val }> = {
  NULL: { header: "", ty: ANY, v: 0 },
  EOF: { header: "stdio.h", ty: INT, v: -1 },
  RAND_MAX: { header: "stdlib.h", ty: INT, v: 2147483647 },
  EXIT_SUCCESS: { header: "stdlib.h", ty: INT, v: 0 },
  EXIT_FAILURE: { header: "stdlib.h", ty: INT, v: 1 },
  true: { header: "stdbool.h", ty: INT, v: 1 },
  false: { header: "stdbool.h", ty: INT, v: 0 },
  INT_MAX: { header: "limits.h", ty: INT, v: 2147483647 },
  INT_MIN: { header: "limits.h", ty: INT, v: -2147483648 },
  UINT_MAX: { header: "limits.h", ty: UINT, v: 4294967295 },
  CHAR_MAX: { header: "limits.h", ty: INT, v: 127 },
  CHAR_MIN: { header: "limits.h", ty: INT, v: -128 },
  CHAR_BIT: { header: "limits.h", ty: INT, v: 8 },
  SHRT_MAX: { header: "limits.h", ty: INT, v: 32767 },
  SHRT_MIN: { header: "limits.h", ty: INT, v: -32768 },
  LONG_MAX: { header: "limits.h", ty: LONG, v: 9223372036854775807n },
  LONG_MIN: { header: "limits.h", ty: LONG, v: -9223372036854775808n },
  LLONG_MAX: { header: "limits.h", ty: LLONG, v: 9223372036854775807n },
  LLONG_MIN: { header: "limits.h", ty: LLONG, v: -9223372036854775808n },
  ULLONG_MAX: { header: "limits.h", ty: ULLONG, v: 18446744073709551615n },
  FLT_MAX: { header: "float.h", ty: DOUBLE, v: 3.4028234663852886e38 },
  DBL_MAX: { header: "float.h", ty: DOUBLE, v: Number.MAX_VALUE },
  DBL_MIN: { header: "float.h", ty: DOUBLE, v: 2.2250738585072014e-308 },
  DBL_EPSILON: { header: "float.h", ty: DOUBLE, v: Number.EPSILON },
  M_PI: { header: "math.h", ty: DOUBLE, v: Math.PI },
  M_E: { header: "math.h", ty: DOUBLE, v: Math.E },
  INFINITY: { header: "math.h", ty: DOUBLE, v: Infinity },
  HUGE_VAL: { header: "math.h", ty: DOUBLE, v: Infinity },
  CLOCKS_PER_SEC: { header: "time.h", ty: LONG, v: 1000000 },
  INT32_MAX: { header: "stdint.h", ty: INT, v: 2147483647 },
  INT32_MIN: { header: "stdint.h", ty: INT, v: -2147483648 },
  INT64_MAX: { header: "stdint.h", ty: LLONG, v: 9223372036854775807n },
  ...Object.fromEntries(Object.entries(FILES).map(([name, v]) => [name, { header: "stdio.h", ty: ANY, v }])),
};

// Printing

const SPEC = /%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+)?)?(hh|h|ll|l|z|t|j|L)?([diuoxXcsfFeEgGp%])/g;

interface Spec {
  kind: "int" | "float" | "char*" | "pointer";
  text: string;
  /** For scanf: how the number is stored. */
  store?: Ty;
}

/** What each % in a format asks for. */
export function specsOf(format: string, scan: boolean): Spec[] {
  const out: Spec[] = [];
  if (scan) {
    for (const m of format.matchAll(/%(\*)?(\d+)?(hh|h|ll|l|z|L)?(\[\^?\]?[^\]]*\]|[diuxXcsfFeEgGp%])/g)) {
      const [text, skip, , long, c] = m;
      if (skip || c === "%") continue;
      if (c === "s" || c === "c" || c[0] === "[") out.push({ kind: "char*", text, store: CHAR });
      else if (/[fFeEgG]/.test(c)) out.push({ kind: "float", text, store: long === "l" ? DOUBLE : { k: "flt", size: 4, name: "float" } });
      else out.push({ kind: "int", text, store: long === "ll" || long === "l" || long === "z" ? (/[uxX]/.test(c) || long === "z" ? ULONG : LONG) : long === "h" ? { k: "int", size: 2, uns: false, name: "short" } : INT });
    }
    return out;
  }
  for (const m of format.matchAll(SPEC)) {
    const [text, , width, prec, , c] = m;
    if (width === "*") out.push({ kind: "int", text });
    if (prec === "*") out.push({ kind: "int", text });
    if (c === "%") continue;
    out.push({ kind: /[diuoxXc]/.test(c) ? "int" : c === "s" ? "char*" : c === "p" ? "pointer" : "float", text });
  }
  return out;
}

/** Why the values given to printf or scanf don't fit its format, or null. */
export function formatFault(name: string, format: string, types: Ty[]): string | null {
  const scan = name.endsWith("scanf");
  const specs = specsOf(format, scan);
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const t = types[i];
    if (!t) return `${name} has ${specs.length} % places and only ${types.length} ${types.length === 1 ? "value" : "values"} after the text`;
    if (scan) {
      if (t.k !== "ptr" && t.k !== "arr") return `scanf needs the address here: put & before the variable for ${s.text}`;
      const to = t.k === "arr" ? t.of : t.to;
      if (s.kind === "char*" ? to.k === "int" && to.size === 1 : isNum(to) && s.store && isNum(s.store) && to.k === s.store.k && to.size === s.store.size) continue;
      if (to.k === "void") continue;
      const right = to.k === "flt" ? (to.size === 8 ? "%lf" : "%f") : to.k === "int" ? (to.size === 1 ? "%c" : to.size === 8 ? "%lld" : "%d") : null;
      return `${s.text} doesn't fit ${aType(to)}${right ? `; use ${right}` : ""}`;
    }
    const got = t.k === "arr" ? ptr(t.of) : t;
    if (s.kind === "int" && got.k === "int") continue;
    if (s.kind === "float" && got.k === "flt") continue;
    if (s.kind === "pointer" && got.k === "ptr") continue;
    if (s.kind === "char*" && got.k === "ptr" && (got.to.k === "void" || (got.to.k === "int" && got.to.size === 1))) continue;
    const right = got.k === "flt" ? "%f" : got.k === "int" ? (got.size === 8 ? "%lld" : "%d") : got.k === "ptr" && got.to.k === "int" && got.to.size === 1 ? "%s" : null;
    return `${s.text} doesn't fit ${aType(got)}${right ? `; use ${right}` : ""}`;
  }
  return types.length > specs.length ? `${name} has ${types.length} values after the text and only ${specs.length} % ${specs.length === 1 ? "place" : "places"}` : null;
}

function floatText(v: number, c: string, prec: number | undefined, flags: string): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? "nan" : "inf";
  const p = prec ?? 6;
  const exp = (x: number, d: number) => x.toExponential(d).replace(/e([-+])(\d)$/, "e$10$2");
  let s: string;
  if (/f/i.test(c)) s = fixed(v, p);
  else if (/e/i.test(c)) s = exp(v, p);
  else {
    const P = p === 0 ? 1 : p;
    const x = v === 0 ? 0 : Number(v.toExponential(P - 1).split("e")[1]);
    s = x < -4 || x >= P ? exp(v, P - 1) : fixed(v, P - 1 - x);
    if (!flags.includes("#") && s.includes(".")) s = s.replace(/\.?0+(?=e|$)/, "");
  }
  return c === c.toUpperCase() ? s.toUpperCase() : s;
}

/** The exact decimal digits of a double, rounded half to even as C prints them. */
function fixed(v: number, places: number): string {
  if (Math.abs(v) < 1e21 && places <= 15) {
    const s = v.toFixed(places);
    // toFixed works from the exact value, and a true tie goes to the even digit in C.
    const scaled = v * 10 ** places;
    if (Math.abs(scaled) < 2 ** 52 && Math.abs(scaled % 1) === 0.5 && scaled / 10 ** places === v) {
      const even = 2 * Math.round(scaled / 2);
      return (even / 10 ** places).toFixed(places);
    }
    return s;
  }
  if (Math.abs(v) >= 1e21) return BigInt(v).toString() + (places ? `.${"0".repeat(places)}` : "");
  return v.toFixed(Math.min(places, 100));
}

export function format(m: Machine, text: string, args: Val[], types: Ty[]): string {
  let i = 0;
  const next = () => {
    if (i >= args.length) m.fail("printf has more % places than values");
    return args[i++];
  };
  return text.replace(SPEC, (_all, flags0: string, w: string | undefined, p: string | undefined, long: string | undefined, c: string) => {
    if (c === "%") return "%";
    let flags = flags0;
    let width = w === "*" ? Number(next()) : Number(w ?? 0);
    if (width < 0) {
      flags += "-";
      width = -width;
    }
    const dot = /\./.test(_all);
    const prec = p === "*" ? Number(next()) : p === undefined ? (dot ? 0 : undefined) : Number(p);
    const t = types[i];
    let v = next();
    let sign = "";
    let body: string;
    if (c === "c") body = String.fromCharCode(Number(v) & 255);
    else if (c === "s") {
      body = Number(v) === 0 ? "(null)" : prec === undefined ? m.readText(Number(v)) : upTo(m, Number(v), prec);
    } else if (c === "p") body = `0x${Number(v).toString(16)}`;
    else if (/[fFeEgG]/.test(c)) {
      const x = Number(v);
      const neg = x < 0 || Object.is(x, -0);
      body = floatText(Math.abs(x), c, prec, flags);
      sign = neg ? "-" : flags.includes("+") ? "+" : flags.includes(" ") ? " " : "";
    } else {
      const size = long === "l" || long === "ll" || long === "z" || long === "j" || long === "t" ? 64 : 32;
      if (t?.k === "flt") v = Math.trunc(Number(v));
      const big = /[di]/.test(c) ? BigInt.asIntN(size, BigInt(v)) : BigInt.asUintN(size, BigInt(v));
      const abs = big < 0n ? -big : big;
      body = abs.toString(c === "o" ? 8 : /x/i.test(c) ? 16 : 10);
      if (prec !== undefined) body = body.padStart(prec, "0");
      if (c === "X") body = body.toUpperCase();
      if (flags.includes("#") && /x/i.test(c) && abs) sign = `0${c}`;
      else if (/[di]/.test(c)) sign = big < 0n ? "-" : flags.includes("+") ? "+" : flags.includes(" ") ? " " : "";
      if (prec !== undefined) flags = flags.replace("0", "");
    }
    if (flags.includes("-")) return (sign + body).padEnd(width);
    if (flags.includes("0") && !/[cs]/.test(c) && /\d$/.test(body)) return sign + body.padStart(width - sign.length, "0");
    return (sign + body).padStart(width);
  });
}

function upTo(m: Machine, a: number, n: number): string {
  let s = "";
  for (let i = 0; i < n; i++) {
    m.canRead(a + i, 1);
    if (!m.bytes[a + i]) break;
    s += String.fromCharCode(m.bytes[a + i]);
  }
  return s;
}

// Reading

function scan(m: Machine, input: { text: string; at: number }, text: string, args: Val[]): number {
  let done = 0;
  let arg = 0;
  const { text: s } = input;
  const skip = () => {
    while (/\s/.test(s[input.at] ?? "x")) input.at++;
  };
  for (const [piece] of text.matchAll(/%\*?\d*(?:hh|h|ll|l|z|L)?(?:\[\^?\]?[^\]]*\]|[a-zA-Z%])|\s+|[^%\s]/g)) {
    if (/^\s/.test(piece)) {
      skip();
      continue;
    }
    const spec = /^%(\*?)(\d*)(hh|h|ll|l|z|L)?([\s\S]+)$/.exec(piece);
    if (!spec || spec[4] === "%") {
      if (spec) skip();
      if (s[input.at] !== piece[0]) return input.at >= s.length && !done ? -1 : done;
      input.at++;
      continue;
    }
    const [, star, width, , c] = spec;
    const most = width ? Number(width) : Infinity;
    if (c !== "c" && c[0] !== "[") skip();
    if (input.at >= s.length) return done || -1;
    const rest = s.slice(input.at, input.at + Math.min(most, 400_000));
    let got: string | undefined;
    if (c === "c") got = s.slice(input.at, input.at + (width ? most : 1));
    else if (c === "s") got = /^\S+/.exec(rest)?.[0];
    else if (c[0] === "[") got = charSet(c, rest);
    else if (/[fFeEgG]/.test(c)) got = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(rest)?.[0];
    else got = (/[xX]/.test(c) ? /^[-+]?(?:0[xX])?[0-9a-fA-F]+/ : /^[-+]?\d+/).exec(rest)?.[0];
    if (got === undefined || got === "") return done;
    input.at += got.length;
    if (star) continue;
    const a = Number(args[arg++]);
    if (c === "c") {
      for (let i = 0; i < got.length; i++) {
        m.canWrite(a + i, 1);
        m.bytes[a + i] = got.charCodeAt(i);
      }
    } else if (c === "s" || c[0] === "[") m.writeText(a, got);
    else {
      const t = specsOf(piece, true)[0].store!;
      if (t.k === "flt") m.writer(t)(a, t.size === 4 ? Math.fround(Number(got)) : Number(got));
      else {
        const v = norm(BigInt(/[xX]/.test(c) && !/0x/i.test(got) ? `0x${got}` : got.replace(/^\+/, "").replace(/^-(\d+)$/, "$1")) * (got[0] === "-" ? -1n : 1n));
        m.writer(t)(a, t.k === "int" && t.size < 8 ? Number(BigInt.asIntN(32, BigInt(v))) : v);
      }
    }
    done++;
  }
  return done;
}

function charSet(set: string, rest: string): string {
  let body = set.slice(1, -1);
  const not = body[0] === "^";
  if (not) body = body.slice(1);
  let n = 0;
  const has = (ch: string) => {
    for (let i = 0; i < body.length; i++) {
      if (body[i + 1] === "-" && i + 2 < body.length) {
        if (ch >= body[i] && ch <= body[i + 2]) return true;
        i += 2;
      } else if (body[i] === ch) return true;
    }
    return false;
  };
  while (n < rest.length && has(rest[n]) !== not) n++;
  return rest.slice(0, n);
}

// The functions

const LIB: Record<string, Lib> = {};
const add = (header: string, name: string, ty: FnTy, run: Lib["run"]) => {
  LIB[name] = { header, ty, run };
};
const num = (v: Val) => Number(v);

add("stdio.h", "printf", fn(INT, [STR], true), (m, [f, ...a], [, ...t]) => {
  const s = format(m, m.readText(num(f)), a, t);
  m.write(s);
  return s.length;
});
add("stdio.h", "fprintf", fn(INT, [ANY, STR], true), (m, [to, f, ...a], [, , ...t]) => {
  const s = format(m, m.readText(num(f)), a, t);
  if (to !== FILES.stderr) m.write(s);
  return s.length;
});
add("stdio.h", "sprintf", fn(INT, [STR, STR], true), (m, [to, f, ...a], [, , ...t]) => {
  const s = format(m, m.readText(num(f)), a, t);
  m.writeText(num(to), s);
  return s.length;
});
add("stdio.h", "snprintf", fn(INT, [STR, ULONG, STR], true), (m, [to, n, f, ...a], [, , , ...t]) => {
  const s = format(m, m.readText(num(f)), a, t);
  if (num(n) > 0) m.writeText(num(to), s.slice(0, num(n) - 1));
  return s.length;
});
add("stdio.h", "scanf", fn(INT, [STR], true), (m, [f, ...a]) => {
  const input = { text: m.stdin, at: m.at };
  const n = scan(m, input, m.readText(num(f)), a);
  m.at = input.at;
  return n;
});
add("stdio.h", "sscanf", fn(INT, [STR, STR], true), (m, [s, f, ...a]) => scan(m, { text: m.readText(num(s)), at: 0 }, m.readText(num(f)), a));
add("stdio.h", "puts", fn(INT, [STR]), (m, [s]) => (m.write(`${m.readText(num(s))}\n`), 0));
add("stdio.h", "putchar", fn(INT, [INT]), (m, [c]) => (m.write(String.fromCharCode(num(c) & 255)), c));
const getchar = (m: Machine) => (m.at < m.stdin.length ? m.stdin.charCodeAt(m.at++) : -1);
add("stdio.h", "getchar", fn(INT, []), getchar);
add("stdio.h", "getc", fn(INT, [ANY]), getchar);
add("stdio.h", "fgetc", fn(INT, [ANY]), getchar);
add("stdio.h", "fgets", fn(STR, [STR, INT, ANY]), (m, [to, n]) => {
  if (m.at >= m.stdin.length) return 0;
  const end = m.stdin.indexOf("\n", m.at);
  const s = m.stdin.slice(m.at, Math.min(end < 0 ? m.stdin.length : end + 1, m.at + num(n) - 1));
  m.at += s.length;
  m.writeText(num(to), s);
  return to;
});
add("stdio.h", "fflush", fn(INT, [ANY]), () => 0);

add("stdlib.h", "malloc", fn(ANY, [ULONG]), (m, [n]) => m.malloc(num(n)));
add("stdlib.h", "calloc", fn(ANY, [ULONG, ULONG]), (m, [n, each]) => m.malloc(num(n) * num(each), SET));
add("stdlib.h", "realloc", fn(ANY, [ANY, ULONG]), (m, [old, n]) => {
  const a = m.malloc(num(n));
  if (num(old)) {
    const had = m.blockSize(num(old));
    if (had === undefined) m.fail("realloc() only takes what malloc() gave");
    m.copy(a, num(old), Math.min(had!, num(n)));
    m.free(num(old));
  }
  return a;
});
add("stdlib.h", "free", fn(VOID, [ANY]), (m, [a]) => void m.free(num(a)));
add("stdlib.h", "exit", fn(VOID, [INT]), (_m, [c]) => {
  throw new Exit(num(c));
});
add("stdlib.h", "abs", fn(INT, [INT]), (_m, [v]) => Math.abs(num(v)) | 0);
add("stdlib.h", "labs", fn(LONG, [LONG]), (_m, [v]) => (v < 0 ? norm(-BigInt(v)) : v));
add("stdlib.h", "llabs", fn(LLONG, [LLONG]), (_m, [v]) => (v < 0 ? norm(-BigInt(v)) : v));
add("stdlib.h", "atoi", fn(INT, [STR]), (m, [s]) => (parseInt(m.readText(num(s)), 10) || 0) | 0);
add("stdlib.h", "atol", fn(LONG, [STR]), (m, [s]) => parseInt(m.readText(num(s)), 10) || 0);
add("stdlib.h", "atof", fn(DOUBLE, [STR]), (m, [s]) => parseFloat(m.readText(num(s))) || 0);
add("stdlib.h", "rand", fn(INT, []), (m) => {
  m.seed = (Math.imul(m.seed, 1103515245) + 12345) >>> 0;
  const high = m.seed >>> 16;
  m.seed = (Math.imul(m.seed, 1103515245) + 12345) >>> 0;
  return ((high << 15) ^ (m.seed >>> 16)) & 0x7fffffff;
});
add("stdlib.h", "srand", fn(VOID, [UINT]), (m, [s]) => void (m.seed = num(s) >>> 0));
add("stdlib.h", "qsort", fn(VOID, [ANY, ULONG, ULONG, ptr(fn(INT, [ANY, ANY]))]), (m, [base, count, each, by]) => {
  const n = num(count);
  const size = num(each);
  const from = num(base);
  if (n < 2) return undefined;
  const cmp = m.fnAt(num(by));
  const tmp = m.reserve(n * size);
  m.copy(tmp, from, n * size);
  const order = Array.from({ length: n }, (_, i) => tmp + i * size).sort((x, y) => num(m.call(cmp, [x, y]) ?? 0));
  order.forEach((a, i) => m.copy(from + i * size, a, size));
  return undefined;
});

add("string.h", "strlen", fn(ULONG, [STR]), (m, [s]) => m.readText(num(s)).length);
add("string.h", "strcpy", fn(STR, [STR, STR]), (m, [to, s]) => (m.writeText(num(to), m.readText(num(s))), to));
add("string.h", "strncpy", fn(STR, [STR, STR, ULONG]), (m, [to, s, n]) => {
  const text = upTo(m, num(s), num(n));
  for (let i = 0; i < num(n); i++) {
    m.canWrite(num(to) + i, 1);
    m.bytes[num(to) + i] = i < text.length ? text.charCodeAt(i) : 0;
  }
  return to;
});
add("string.h", "strcat", fn(STR, [STR, STR]), (m, [to, s]) => (m.writeText(num(to), m.readText(num(to)) + m.readText(num(s))), to));
const compare = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);
add("string.h", "strcmp", fn(INT, [STR, STR]), (m, [a, b]) => compare(m.readText(num(a)), m.readText(num(b))));
add("string.h", "strncmp", fn(INT, [STR, STR, ULONG]), (m, [a, b, n]) => compare(upTo(m, num(a), num(n)), upTo(m, num(b), num(n))));
add("string.h", "strchr", fn(STR, [STR, INT]), (m, [s, c]) => {
  const i = `${m.readText(num(s))}\0`.indexOf(String.fromCharCode(num(c) & 255));
  return i < 0 ? 0 : num(s) + i;
});
add("string.h", "strstr", fn(STR, [STR, STR]), (m, [s, t]) => {
  const i = m.readText(num(s)).indexOf(m.readText(num(t)));
  return i < 0 ? 0 : num(s) + i;
});
add("string.h", "strcspn", fn(ULONG, [STR, STR]), (m, [s, t]) => {
  const stop = m.readText(num(t));
  const text = m.readText(num(s));
  const i = [...text].findIndex((c) => stop.includes(c));
  return i < 0 ? text.length : i;
});
add("string.h", "memset", fn(ANY, [ANY, INT, ULONG]), (m, [a, v, n]) => {
  if (num(n)) {
    m.canWrite(num(a), 1);
    m.canWrite(num(a) + num(n) - 1, 1);
    m.state.fill(SET, num(a), num(a) + num(n));
    m.bytes.fill(num(v) & 255, num(a), num(a) + num(n));
  }
  return a;
});
for (const name of ["memcpy", "memmove"]) add("string.h", name, fn(ANY, [ANY, ANY, ULONG]), (m, [to, from, n]) => (m.copy(num(to), num(from), num(n)), to));

const letter = (name: string, test: RegExp) => add("ctype.h", name, fn(INT, [INT]), (_m, [c]) => (test.test(String.fromCharCode(num(c))) ? 1 : 0));
letter("isalpha", /^[A-Za-z]$/);
letter("isdigit", /^\d$/);
letter("isalnum", /^[A-Za-z\d]$/);
letter("isspace", /^[ \t\n\v\f\r]$/);
letter("isupper", /^[A-Z]$/);
letter("islower", /^[a-z]$/);
letter("ispunct", /^[!-/:-@[-`{-~]$/);
add("ctype.h", "toupper", fn(INT, [INT]), (_m, [c]) => (num(c) >= 97 && num(c) <= 122 ? num(c) - 32 : c));
add("ctype.h", "tolower", fn(INT, [INT]), (_m, [c]) => (num(c) >= 65 && num(c) <= 90 ? num(c) + 32 : c));

const roundAway = (x: number) => Math.sign(x) * Math.floor(Math.abs(x) + 0.5);
for (const [name, f] of Object.entries<(x: number) => number>({ sqrt: Math.sqrt, fabs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: roundAway, trunc: Math.trunc, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, exp: Math.exp, log: Math.log, log2: Math.log2, log10: Math.log10, cbrt: Math.cbrt }))
  add("math.h", name, fn(DOUBLE, [DOUBLE]), (_m, [x]) => f(num(x)));
for (const [name, f] of Object.entries<(x: number, y: number) => number>({ pow: Math.pow, fmod: (x, y) => x % y, fmin: Math.min, fmax: Math.max, atan2: Math.atan2, hypot: Math.hypot }))
  add("math.h", name, fn(DOUBLE, [DOUBLE, DOUBLE]), (_m, [x, y]) => f(num(x), num(y)));

add("time.h", "time", fn(LONG, [ANY]), (m, [a]) => {
  const now = Math.floor(Date.now() / 1000);
  if (num(a)) m.writer(LONG)(num(a), now);
  return now;
});
add("time.h", "clock", fn(LONG, []), (m) => m.clock());
add("assert.h", "assert", fn(VOID, [INT]), (m, [ok]) => (ok ? undefined : m.fail("assert() found this to be false")));

export const library: ReadonlyMap<string, Lib> = new Map(Object.entries(LIB));

/** Functions people reach for that aren't part of C here, and what to use. */
export const MISSING: Record<string, string> = {
  gets: "gets() was removed from C because it can overrun its array. Use fgets(text, size, stdin)",
  getch: "getch() is only in old Turbo C. Remove it",
  clrscr: "clrscr() is only in old Turbo C. Remove it",
  strrev: "strrev() isn't part of standard C. Reverse the text with a loop",
  itoa: "itoa() isn't part of standard C. Use sprintf(text, \"%d\", number)",
  fopen: "Files can't be opened here. Read with scanf instead",
};
