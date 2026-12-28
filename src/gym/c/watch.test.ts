import { describe, expect, it } from "vitest";
import { DAA } from "../problems/daa";
import type { Trace, View } from "../trace/watch";
import { runC } from "./index";
import { watchC } from "./watch";

const main = (body: string, before = "") => `#include <stdio.h>\n#include <stdlib.h>\n${before}\nint main() {\n${body}\n}\n`;
/** A variable in the newest call, at the last step on a line. */
const at = (t: Trace, line: number, name: string): View | undefined => [...t.steps].reverse().find((s) => s.line === line)?.frames.flatMap((f) => f.vars).find((v) => v.name === name)?.view;
const one = (v: string): View => ({ k: "one", v });

describe("recording a C program", () => {
  it.each(DAA.map((p) => [p.id, p] as const))("%s prints the same as when it isn't recorded", (_id, p) => {
    if (p.lang !== "c") return;
    const t = watchC(p.answer, p.tests[0]);
    const run = runC(p.answer, p.tests[0]);
    expect(t.error).toEqual(run.error);
    expect(t.steps.length).toBeGreaterThan(3);
    if (t.more) expect(run.output.startsWith(t.output)).toBe(true);
    else {
      expect(t.output).toBe(run.output);
      expect(t.steps[t.steps.length - 1]).toMatchObject({ line: 0, out: run.output.length });
    }
    expect(JSON.stringify(t)).not.toMatch(/NaN|undefined/);
  });

  it("stops before each line, and once for every turn of a loop", () => {
    const t = watchC(main("  int s = 0;\n  for (int i = 1; i <= 3; i++)\n    s += i;\n  printf(\"%d\", s);\n  return 0;"));
    expect(t.steps.map((s) => s.line)).toEqual([5, 6, 7, 6, 7, 6, 7, 6, 8, 9, 0]);
    expect(at(t, 8, "s")).toEqual(one("6"));
    expect(t.steps.map((s) => s.out)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1]);
    // A variable shows only once it exists.
    expect(t.steps[0].frames[0].vars).toEqual([]);
  });

  it("shows an array changing, through the function it is passed to", () => {
    const t = watchC(main("  int a[4] = {3, 1, 2};\n  swap(a, 0, 1);\n  return 0;", "void swap(int x[], int i, int j) {\n  int t = x[i];\n  x[i] = x[j];\n  x[j] = t;\n}"));
    const inside = t.steps.find((s) => s.line === 6)!;
    expect(inside.frames.map((f) => f.fn)).toEqual(["swap(x, 0, 1)", "main()"]);
    expect(inside.frames[0].vars[0]).toEqual({ name: "x", note: "main's a", view: { k: "row", cells: ["1", "1", "2", "0"] } });
    expect(at(t, 11, "a")).toEqual({ k: "row", cells: ["1", "3", "2", "0"] });
    expect(t.steps.find((s) => s.line === 11)!.said).toEqual(["swap(x, 0, 1) is done"]);
    expect(t.uses.swap).toEqual({ x: ["i", "j"] });
  });

  it("follows recursion, and says what each call gave", () => {
    const t = watchC(main("  printf(\"%d\", fact(3));", "int fact(int n) {\n  if (n <= 1) return 1;\n  return n * fact(n - 1);\n}"));
    expect(Math.max(...t.steps.map((s) => s.frames.length))).toBe(4);
    expect(t.steps[t.steps.length - 1].said).toBeUndefined();
    expect(t.steps.flatMap((s) => s.said ?? [])).toEqual(["fact(1) gave 1", "fact(2) gave 2", "fact(3) gave 6"]);
  });

  it("draws tables as far as they are used, and leaves unset places empty", () => {
    const t = watchC(main("  int a[100], n = 2;\n  for (int i = 0; i < n; i++) a[i] = i * i;\n  dp[1][2] = 7;\n  int c[3];\n  c[1] = 4;\n  return 0;", "int dp[50][50];"));
    expect(at(t, 10, "a")).toEqual({ k: "row", cells: ["0", "1"], more: true });
    expect(at(t, 10, "dp")).toEqual({ k: "grid", rows: [["0", "0", "0"], ["0", "0", "7"]], more: true });
    expect(at(t, 10, "c")).toEqual({ k: "row", cells: [null, "4", null] });
  });

  it("shows text, characters, structs and pointers", () => {
    const t = watchC(main('  char s[20] = "hi";\n  struct item it[2] = {{2, 5.5}, {3, 1}};\n  int v = 9, *p = &v;\n  char c = \'q\';\n  struct item *q = &it[1];\n  return 0;', "struct item { int w; float p; };"));
    expect(at(t, 10, "s")).toEqual(one('"hi"'));
    expect(at(t, 10, "it")).toEqual({ k: "grid", head: ["w", "p"], rows: [["2", "5.5"], ["3", "1"]] });
    expect(at(t, 10, "p")).toEqual(one("→ v"));
    expect(at(t, 10, "q")).toEqual(one("→ it[1]"));
    expect(at(t, 10, "c")).toEqual(one("'q'"));
  });

  it("follows links between blocks from malloc", () => {
    const t = watchC(main("  struct node *a = malloc(sizeof *a), *b = malloc(sizeof *b);\n  a->v = 1; a->next = b;\n  b->v = 2; b->next = NULL;\n  int *d = malloc(3 * sizeof(int));\n  d[0] = 5;\n  return 0;", "struct node { int v; struct node *next; };"));
    const last = t.steps[t.steps.length - 1];
    expect(at(t, 10, "a")).toEqual(one("→ #1"));
    expect(t.steps[t.steps.length - 2].heap).toEqual([
      { name: "#1", view: { k: "pairs", pairs: [["v", "1"], ["next", "→ #2"]] } },
      { name: "#2", view: { k: "pairs", pairs: [["v", "2"], ["next", "NULL"]] } },
    ]);
    expect(at(t, 10, "d")).toEqual({ k: "row", cells: ["5", null, null] });
    expect(last.line).toBe(0);
  });

  it("reuses a value's picture while it stays the same", () => {
    const t = watchC(main("  int a[3] = {1, 2, 3}, i;\n  i = 0;\n  i = 1;\n  a[0] = 9;\n  return 0;"));
    const a = t.steps.slice(1, -1).map((s) => s.frames[0].vars.find((v) => v.name === "a")!.view);
    expect(a[0]).toBe(a[1]);
    expect(a[2]).toBe(a[1]);
    expect(a[3]).not.toBe(a[2]);
  });

  it("keeps what happened before a mistake, and says which line it was", () => {
    const t = watchC(main("  int a[2] = {1, 2}, i = 5;\n  a[i] = 1;\n  return 0;"));
    expect(t.error).toMatchObject({ line: 6 });
    expect(t.steps[t.steps.length - 1].line).toBe(6);
    expect(watchC("int main() { int x = ; }").steps).toEqual([]);
  });

  it("stops recording a run that goes on for ever", () => {
    const t = watchC(main("  int i = 0;\n  while (1) i++;"));
    expect(t.more).toBe(true);
    expect(t.steps).toHaveLength(2000);
  });
});
