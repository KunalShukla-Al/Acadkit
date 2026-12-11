import { describe, expect, it } from "vitest";
import { EXTRACT_VERSION, RETRY_FAILED_MS, failureOf, needsSparseCheck, reuseCached } from "./text.mjs";

describe("needsSparseCheck", () => {
  const watermark = "lOMoARcPSD|29703923 Downloaded by someone (x@y.com)";
  it("reads a PDF again when a page's text layer is only a watermark", () => {
    expect(needsSparseCheck({ pages: [watermark, "x".repeat(500)], ocr: [false, false] }, "pdf")).toBe(true);
  });
  it("leaves alone pages already read with OCR, full text layers, other formats and re-checked files", () => {
    expect(needsSparseCheck({ pages: [watermark], ocr: [true] }, "pdf")).toBe(false);
    expect(needsSparseCheck({ pages: ["x".repeat(500)], ocr: [false] }, "pdf")).toBe(false);
    expect(needsSparseCheck({ pages: [watermark], ocr: [false] }, "pptx")).toBe(false);
    expect(needsSparseCheck({ pages: [watermark], ocr: [false], sparseChecked: true }, "pdf")).toBe(false);
  });
});

describe("reuseCached", () => {
  const read = { v: EXTRACT_VERSION, pages: ["x".repeat(500)], ocr: [false] };
  it("keeps a good reading, and reads again after the reader changes", () => {
    expect(reuseCached(read, "pdf")).toBe(true);
    expect(reuseCached({ ...read, v: EXTRACT_VERSION - 1 }, "pdf")).toBe(false);
  });
  it("leaves a file that failed alone for a week, then tries it again", () => {
    const failed = { v: EXTRACT_VERSION, pages: [], ocr: [], failed: "slow", at: 0 };
    expect(reuseCached(failed, "pdf", RETRY_FAILED_MS - 1)).toBe(true);
    expect(reuseCached(failed, "pdf", RETRY_FAILED_MS)).toBe(false);
  });
});

describe("failureOf", () => {
  it("tells a reader cut off at the time limit from one that gave up", () => {
    expect(failureOf({ killed: true, signal: "SIGTERM" })).toBe("slow");
    expect(failureOf(new Error("damaged file"))).toBe("unreadable");
  });
});
