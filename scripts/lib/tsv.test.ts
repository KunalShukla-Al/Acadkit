import { describe, expect, it } from "vitest";
import { parseTsv } from "./tsv.mjs";

describe("parseTsv", () => {
  it("reads rows by the header", () => {
    expect(parseTsv("paper\tslot\nai-ct-1\tA4\n")).toEqual([{ paper: "ai-ct-1", slot: "A4" }]);
  });

  it("unwraps quoted fields as Python's csv writes them", () => {
    const text = 'slot\ttext\nB12b\t"Define ""Task Environment"" here."\nC1\t"two\nlines"\n';
    expect(parseTsv(text)).toEqual([
      { slot: "B12b", text: 'Define "Task Environment" here.' },
      { slot: "C1", text: "two\nlines" },
    ]);
  });

  it("keeps a quote inside an unquoted field, empty fields, and a file without a last newline", () => {
    expect(parseTsv('a\tb\tc\n5" disk\t\tx')).toEqual([{ a: '5" disk', b: "", c: "x" }]);
    expect(parseTsv("")).toEqual([]);
  });
});
