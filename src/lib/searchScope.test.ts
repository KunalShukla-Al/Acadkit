import { describe, expect, it } from "vitest";
import { inScope, MAX_SCOPE_KEYS, requestKeys, scopeChoices, scopeKeys } from "@/lib/searchScope";
import type { StudyFile } from "@/lib/studyFiles";

const file = (path: string, subject_code: string | null, unit: number | null, kind: StudyFile["kind"], key = path) =>
  ({ path, key, size: 1, mtime: 0, subject_code, unit, kind }) as StudyFile;
const files = [
  file("ai/u1.pdf", "AI", 1, "notes"),
  file("ai/u2.pdf", "AI", 2, "notes"),
  file("ai/paper.pdf", "AI", null, "pyq"),
  file("daa/u1.pdf", "DAA", 1, "notes"),
  file("daa/copy.pdf", "DAA", 1, "notes", "daa/u1.pdf"),
];

describe("inScope", () => {
  it("keeps the files that match every part of the scope", () => {
    expect(files.filter((f) => inScope(f, { subject: "AI", kind: "notes" })).map((f) => f.path)).toEqual(["ai/u1.pdf", "ai/u2.pdf"]);
    expect(files.filter((f) => inScope(f, {}))).toHaveLength(5);
  });

  it("counts a kind newer than this build as other", () => {
    const newer = file("ai/x.pdf", "AI", null, "flashcards" as StudyFile["kind"]);
    expect(inScope(newer, { kind: "other" })).toBe(true);
  });
});

describe("scopeKeys", () => {
  it("names each content once", () => {
    expect(scopeKeys(files.filter((f) => f.subject_code === "DAA"))).toEqual(["daa/u1.pdf"]);
  });
});

describe("scopeChoices", () => {
  it("offers courses and kinds everywhere, but units only within one course", () => {
    const all = scopeChoices(files, {});
    expect(all.subjects).toEqual([["AI", 3], ["DAA", 2]]);
    expect(all.units).toEqual([]);
    expect(all.kinds.map((k) => [k.label, k.files])).toEqual([["Notes", 4], ["Past papers", 1]]);
    expect(scopeChoices(files, { subject: "AI" }).units).toEqual([[1, 1], [2, 1]]);
  });

  it("counts each choice within the rest of the scope, and keeps a chosen one on offer", () => {
    const ai = scopeChoices(files, { subject: "AI", kind: "pyq" });
    expect(ai.units).toEqual([]);
    expect(ai.kinds.map((k) => k.label)).toEqual(["Notes", "Past papers"]);
    expect(scopeChoices(files, { subject: "DAA" }).subjects).toEqual([["AI", 3], ["DAA", 2]]);
  });
});

describe("requestKeys", () => {
  it("sends no keys for every file, and none for a scope too big to name", () => {
    expect(requestKeys(null)).toBeUndefined();
    expect(requestKeys(files.slice(0, 2))).toEqual(["ai/u1.pdf", "ai/u2.pdf"]);
    const many = Array.from({ length: MAX_SCOPE_KEYS + 1 }, (_, i) => file(`f${i}.pdf`, "AI", 1, "notes"));
    expect(requestKeys(many)).toBeUndefined();
    expect(requestKeys(many.slice(1))).toHaveLength(MAX_SCOPE_KEYS);
  });
});
