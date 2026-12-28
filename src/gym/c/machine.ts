import { CError } from "./lex";
import { isNum, type FnTy, type Ty, type Val } from "./types";

const SIZE = 24 * 1024 * 1024;
const STACK = 4096;
const STACK_END = 8 * 1024 * 1024;
const OUTPUT_LIMIT = 200_000;

/** What each byte of memory is: nothing, set aside but never given a value, holding a value, given back with free(), or text in quotes. */
export const NONE = 0;
export const UNSET = 1;
export const SET = 2;
export const FREED = 3;
export const TEXT = 4;

/** Kept empty between things in memory, so running off the end of one is caught. */
export const GAP = 32;

export interface Fn {
  name: string;
  ty: FnTy;
  addr: number;
  line: number;
  /** Bytes of locals. */
  frame: number;
  params: number[];
  body: (() => number) | null;
  /** Lengths of `int a[n][m]` parameters, worked out on the way in. */
  enter: (() => void)[];
}

/** How a statement ended. */
export const NEXT = 0;
export const BREAK = 1;
export const CONTINUE = 2;
export const RETURN = 3;

/** Something with a name in the program, and where it is while the program is there. */
export interface Named {
  name: string;
  ty: Ty;
  addr: () => number;
  wasArray?: boolean;
}
/** Told of every line and call when a run is being recorded (watch.ts). */
export interface Watcher {
  /** `line` is about to run. */
  step(line: number, vars: Named[]): void;
  enter(fn: Fn): void;
  leave(fn: Fn, gave: Val | undefined): void;
}

/** Thrown by exit(). */
export class Exit {
  readonly code: number;
  constructor(code: number) {
    this.code = code;
  }
}

/** The memory, input and output of one run of a program. */
export class Machine {
  private readonly buf = new ArrayBuffer(SIZE);
  readonly dv = new DataView(this.buf);
  readonly bytes = new Uint8Array(this.buf);
  readonly state = new Uint8Array(SIZE);
  readonly fns: Fn[] = [];
  line = 1;
  fp = STACK;
  sp = STACK;
  ret: Val | undefined;
  private depth = 0;
  private now: Fn | null = null;
  private top = STACK_END;
  private readonly blocks = new Map<number, number>();
  private readonly texts = new Map<string, number>();
  private out: string[] = [];
  private outSize = 0;
  private ticks = 0;
  private readonly until: number;
  private readonly started = Date.now();
  /** Set before compiling, so that a run nobody watches does no extra work. */
  watcher: Watcher | null = null;
  readonly stdin: string;
  at = 0;
  seed = 1;

  constructor(stdin: string, ms: number) {
    this.stdin = stdin;
    this.until = this.started + ms;
  }

  fail(text: string): never {
    throw new CError(this.line, text, "run");
  }

  /** Called on every turn of a loop and every call, to stop a program that never ends. */
  tick() {
    if ((++this.ticks & 0x3fff) === 0 && Date.now() > this.until) this.fail("Still running after several seconds. Check that this loop can end");
  }

  clock = () => (Date.now() - this.started) * 1000;

  write(text: string) {
    this.outSize += text.length;
    if (this.outSize > OUTPUT_LIMIT) this.fail("This prints without stopping. Check that the loop can end");
    this.out.push(text);
  }
  get output() {
    return this.out.join("");
  }
  /** How much has been printed. */
  get printed() {
    return this.outSize;
  }

  // Memory

  /** Why `n` bytes at `a` can't be used; returns only when they can. */
  private refuse(a: number, n: number, writing: boolean): void {
    if (!(a >= STACK)) this.fail(a === 0 || a === undefined ? "This pointer is NULL, so there is nothing to use here" : "This pointer doesn't point at anything");
    for (let i = a; i < a + n; i++) {
      const s = this.state[i];
      if (s === SET || (s === TEXT && !writing) || (s === UNSET && writing)) continue;
      if (s === UNSET) this.fail("This value is used before it is given one");
      if (s === FREED) this.fail("This memory was already given back with free()");
      if (s === TEXT) this.fail("Text in quotes can't be changed. Copy it into a char array first");
      this.fail("This goes outside the array or memory it belongs to");
    }
  }
  canRead(a: number, n: number) {
    if (this.state[a] !== SET || this.state[a + n - 1] !== SET) this.refuse(a, n, false);
  }
  canWrite(a: number, n: number) {
    const s = this.state;
    if (s[a] === SET && s[a + n - 1] === SET) return;
    if (!(a >= STACK) || !(s[a] === UNSET || s[a] === SET) || !(s[a + n - 1] === UNSET || s[a + n - 1] === SET)) this.refuse(a, n, true);
    s.fill(SET, a, a + n);
  }

  /** Sets memory aside for as long as the program runs. */
  reserve(n: number, state = UNSET): number {
    const a = this.top + GAP;
    if (a + n + GAP > SIZE) return 0;
    this.top = (a + n + 15) & ~15;
    this.state.fill(state, a, a + n);
    return a;
  }
  malloc(n: number, state = UNSET): number {
    if (n > SIZE || n < 0) return 0;
    const a = this.reserve(Math.max(n, 1), state);
    if (!a) this.fail("The program has used up all its memory");
    this.blocks.set(a, n);
    return a;
  }
  free(a: number) {
    if (a === 0) return;
    const n = this.blocks.get(a);
    if (n === undefined) this.fail(this.state[a] === FREED ? "This memory was already given back with free()" : "free() only takes what malloc() gave");
    this.blocks.delete(a);
    this.state.fill(FREED, a, a + n);
  }
  blockSize = (a: number) => this.blocks.get(a);
  /** Every block malloc() gave that is still in use, as [address, size]. */
  heap = () => [...this.blocks];

  /** The address of text in quotes; the same text is kept once. */
  text(s: string): number {
    let a = this.texts.get(s);
    if (a === undefined) {
      a = this.reserve(s.length + 1, TEXT);
      for (let i = 0; i < s.length; i++) this.bytes[a + i] = s.charCodeAt(i);
      this.texts.set(s, a);
    }
    return a;
  }

  readText(a: number): string {
    let s = "";
    for (; ; a++) {
      if (this.state[a] !== SET && this.state[a] !== TEXT) {
        if (this.state[a] === NONE && s) this.fail("This text has no '\\0' at its end, so it runs past its array");
        this.refuse(a, 1, false);
      }
      const c = this.bytes[a];
      if (c === 0) return s;
      s += String.fromCharCode(c);
    }
  }
  writeText(a: number, s: string) {
    for (let i = 0; i <= s.length; i++) {
      if (this.state[a + i] === NONE && i > 0) this.fail(`This text needs ${s.length + 1} places, with one for the '\\0', and the array has ${i}`);
      this.canWrite(a + i, 1);
      this.bytes[a + i] = i < s.length ? s.charCodeAt(i) : 0;
    }
  }

  /** Copies bytes with what is known about them, so copying a half-filled struct is fine. */
  copy(to: number, from: number, n: number) {
    if (n === 0) return;
    for (const a of [to, from]) if (!(a >= STACK) || this.state[a] === NONE || this.state[a + n - 1] === NONE || this.state[a] === FREED) this.refuse(a, n, true);
    if (this.state[to] === TEXT) this.refuse(to, n, true);
    this.bytes.copyWithin(to, from, from + n);
    for (let i = 0; i < n; i++) this.state[to + i] = this.state[from + i] === UNSET ? UNSET : SET;
  }

  reader(t: Ty): (a: number) => Val {
    const { dv, state } = this;
    if (t.k === "ptr") return (a) => (this.canRead(a, 8), dv.getFloat64(a, true));
    if (t.k === "flt") return t.size === 8 ? (a) => (this.canRead(a, 8), dv.getFloat64(a, true)) : (a) => (this.canRead(a, 4), dv.getFloat32(a, true));
    if (t.k !== "int") return (a) => a;
    if (t.size === 4) {
      if (t.uns) return (a) => (this.canRead(a, 4), dv.getUint32(a, true));
      return (a) => {
        if (state[a] !== SET || state[a + 3] !== SET) this.canRead(a, 4);
        return dv.getInt32(a, true);
      };
    }
    if (t.size === 1) return t.uns ? (a) => (this.canRead(a, 1), dv.getUint8(a)) : (a) => (this.canRead(a, 1), dv.getInt8(a));
    if (t.size === 2) return t.uns ? (a) => (this.canRead(a, 2), dv.getUint16(a, true)) : (a) => (this.canRead(a, 2), dv.getInt16(a, true));
    return (a) => {
      this.canRead(a, 8);
      const low = dv.getUint32(a, true);
      const high = t.uns ? dv.getUint32(a + 4, true) : dv.getInt32(a + 4, true);
      const v = high * 4294967296 + low;
      return Number.isSafeInteger(v) ? v : t.uns ? dv.getBigUint64(a, true) : dv.getBigInt64(a, true);
    };
  }
  writer(t: Ty): (a: number, v: Val) => void {
    const { dv, state } = this;
    if (t.k === "ptr" || (t.k === "flt" && t.size === 8)) return (a, v) => (this.canWrite(a, 8), dv.setFloat64(a, Number(v), true));
    if (t.k === "flt") return (a, v) => (this.canWrite(a, 4), dv.setFloat32(a, v as number, true));
    if (t.k !== "int") return () => this.fail("This can't be given a value");
    if (t.size === 4)
      return (a, v) => {
        if (state[a] !== SET || state[a + 3] !== SET) this.canWrite(a, 4);
        dv.setInt32(a, v as number, true);
      };
    if (t.size === 1) return (a, v) => (this.canWrite(a, 1), dv.setInt8(a, v as number));
    if (t.size === 2) return (a, v) => (this.canWrite(a, 2), dv.setInt16(a, v as number, true));
    return (a, v) => (this.canWrite(a, 8), dv.setBigInt64(a, BigInt.asIntN(64, BigInt(v)), true));
  }

  // Functions

  /** Functions live at small addresses no variable can have. */
  addFn(fn: Omit<Fn, "addr">): Fn {
    const made = { ...fn, addr: 16 + this.fns.length * 8 };
    this.fns.push(made);
    return made;
  }
  fnAt(a: number): Fn {
    return this.fns[(a - 16) / 8] ?? this.fail("This doesn't point at a function");
  }

  /** Runs a function. `into` is where a returned struct goes. */
  call(fn: Fn, args: Val[], into?: { a: number; n: number }): Val | undefined {
    if (!fn.body) this.fail(`${fn.name} is declared but never written`);
    this.tick();
    const { fp, sp, line } = this;
    if (sp + fn.frame + GAP > STACK_END || this.depth > 60_000) this.tooDeep(fn);
    this.fp = sp;
    this.sp = sp + fn.frame;
    this.depth++;
    this.state.fill(NONE, sp, this.sp);
    for (let i = 0; i < fn.params.length; i++) {
      const t = fn.ty.params[i];
      const a = sp + fn.params[i];
      if (t.k === "struct") {
        this.state.fill(UNSET, a, a + t.size);
        this.copy(a, args[i] as number, t.size);
      } else {
        this.state.fill(UNSET, a, a + (isNum(t) ? t.size : 8));
        this.writer(t)(a, args[i]);
      }
    }
    for (const f of fn.enter) f();
    this.ret = undefined;
    this.now = fn;
    this.watcher?.enter(fn);
    fn.body!();
    this.watcher?.leave(fn, this.ret);
    if (into && this.ret !== undefined) this.copy(into.a, this.ret as number, into.n);
    this.state.fill(NONE, sp, this.sp);
    this.depth--;
    this.fp = fp;
    this.sp = sp;
    this.line = line;
    return this.ret;
  }
  /** Too many calls inside calls, found here or by the browser running out of room. */
  tooDeep(fn = this.now): never {
    return this.fail(`${fn?.name ?? "A function"}() was called ${this.depth} calls deep without coming back, which is as deep as it can go here. Check the condition that should stop it`);
  }
}
