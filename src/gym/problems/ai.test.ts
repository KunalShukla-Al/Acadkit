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
