import { describe, expect, it } from "vitest";
import { firstChange } from "./first-change.mjs";

describe("firstChange", () => {
  const root = "/Users/k/SRM_Sem4";

  it("passes over build tooling in _src to the first change the sync would see", () => {
    const lines = [`${root}/_src/build_pyq_dataset.py`, `${root}/_src/pyq_dataset`, `${root}/DAA/07_PYQs/May_2026.pdf`];
    expect(firstChange(lines, [root])).toBe(`${root}/DAA/07_PYQs/May_2026.pdf`);
  });

  it("counts the folder itself, and nothing outside it", () => {
    expect(firstChange([root], [root])).toBe(root);
    expect(firstChange(["/Users/k/SRM_Sem4_old/a.pdf", `${root}/_src/x.py`], [root])).toBeNull();
  });
});
