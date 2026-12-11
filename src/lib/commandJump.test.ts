import { describe, expect, it } from "vitest";
import { JUMP_PAGES, jumpGroups, matchRank } from "@/lib/commandJump";
import type { StudyFile } from "@/lib/studyFiles";

const subjects = [
  { code: "21CSC202J", name: "Operating Systems" },
  { code: "21MAB201T", name: "Transforms and Boundary Value Problems" },
];
const file = (path: string) => ({ path, key: path, size: 1, mtime: 0 }) as StudyFile;
const files = [file("Operating_Systems/Unit 3 deadlocks.pdf"), file("Operating_Systems/Unit 2 scheduling notes.pdf")];
const labels = (q: string) => Object.fromEntries(jumpGroups(q, subjects, files).map((g) => [g.name, g.items.map((i) => i.label)]));

describe("matchRank", () => {
  it("ranks a start over a word's start over anywhere, and refuses a miss", () => {
    expect(matchRank("Operating Systems", "oper")).toBe(0);
    expect(matchRank("Operating Systems", "sys")).toBe(1);
    expect(matchRank("Operating Systems", "stem")).toBe(2);
    expect(matchRank("Operating Systems", "marks")).toBeNull();
  });
});

describe("jumpGroups", () => {
  it("lists every page and subject, and the Mac's sync, before anything is typed", () => {
    const all = labels("");
    expect(all.Pages).toHaveLength(JUMP_PAGES.length);
    expect(all.Subjects).toEqual(["Operating Systems", "Transforms and Boundary Value Problems"]);
    expect(all.Files).toBeUndefined();
    expect(all.Actions).toEqual(["Sync your Mac now"]);
  });

  it("finds a subject by its code, a file by its name, and offers to search inside files", () => {
    expect(labels("21CSC").Subjects).toEqual(["Operating Systems"]);
    const dead = labels("deadlocks");
    expect(dead.Files).toEqual(["Unit 3 deadlocks.pdf"]);
    expect(dead.Actions).toEqual(["Search inside files for “deadlocks”"]);
  });

  it("opens a file beside Study's list, in its folder", () => {
    const item = jumpGroups("deadlocks", subjects, files).find((g) => g.name === "Files")!.items[0];
    expect(item.to).toBe("/study?dir=Operating_Systems&open=Operating_Systems%2FUnit+3+deadlocks.pdf");
  });

  it("puts a page that starts with the query first", () => {
    expect(labels("pr").Pages).toEqual(["Priorities", "Practice"]);
  });
});
