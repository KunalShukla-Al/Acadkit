/**
 * The small machines of Computer Architecture's "write a program to evaluate X = …" questions: a stack machine
 * (0-address), an accumulator (1-address), general registers (2 and 3-address) and load/store. The result can go in
 * the first place, as most answers write it, or in the last, as Hamacher's book does, if a program keeps to one way.
 */

export type MachineKind = "0" | "1" | "2" | "3" | "load-store";

export interface Step {
  line: number;
  text: string;
  /** What changed, such as `R1 = 12`, or the stack after it. */
  after: string;
}
export interface AsmResult {
  steps: Step[];
  memory: Record<string, number>;
  error?: { line: number; text: string };
}

const OPS: Record<string, "+" | "-" | "*" | "/"> = { ADD: "+", SUB: "-", MUL: "*", MPY: "*", MULT: "*", MULTIPLY: "*", DIV: "/", DIVIDE: "/", SUBTRACT: "-" };
const MOVES = new Set(["PUSH", "POP", "LOAD", "STORE", "MOV"]);
const SAME: Record<string, string> = { MOVE: "MOV", STOR: "STORE", LD: "LOAD", ST: "STORE" };
const isReg = (s: string) => /^R\d+$/.test(s);
const show = (n: number) => String(Math.round(n * 1e6) / 1e6);

/** What each machine is allowed, for the message when an instruction isn't. */
const ALLOWED: Record<MachineKind, string> = {
  "0": "PUSH A, POP X, and ADD, SUB, MUL, DIV with nothing after them",
  "1": "LOAD A, STORE X, and ADD, SUB, MUL, DIV with one place in memory",
  "2": "MOV, ADD, SUB, MUL, DIV with two places, such as ADD R1, B",
  "3": "ADD, SUB, MUL, DIV with three places, such as ADD R1, A, B",
  "load-store": "LOAD R1, A and STORE X, R1, and ADD, SUB, MUL, DIV on three registers",
};
const COUNT: Record<MachineKind, number> = { "0": 0, "1": 1, "2": 2, "3": 3, "load-store": 3 };

export function runAsm(kind: MachineKind, src: string, vars: Record<string, number>): AsmResult {
  const first = runOnce(kind, src, vars, false);
  if (!first.error || kind === "0" || kind === "1") return first;
  const last = runOnce(kind, src, vars, true);
  return !last.error || last.steps.length > first.steps.length ? last : first;
}

function runOnce(kind: MachineKind, src: string, vars: Record<string, number>, toLast: boolean): AsmResult {
  const memory: Record<string, number> = { ...vars };
  const regs: Record<string, number> = {};
  const stack: number[] = [];
  let acc: number | null = null;
  const steps: Step[] = [];
  let line = 0;

  class Stop extends Error {}
  const fail = (text: string): never => {
    throw new Stop(text);
  };
  const read = (s: string): number => {
    if (/^#?-?\d+(\.\d+)?$/.test(s)) return Number(s.replace("#", ""));
    const v = isReg(s) ? regs[s] : memory[s];
    return v ?? fail(`${s} has no value yet`);
  };
  const write = (s: string, v: number) => {
    if (/^#?-?\d/.test(s)) fail("A number can't be the place a result goes");
    if (isReg(s)) regs[s] = v;
    else if (s in vars) fail(`${s} is one of the values you are given, so keep it as it is and use another place`);
    else memory[s] = v;
  };
  const calc = (op: string, a: number, b: number) => {
    const o = OPS[op];
    if (o === "/" && b === 0) fail("This divides by zero");
    return o === "+" ? a + b : o === "-" ? a - b : o === "*" ? a * b : a / b;
  };
  const need = (args: string[], n: number, op: string) => {
    if (args.length !== n) fail(`${op} takes ${n === 0 ? "nothing after it" : `${n} ${n === 1 ? "place" : "places"}`} on this machine. It allows ${ALLOWED[kind]}`);
  };

  try {
    for (const raw of src.split("\n")) {
      line++;
      const text = raw.replace(/(?:;|\/\/|--).*$/, "").trim();
      if (!text) continue;
      const [word, ...more] = text.split(/[\s,]+/).filter(Boolean);
      const op = SAME[word.toUpperCase()] ?? word.toUpperCase();
      const args = more.map((a) => a.toUpperCase());
      if (!(op in OPS) && !MOVES.has(op)) fail(`There is no instruction ${word}. This machine allows ${ALLOWED[kind]}`);
      let after: string;
      if (kind === "0") {
        if (op === "PUSH") {
          need(args, 1, op);
          stack.push(read(args[0]));
        } else if (op === "POP") {
          need(args, 1, op);
          if (!stack.length) fail("The stack is empty, so there is nothing to POP");
          write(args[0], stack.pop()!);
        } else if (op in OPS) {
          need(args, 0, op);
          if (stack.length < 2) fail(`${op} takes the top two values, and the stack has ${stack.length}`);
          const b = stack.pop()!;
          const a = stack.pop()!;
          stack.push(calc(op, a, b));
        } else fail(`A stack machine has no ${op}. It allows ${ALLOWED[kind]}`);
        after = op === "POP" ? `${args[0]} = ${show(memory[args[0]])}` : `stack: ${stack.map(show).join(", ") || "empty"}`;
      } else if (kind === "1") {
        if (args.some(isReg)) fail("This machine has only the accumulator, so keep partial results in memory, such as T");
        need(args, 1, op);
        if (op === "LOAD") acc = read(args[0]);
        else if (op === "STORE") write(args[0], acc ?? fail("The accumulator is empty. LOAD something first"));
        else if (op in OPS) acc = calc(op, acc ?? fail("The accumulator is empty. LOAD something first"), read(args[0]));
        else fail(`An accumulator machine has no ${op}. It allows ${ALLOWED[kind]}`);
        after = op === "STORE" ? `${args[0]} = ${show(memory[args[0]])}` : `AC = ${show(acc!)}`;
      } else {
        const moving = kind === "load-store" ? op === "LOAD" || op === "STORE" : op === "MOV";
        if (!moving && !(op in OPS)) fail(`This machine has no ${op}. It allows ${ALLOWED[kind]}`);
        need(args, moving ? 2 : COUNT[kind], op);
        let to = toLast ? args[args.length - 1] : args[0];
        if (kind === "load-store" && moving) {
          // One place is a register and the other is memory, so the order is never in doubt.
          const reg = args.filter(isReg);
          if (reg.length !== 1) fail(op === "LOAD" ? "LOAD goes from memory to a register, such as LOAD R1, A" : "STORE goes from a register to memory, such as STORE X, R1");
          const other = args.find((a) => !isReg(a))!;
          to = op === "LOAD" ? reg[0] : other;
          write(to, read(op === "LOAD" ? other : reg[0]));
        } else if (moving) write(to, read(toLast ? args[0] : args[1]));
        else {
          if (kind === "load-store" && args.some((a) => !isReg(a))) fail("Only LOAD and STORE touch memory here, so this needs three registers");
          const from = toLast ? args.slice(0, -1) : args.slice(1);
          const [x, y] = kind === "2" ? [to, from[0]] : from;
          write(to, calc(op, read(x), read(y)));
        }
        after = `${to} = ${show(isReg(to) ? regs[to] : memory[to])}`;
      }
      steps.push({ line, text, after });
      if (steps.length > 500) fail("This program is too long");
    }
  } catch (e) {
    if (e instanceof Stop) return { steps, memory, error: { line, text: e.message } };
    throw e;
  }
  return { steps, memory };
}
