import { describe, expect, it } from "vitest";
import { bestBar, parseLabel, readQueries, scoreQuery, summarize } from "./metrics.mjs";

describe("parseLabel", () => {
  it("reads a file, a page and a page range", () => {
    expect(parseLabel("A/b.pdf")).toEqual({ path: "A/b.pdf", pages: null });
    expect(parseLabel("A/b#1.pdf#4")).toEqual({ path: "A/b#1.pdf", pages: new Set([4]) });
    expect(parseLabel("A/b.pdf#4-6")).toEqual({ path: "A/b.pdf", pages: new Set([4, 5, 6]) });
  });
});

describe("readQueries", () => {
  const head = "id\tsplit\tkind\tquery\trelevant\n";
  it("reads labels, and an absent query with none", () => {
    const q = readQueries(`${head}q1\tdev\tconcept\tsafe state\tOS/a.pdf#3;OS/b.pdf\nq2\theld-out\tabsent\tphotosynthesis\t\n`);
    expect(q).toHaveLength(2);
    expect(q[0].relevant.map((l) => l.path)).toEqual(["OS/a.pdf", "OS/b.pdf"]);
    expect(q[1].relevant).toEqual([]);
  });
  it("refuses an answerable query without labels, and a bad split", () => {
    expect(() => readQueries(`${head}q1\tdev\tconcept\tsafe state\t\n`)).toThrow(/only an absent/);
    expect(() => readQueries(`${head}q1\ttrain\tabsent\tx\t\n`)).toThrow(/split/);
  });
});

describe("scoreQuery", () => {
  const ranked = [
    { key: "k1", page: 2 },
    { key: "k2", page: 9 },
    { key: "k3", page: 4 },
  ];
  it("ranks the first answering file, and the first opening at a labelled page", () => {
    expect(scoreQuery(ranked, [{ key: "k2", pages: new Set([4]) }, { key: "k3", pages: new Set([4]) }])).toEqual({ rank: 2, pageRank: 3 });
  });
  it("counts a file labelled without pages at any page", () => {
    expect(scoreQuery(ranked, [{ key: "k1", pages: null }])).toEqual({ rank: 1, pageRank: 1 });
  });
  it("gives null when the answer isn't there", () => {
    expect(scoreQuery(ranked, [{ key: "k9", pages: null }])).toEqual({ rank: null, pageRank: null });
  });
});

describe("bestBar", () => {
  it("finds the bar that splits answered from absent", () => {
    expect(bestBar([0.9, 0.85, 0.8], [0.7, 0.75])).toEqual({ bar: 0.8, accuracy: 1 });
  });
  it("falls back to showing everything when no bar helps", () => {
    expect(bestBar([0.7, 0.7], [0.9])).toEqual({ bar: 0, accuracy: 2 / 3 });
  });
});

describe("summarize", () => {
  it("reports hits within 1, 3 and 5, reciprocal rank, absent answers shown and marked, and latency", () => {
    const s = summarize([
      { kind: "concept", rank: 1, pageRank: 1, top: 0.9, close: true, shown: 5, ms: 100 },
      { kind: "exact", rank: 4, pageRank: null, top: 0.85, close: true, shown: 5, ms: 200 },
      { kind: "concept", rank: null, pageRank: null, top: 0.8, close: false, shown: 5, ms: 300 },
      { kind: "absent", rank: null, pageRank: null, top: 0.7, close: false, shown: 5, ms: 400 },
    ]);
    expect(s).toMatchObject({ queries: 3, absent: 1, hit1: 1 / 3, hit3: 1 / 3, hit5: 2 / 3, page5: 1 / 3, absentShown: 1 });
    expect(s).toMatchObject({ absentMarked: 1, answeredMarked: 1 / 3 });
    expect(s.mrr).toBeCloseTo((1 + 1 / 4) / 3);
    expect(s.p50).toBe(300);
    expect(s.p95).toBe(400);
  });
});
