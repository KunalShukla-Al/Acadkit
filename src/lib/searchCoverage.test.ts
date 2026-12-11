import { describe, expect, it } from "vitest";
import { searchCoverage, type SearchIndexReport } from "@/lib/searchCoverage";
import type { StudyFile } from "@/lib/studyFiles";

const file = (path: string, key: string) => ({ path, key, size: 1, mtime: 0, subject_code: null, unit: null, kind: "notes" }) as StudyFile;
const report: SearchIndexReport = { version: 1, at: 0, indexed: ["k1"], gaps: [{ key: "k2", why: "no-text" }, { key: "k3", why: "format" }] };

describe("searchCoverage", () => {
  it("counts what search reads, and says why it can't read the rest", () => {
    const { searched, gaps } = searchCoverage(report, [file("a.pdf", "k1"), file("scan.pdf", "k2"), file("lab.zip", "k3"), file("new.pdf", "k4")]);
    expect(searched).toBe(1);
    expect(gaps.map((g) => [g.file.path, g.why])).toEqual([
      ["scan.pdf", "no-text"],
      ["lab.zip", "format"],
      ["new.pdf", "later"],
    ]);
  });

  it("names the files it reads only in part, among those it searched", () => {
    const { searched, part } = searchCoverage({ ...report, indexed: ["k1", "k5"], part: ["k5"] }, [file("a.pdf", "k1"), file("book.pdf", "k5")]);
    expect(searched).toBe(2);
    expect(part.map((f) => f.path)).toEqual(["book.pdf"]);
  });

  it("counts a copy of the same content once", () => {
    expect(searchCoverage(report, [file("a.pdf", "k1"), file("copy/a.pdf", "k1")]).searched).toBe(1);
  });
});
