import { compile, type Warning } from "./compile";
import { CError } from "./lex";
import { Exit, Machine } from "./machine";

export interface CResult {
  output: string;
  /** What went wrong, and the line it happened on. */
  error?: { line: number; text: string; kind: "compile" | "run" };
  warnings: Warning[];
}

/** Compiles and runs a C program with `stdin` as what is typed in, stopping it after `ms`. */
export function runC(src: string, stdin = "", ms = 5000): CResult {
  const m = new Machine(stdin, ms);
  let warnings: Warning[] = [];
  try {
    const program = compile(src, m);
    warnings = program.warnings;
    try {
      program.run();
    } catch (e) {
      if (e instanceof RangeError) m.tooDeep();
      throw e;
    }
    return { output: m.output, warnings };
  } catch (e) {
    if (e instanceof Exit) return { output: m.output, warnings };
    if (e instanceof CError) return { output: m.output, warnings, error: { line: e.line, text: e.message, kind: e.kind } };
    throw e;
  }
}
