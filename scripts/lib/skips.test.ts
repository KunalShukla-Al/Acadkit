import { describe, expect, it } from "vitest";
import { describeSkip, SKIP_LIMIT, skipReport } from "./skips.mjs";

const MB = 1048576;

describe("the sync's skip report", () => {
  it("counts every file but names at most SKIP_LIMIT", () => {
    const skips = Array.from({ length: SKIP_LIMIT + 5 }, (_, i) => ({ path: `DAA/n${i}.docx`, reason: "no-preview" }));
    const report = skipReport(skips);
    expect(report.count).toBe(SKIP_LIMIT + 5);
    expect(report.files).toHaveLength(SKIP_LIMIT);
  });

  it("names the files missing from Study before the ones there in part", () => {
    const report = skipReport([
      { path: "a.docx", reason: "no-preview" },
      { path: "b.pdf", reason: "unreadable", code: "EDEADLK", kept: true },
      { path: "c.pdf", reason: "unreadable", code: "EDEADLK", kept: false },
      { path: "d.mp4", reason: "too-big", size: 80 * MB },
      { path: "e.pdf", reason: "no-room", size: 9 * MB },
    ]);
    expect(report.files.map((f) => f.path)).toEqual(["d.mp4", "e.pdf", "c.pdf", "b.pdf", "a.docx"]);
  });

  it("says each one in the sync log as before", () => {
    expect(describeSkip({ path: "d.mp4", reason: "too-big", size: 80 * MB })).toBe("skipped, over 50 MB: d.mp4 (80.0 MB)");
    expect(describeSkip({ path: "e.pdf", reason: "no-room", size: 9 * MB }, { cap: 950 * MB })).toBe("not uploaded, the bucket would pass 950.0 MB: e.pdf (9.0 MB)");
    expect(describeSkip({ path: "b.pdf", reason: "unreadable", code: "EDEADLK", kept: true })).toBe(
      "couldn't read, tried again next sync: b.pdf (EDEADLK), kept its last upload"
    );
    expect(describeSkip({ path: "a.docx", reason: "no-preview" })).toBe("no preview, opens as a download: a.docx");
  });
});
