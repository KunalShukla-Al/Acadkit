import type { PyodideInterface } from "pyodide";
import { programRunner } from "../program";
import { MOST_STEPS, type Step, type Trace, type View } from "../trace/watch";
import type { Runner, RunResult } from "../types";

/**
 * Runs in Python once. _gym gives back what a program printed, and what went wrong on which of its own lines; with a
 * _Watch it also records every line.
 */
const SETUP = `
import sys, io, time, builtins, ast, json, types
from collections import deque

class _Late(BaseException):
    pass

class _Out(io.StringIO):
    def write(self, s):
        if self.tell() > 200000:
            raise _Late("This prints without stopping. Check that the loop can end")
        return super().write(s)

class _Enough(BaseException):
    pass

_PLAIN = (int, float, str, bool, type(None))
_HIDE = (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, types.MethodType, type)

def _short(v, most=40):
    if type(v) is float:
        v = float(f"{v:.6g}")
    try:
        s = repr(v)
    except Exception:
        s = f"a {type(v).__name__}"
    if s.startswith("<") and " object at 0x" in s:
        s = f"a {type(v).__name__}"
    return s if len(s) <= most else s[:most - 1] + "…"

def _view(v):
    if isinstance(v, _PLAIN):
        return {"k": "one", "v": _short(v, 200)}
    if isinstance(v, (list, tuple, deque, set, frozenset)):
        a = list(v)
        if isinstance(v, (set, frozenset)):
            try:
                a.sort()
            except TypeError:
                pass
        if not a:
            return {"k": "one", "v": "empty"}
        if len(a) <= 24 and all(isinstance(r, list) and len(r) == len(a[0]) <= 24 and all(isinstance(x, _PLAIN) for x in r) for r in a) and a[0]:
            return {"k": "grid", "rows": [[_short(x) for x in r] for r in a]}
        return {"k": "row", "cells": [_short(x) for x in a[:40]], **({"more": True} if len(a) > 40 else {})}
    if isinstance(v, dict):
        pairs = list(v.items())
        return {"k": "pairs", "pairs": [[_short(k, 24), _short(x)] for k, x in pairs[:30]], **({"more": True} if len(pairs) > 30 else {})} if pairs else {"k": "one", "v": "empty"}
    inside = getattr(v, "__dict__", None)
    if inside:
        return {"k": "pairs", "pairs": [[k, _short(x)] for k, x in list(inside.items())[:30]]}
    return {"k": "one", "v": _short(v, 200)}

def _uses(tree):
    found = {}
    def base(n):
        if isinstance(n, ast.Name):
            return n.id
        if isinstance(n, ast.Subscript):
            b = base(n.value)
            return b and b + "[ ]"
    def names(n):
        if isinstance(n, ast.Name):
            yield n.id
        elif not isinstance(n, (ast.Subscript, ast.Call)):
            for c in ast.iter_child_nodes(n):
                yield from names(c)
    def walk(n, fn):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)):
            fn = n.name
        if isinstance(n, ast.Subscript) and base(n.value):
            into = found.setdefault(fn, {}).setdefault(base(n.value), [])
            into.extend(x for x in dict.fromkeys(names(n.slice)) if x not in into)
        for c in ast.iter_child_nodes(n):
            walk(c, fn)
    walk(tree, "")
    return found

class _Watch:
    def __init__(self, most):
        self.most, self.steps, self.views, self.at, self.said, self.args, self.more = most, [], [], {}, [], {}, False
    def one(self, v):
        key = json.dumps(_view(v))
        if key not in self.at:
            self.at[key] = len(self.views)
            self.views.append(key)
        return self.at[key]
    def called(self, f):
        code = f.f_code
        args = code.co_varnames[:code.co_argcount]
        self.args[id(f)] = f"{code.co_name}({', '.join(_short(f.f_locals[a], 14) if isinstance(f.f_locals.get(a), _PLAIN) else a for a in args)})"
    def step(self, f, out, line=None):
        if len(self.steps) >= self.most:
            self.more = True
            raise _Enough()
        calls = []
        while f is not None:
            if f.f_code.co_filename == "<you>" and (f.f_code.co_name == "<module>" or f.f_code.co_name[0] != "<"):
                calls.append(f)
            f = f.f_back
        shown = calls if len(calls) <= 12 else calls[:11] + calls[-1:]
        frames = []
        for c in shown:
            top = c.f_code.co_name == "<module>"
            frames.append(["" if top else self.args.get(id(c), c.f_code.co_name), [[k, self.one(v)] for k, v in list(c.f_locals.items()) if not k.startswith(("__", ".")) and not isinstance(v, _HIDE)]])
        s = {"line": calls[0].f_lineno if line is None else line, "frames": frames, "out": out}
        if len(shown) < len(calls):
            s["hidden"] = len(calls) - len(shown)
        if self.said:
            s["said"], self.said = self.said, []
        self.steps.append(s)
    def gave(self, f, v):
        name = self.args.pop(id(f), None)
        if name:
            self.said.append(f"{name} is done" if v is None else f"{name} gave {_short(v)}")

def _gym(src, stdin, seconds, watch=None):
    out, old = _Out(), (sys.stdin, sys.stdout, sys.stderr)
    until, ticks, at, last = time.monotonic() + seconds, 0, [None], [None]
    def trace(frame, event, arg):
        nonlocal ticks
        if frame.f_code.co_filename != "<you>":
            return None
        ticks += 1
        if ticks % 2000 == 0 and time.monotonic() > until:
            at[0] = frame.f_lineno
            raise _Late("Still running after several seconds. Check that this loop can end")
        if watch and (frame.f_code.co_name == "<module>" or frame.f_code.co_name[0] != "<"):
            if event == "line":
                watch.step(frame, out.tell())
            elif event == "call" and frame.f_code.co_name != "<module>":
                watch.called(frame)
            elif event == "return":
                if frame.f_code.co_name == "<module>":
                    last[0] = frame
                watch.gave(frame, arg)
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
    except (SystemExit, _Enough):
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
    if watch and text is None and not watch.more and last[0]:
        watch.step(last[0], out.tell(), 0)
    return out.getvalue(), line, text

def _watch(src, stdin, seconds, most):
    w = _Watch(most)
    output, line, text = _gym(src, stdin, seconds, w)
    try:
        uses = _uses(ast.parse(src))
    except SyntaxError:
        uses = {}
    return json.dumps({"steps": w.steps, "views": [json.loads(v) for v in w.views], "output": output, "line": line, "text": text, "more": w.more, "uses": uses})
`;

interface Recorded {
  steps: (Omit<Step, "frames"> & { frames: [string, [string, number][]][] })[];
  views: View[];
  output: string;
  line: number | null;
  text: string | null;
  more: boolean;
  uses: Trace["uses"];
}

/** Python, once Pyodide has loaded. */
export function pythonRunner(py: PyodideInterface, seconds = 6): Runner {
  py.runPython(SETUP);
  const gym = py.globals.get("_gym") as (src: string, stdin: string, seconds: number) => { toJs(): [string, number | undefined, string | undefined]; destroy(): void };
  const watch = py.globals.get("_watch") as (src: string, stdin: string, seconds: number, most: number) => string;
  const run = (code: string, stdin: string): RunResult => {
    const made = gym(code, stdin, seconds);
    const [output, line, text] = made.toJs();
    made.destroy();
    return { output, tables: [], error: text ? { text, line: line ?? undefined } : undefined, notes: [] };
  };
  return programRunner(run, (code, stdin) => {
    const { steps, views, output, line, text, more, uses } = JSON.parse(watch(code, stdin, seconds, MOST_STEPS)) as Recorded;
    return {
      steps: steps.map((s) => ({ ...s, frames: s.frames.map(([fn, vars]) => ({ fn, vars: vars.map(([name, v]) => ({ name, view: views[v] })) })) })),
      output,
      error: text ? { text, line: line ?? undefined } : undefined,
      more,
      uses,
    };
  });
}
