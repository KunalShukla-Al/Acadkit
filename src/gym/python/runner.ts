import type { PyodideInterface } from "pyodide";
import { programRunner } from "../program";
import type { Runner, RunResult } from "../types";

/** Runs in Python once: gives back what a program printed, and what went wrong on which of its own lines. */
const SETUP = `
import sys, io, time, builtins

class _Late(BaseException):
    pass

class _Out(io.StringIO):
    def write(self, s):
        if self.tell() > 200000:
            raise _Late("This prints without stopping. Check that the loop can end")
        return super().write(s)

def _gym(src, stdin, seconds):
    out, old = _Out(), (sys.stdin, sys.stdout, sys.stderr)
    until, ticks, at = time.monotonic() + seconds, 0, [None]
    def trace(frame, event, arg):
        nonlocal ticks
        if frame.f_code.co_filename != "<you>":
            return None
        ticks += 1
        if ticks % 2000 == 0 and time.monotonic() > until:
            at[0] = frame.f_lineno
            raise _Late("Still running after several seconds. Check that this loop can end")
        return trace
    line = text = None
    def ask(prompt=""):
        sys.stdout.write(str(prompt))
        s = sys.stdin.readline()
        if not s:
            raise EOFError("input() was called, and there is nothing left to read")
        return s.rstrip("\\n")
    def where(e):
        tb, found = e.__traceback__, None
        while tb:
            if tb.tb_frame.f_code.co_filename == "<you>":
                found = tb.tb_lineno
            tb = tb.tb_next
        return found
    names = {"__name__": "__main__", "__builtins__": builtins}
    keep = builtins.input
    try:
        builtins.input = ask
        sys.stdin, sys.stdout, sys.stderr = io.StringIO(stdin), out, io.StringIO()
        sys.setrecursionlimit(900)
        code = compile(src, "<you>", "exec")
        sys.settrace(trace)
        exec(code, names)
    except SystemExit:
        pass
    except SyntaxError as e:
        line, text = e.lineno, f"{type(e).__name__}: {e.msg}"
    except _Late as e:
        text, line = str(e), at[0] or where(e)
    except RecursionError:
        text = "A function keeps calling itself and never comes back. Check the condition that should stop it"
    except BaseException as e:
        line = where(e)
        text = f"{type(e).__name__}: {e}" if str(e) else type(e).__name__
    finally:
        sys.settrace(None)
        builtins.input = keep
        sys.stdin, sys.stdout, sys.stderr = old
    return out.getvalue(), line, text
`;

/** Python, once Pyodide has loaded. */
export function pythonRunner(py: PyodideInterface, seconds = 6): Runner {
  py.runPython(SETUP);
  const gym = py.globals.get("_gym") as (src: string, stdin: string, seconds: number) => { toJs(): [string, number | undefined, string | undefined]; destroy(): void };
  return programRunner((code, stdin): RunResult => {
    const made = gym(code, stdin, seconds);
    const [output, line, text] = made.toJs();
    made.destroy();
    return { output, tables: [], error: text ? { text, line: line ?? undefined } : undefined, notes: [] };
  });
}
