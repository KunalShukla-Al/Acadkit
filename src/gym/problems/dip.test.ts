import { loadPyodide } from "pyodide";
import { beforeAll, describe, expect, it } from "vitest";
import { pythonRunner } from "../python/runner";
import type { Runner } from "../types";
import { problemFaults } from "./check";
import { DIP } from "./dip";

let python: Runner;
beforeAll(async () => {
  python = pythonRunner(await loadPyodide(), 1);
}, 30_000);

describe("DIP's programs in Python", () => {
  it.each(DIP.map((p) => [p.id, p] as const))("%s", async (_id, problem) => {
    expect(await problemFaults(problem, python)).toEqual([]);
  });

  it.each(DIP.map((p) => [p.id, p] as const))("%s can be stepped through", async (_id, p) => {
    const t = python.watch!(p.answer, p.tests[0]);
    expect(t.error).toBeUndefined();
    expect(t.steps.length).toBeGreaterThan(3);
    const whole = await python.run(p, p.answer, p.tests[0]);
    if (t.more) expect(whole.output.startsWith(t.output)).toBe(true);
    else expect(t.output).toBe(whole.output);
  });
});

/** Answers from my solved papers, which were worked by hand. */
describe("DIP's programs on past papers", () => {
  const asked: [string, string, string][] = [
    ["dip-size", "512 512 8\n", "256 2097152 256.00"],
    ["dip-distance", "0 0 3 3\n", "4.243 6 3"],
    ["dip-histeq", "790 1023 850 656 329 245 122 81\n", "1 3 5 6 6 7 7 7 0 790 0 1023 0 850 985 448"],
    ["dip-match", "8 10 10 2 12 16 4 2\n0 0 0 0 20 20 16 8\n", "4 4 5 5 6 6 7 7"],
    ["dip-median", "12 15 200\n14 13 16\n11 250 10\n\n", "12 15 200 14 14 16 11 250 10"],
    ["dip-lbp", "94 51 43\n105 54 40\n82 66 48\n\n", "10000111 135"],
    ["dip-huffman", "0.4 0.3 0.2 0.1\n", "1.900 1.846 97.18%"],
    ["dip-huffman", "0.1 0.4 0.06 0.1 0.04 0.3\n", "2.200 2.144 97.43%"],
    ["dip-arithmetic", "spent\ns e p n t\n0.3 0.3 0.2 0.1 0.1\n", "21402.00 21420.00"],
    ["dip-pca", "2 3 4 5\n4 6 8 10\n", "1.667 3.333 6.667 8.333 0.000 100.0%"],
  ];
  it.each(asked)("%s %#", async (id, stdin, want) => {
    const p = DIP.find((x) => x.id === id)!;
    const got = await python.run(p, p.answer, stdin);
    expect(got.error).toBeUndefined();
    expect(got.output.trim().split(/\s+/).join(" ")).toBe(want);
  });
});
