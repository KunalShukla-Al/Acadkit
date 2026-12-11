import { describe, expect, it } from "vitest";
import { coverageReport } from "./coverage.mjs";

const file = (key: string, ext: string) => ({ key, ext, path: `${key}.${ext}` });

describe("coverageReport", () => {
  it("lists what has passages, and why the rest has none", () => {
    const files = [file("a", "pdf"), file("b", "zip"), file("c", "jpg"), file("d", "pdf"), file("e", "pdf")];
    const report = coverageReport(
      files,
      { indexed: new Set(["a", "gone"]), noText: new Set(["c"]), refused: new Set(["d"]) },
      5
    );
    expect(report).toEqual({
      version: 1,
      at: 5,
      indexed: ["a"],
      gaps: [
        { key: "b", why: "format" },
        { key: "c", why: "no-text" },
        { key: "d", why: "refused" },
      ],
    });
  });

  it("counts one content once, wherever it sits", () => {
    const report = coverageReport([file("a", "pdf"), { ...file("a", "pdf"), path: "copy/a.pdf" }], {
      indexed: new Set(["a"]),
      noText: new Set(),
      refused: new Set(),
    });
    expect(report.indexed).toEqual(["a"]);
  });
});
