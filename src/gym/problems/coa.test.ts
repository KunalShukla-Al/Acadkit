import { describe, expect, it } from "vitest";
import { asmRunner } from "../asm/runner";
import { problemFaults } from "./check";
import { COA } from "./coa";

describe("Computer Architecture's machine programs", () => {
  it.each(COA.map((p) => [p.id, p] as const))("%s", async (_id, problem) => {
    expect(await problemFaults(problem, asmRunner)).toEqual([]);
  });
});
