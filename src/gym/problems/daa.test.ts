import { describe, expect, it } from "vitest";
import { cRunner } from "../c/runner";
import { problemFaults } from "./check";
import { DAA } from "./daa";

describe("DAA's programs in C", () => {
  it.each(DAA.map((p) => [p.id, p] as const))("%s", async (_id, problem) => {
    expect(await problemFaults(problem, cRunner)).toEqual([]);
  });

  it("cover all fifteen labs", () => {
    expect([...new Set(DAA.flatMap((p) => p.lab ?? []))].sort((a, b) => a - b)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  });
});
