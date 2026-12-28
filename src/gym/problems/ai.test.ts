import { loadPyodide } from "pyodide";
import { beforeAll, describe, expect, it } from "vitest";
import { pythonRunner } from "../python/runner";
import type { Runner } from "../types";
import { AI } from "./ai";
import { problemFaults } from "./check";

let python: Runner;
beforeAll(async () => {
  python = pythonRunner(await loadPyodide(), 1);
}, 30_000);
const run = (code: string, stdin = "") => python.run(AI[0], code, stdin);

describe("AI's programs in Python", () => {
  it.each(AI.map((p) => [p.id, p] as const))("%s", async (_id, problem) => {
    expect(await problemFaults(problem, python)).toEqual([]);
  });
});

describe("running Python", () => {
  it("reads what is typed in and prints prompts", async () => {
    expect(await run("n = int(input('Enter n: '))\nprint(n * 2)", "4\n")).toMatchObject({ output: "Enter n: 8\n", error: undefined });
  });

  it("says what went wrong, and on which line", async () => {
    expect((await run("x = 1\nprint(1 / 0)")).error).toEqual({ line: 2, text: "ZeroDivisionError: division by zero" });
    expect((await run("def f(:\n    pass")).error?.line).toBe(1);
    expect((await run("input()")).error?.text).toContain("nothing left to read");
  });

  it("stops what never ends", async () => {
    expect((await run("i = 0\nwhile True:\n    i += 1")).error?.text).toContain("Still running");
    expect((await run("while True:\n    print('hello')")).error).toEqual({ line: 2, text: "This prints without stopping. Check that the loop can end" });
    expect((await run("def f(n):\n    return f(n)\nf(1)")).error?.text).toContain("never comes back");
  });

  it("starts each run with nothing left from the last", async () => {
    await run("left = 5");
    expect((await run("print(left)")).error?.text).toContain("NameError");
  });
});

describe("recording Python", () => {
  const watch = (code: string, stdin = "") => python.watch!(code, stdin);

  it.each(AI.map((p) => [p.id, p] as const))("%s prints the same as when it isn't recorded", async (_id, p) => {
    if (p.lang !== "python") return;
    const t = watch(p.answer, p.tests[0]);
    const whole = await python.run(p, p.answer, p.tests[0]);
    expect(t.error).toBeUndefined();
    expect(t.steps.length).toBeGreaterThan(3);
    if (t.more) expect(whole.output.startsWith(t.output)).toBe(true);
    else {
      expect(t.output).toBe(whole.output);
      expect(t.steps[t.steps.length - 1]).toMatchObject({ line: 0, out: whole.output.length });
    }
  });

  it("shows lists, tables, dictionaries and what each call gave", () => {
    const t = watch("a = [3, 1]\nt = [[0, 1], [2, 3]]\nd = {'x': 1.5}\ndef f(n, b):\n    b[n] = 7\n    return n + 1\ni = 0\ny = f(i, a)\nprint(a[y])");
    const inside = t.steps.find((s) => s.line === 6)!;
    expect(inside.frames.map((f) => f.fn)).toEqual(["f(0, b)", ""]);
    expect(inside.frames[0].vars).toEqual([
      { name: "n", view: { k: "one", v: "0" } },
      { name: "b", view: { k: "row", cells: ["7", "1"] } },
    ]);
    const last = t.steps[t.steps.length - 1];
    expect(last.line).toBe(0);
    expect(last.frames[0].vars.map((v) => v.name)).toEqual(["a", "t", "d", "i", "y"]);
    expect(last.frames[0].vars[1].view).toEqual({ k: "grid", rows: [["0", "1"], ["2", "3"]] });
    expect(last.frames[0].vars[2].view).toEqual({ k: "pairs", pairs: [["'x'", "1.5"]] });
    expect(t.steps.find((s) => s.line === 9)!.said).toEqual(["f(0, b) gave 1"]);
    expect(t.uses).toEqual({ f: { b: ["n"] }, "": { a: ["y"] } });
    // The picture of a value that hasn't changed is the same object.
    const t1 = t.steps.filter((s) => s.frames[s.frames.length - 1].vars.some((v) => v.name === "t")).map((s) => s.frames[s.frames.length - 1].vars.find((v) => v.name === "t")!.view);
    expect(new Set(t1).size).toBe(1);
  });

  it("keeps what happened before a mistake, and stops recording a run without an end", () => {
    const t = watch("x = 4\nprint(x)\ny = x / 0");
    expect(t.error).toEqual({ line: 3, text: "ZeroDivisionError: division by zero" });
    expect(t.steps.map((s) => s.line)).toEqual([1, 2, 3]);
    expect(watch("i = 0\nwhile True:\n    i += 1")).toMatchObject({ more: true, error: undefined });
    expect(watch("def f(:").steps).toEqual([]);
  });
});
