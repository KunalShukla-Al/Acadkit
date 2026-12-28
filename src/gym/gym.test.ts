import { describe, expect, it } from "vitest";
import { sameOutput, tableFault } from "./compare";
import { courseOfDrill, courseOfProblem, COURSES, drillsOf, HAND_COURSES, PAIRS, pick, problemsOf, whereFrom } from "./courses";
import { split } from "./sql/plsql";
import { tableNames, TABLES } from "./sql/tables";

describe("comparing answers", () => {
  it("doesn't mind spacing or prompts", () => {
    expect(sameOutput("1 2 3 \n", "1 2 3")).toBe(true);
    expect(sameOutput("Enter n: Sorted: 1 2 3", "1 2 3")).toBe(true);
    expect(sameOutput("Enter n:7", "7")).toBe(true);
    expect(sameOutput("3.140", "3.14")).toBe(true);
  });

  it("minds everything else", () => {
    expect(sameOutput("1 3 2", "1 2 3")).toBe(false);
    expect(sameOutput("1 2 3 4", "1 2 3")).toBe(false);
    expect(sameOutput("", "1")).toBe(false);
    expect(sameOutput("17", "7")).toBe(false);
    expect(sameOutput("8", "8.004")).toBe(true);
    expect(sameOutput("8", "9")).toBe(false);
  });

  it("doesn't take extra answers for a prompt", () => {
    expect(sameOutput("0 2 5", "2 5")).toBe(false);
    expect(sameOutput("A B C", "B C")).toBe(false);
    expect(sameOutput("n: 4 2 5", "2 5")).toBe(false);
  });

  it("tells null from an empty text", () => {
    expect(tableFault({ columns: ["a"], rows: [[""]] }, { columns: ["a"], rows: [[null]] }, false)).toBe("Some values are different");
  });
});

describe("the problem lists", () => {
  it("have ids that are used once and lead back to their course", async () => {
    const all = (await Promise.all(COURSES.map((c) => problemsOf(c.key).then((list) => list.map((p) => [p.id, c.key] as const))))).flat();
    expect(new Set(all.map(([id]) => id)).size).toBe(all.length);
    for (const [id, key] of all) expect(courseOfProblem(id), id).toBe(key);
    expect(courseOfProblem("nothing-here")).toBeNull();
  });

  it("filter by lab, by past papers and by what is left", async () => {
    const daa = await problemsOf("DAA");
    expect(pick(daa, "labs", () => false)[0].lab).toBe(1);
    expect(pick(daa, "asked", () => false)[0].papers).toBe(Math.max(...daa.map((p) => p.papers ?? 0)));
    expect(pick(daa, "left", (id) => id !== "daa-merge").map((p) => p.id)).toEqual(["daa-merge"]);
    expect(whereFrom(daa.find((p) => p.id === "daa-merge")!)).toBe("Lab 3 · in 6 past papers");
  });

  it("lead from a program to its sheet to work by hand, and back", async () => {
    const programs = (await Promise.all(COURSES.map((c) => problemsOf(c.key)))).flat();
    const sheets = await Promise.all(HAND_COURSES.map(async (c) => (await drillsOf(c.key)).map((d) => [d, c.key] as const)));
    for (const [d, key] of sheets.flat()) expect(courseOfDrill(d.id), d.id).toBe(key);
    for (const [program, hand] of PAIRS) {
      const p = programs.find((x) => x.id === program)!;
      const d = sheets.flat().find(([x]) => x.id === hand)![0];
      // The same topic has the same count of past papers in both lists.
      expect([program, p.papers]).toEqual([program, d.papers]);
    }
  });

  it("describe the tables they start with", () => {
    for (const [key, { sql }] of Object.entries(TABLES)) expect(tableNames(key).sort(), key).toEqual([...sql.matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1]).sort());
  });
});

describe("splitting a script", () => {
  it("keeps a block whole, and knows each statement's line", () => {
    const parts = split("SELECT 1;\n\nBEGIN\n  x := 1;\nEND;\n/\nSELECT 'a;b';");
    expect(parts.map((p) => p.line)).toEqual([1, 3, 7]);
  });

  it("isn't slowed by a long run of quotes", () => {
    const quotes = "''".repeat(400);
    const start = performance.now();
    for (const line of [`dbms_output.put_line(${quotes}`, `raise_application_error(-20001, ${quotes}`, `x := concat(${quotes}`]) split(`BEGIN\n  ${line};\nEND;\n/`);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
