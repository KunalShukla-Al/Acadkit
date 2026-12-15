import { describe, expect, it } from "vitest";
import { announceMarks, checkMarks, describeMark, sameScore, type MyMark, type PortalMark } from "./portalMarks.ts";

const portal = (label: string, obtained: number, max: number, enteredOn: string | null = "2027-02-24"): PortalMark => ({ label, obtained, max, enteredOn });
const mine = (label: string, obtained: number, max: number, over: Partial<MyMark> = {}): MyMark => ({
  id: label,
  label,
  marks_obtained: obtained,
  max_marks: max,
  is_external: false,
  source: "manual",
  ...over,
});

describe("sameScore", () => {
  it("takes a paper's raw score as the portal's scaled one", () => {
    expect(sameScore({ obtained: 38, max: 50 }, { obtained: 11.4, max: 15 })).toBe(true);
    expect(sameScore({ obtained: 36, max: 50 }, { obtained: 11.4, max: 15 })).toBe(false);
  });

  it("wants the exact score on the same scale", () => {
    expect(sameScore({ obtained: 10.8, max: 15 }, { obtained: 10.8, max: 15 })).toBe(true);
    expect(sameScore({ obtained: 10.75, max: 15 }, { obtained: 10.8, max: 15 })).toBe(false);
  });
});

describe("checkMarks", () => {
  it("lines the portal's names up with mine in any dialect", () => {
    const checks = checkMarks([portal("FJ-II", 10.8, 15), portal("LLJ-I", 5, 7), portal("PBL-I", 16.4, 20)], [
      mine("CT2", 10.8, 15),
      mine("Lab-1", 4, 7),
    ]);
    expect(checks.map((c) => [c.label, c.state])).toEqual([
      ["FJ-II", "match"],
      ["LLJ-I", "differs"],
      ["PBL-I", "new"],
    ]);
  });

  it("says a mark the portal gave me changed, and never calls my own one changed", () => {
    expect(checkMarks([portal("FT-I", 4, 5)], [mine("FT-I", 3, 5, { source: "portal" })])[0].state).toBe("changed");
    expect(checkMarks([portal("FT-I", 4, 5)], [mine("FT-I", 3, 5)])[0].state).toBe("differs");
  });

  it("leaves the end-sem out", () => {
    expect(checkMarks([portal("FT-I", 4, 5)], [mine("FT-I", 4, 5, { is_external: true })])[0].state).toBe("new");
  });

  it("takes the one that matches when I have two of a name", () => {
    const [c] = checkMarks([portal("FT-II", 12, 15)], [mine("FT-2", 9, 15, { id: "a" }), mine("FT-II", 12, 15, { id: "b" })]);
    expect(c.state).toBe("match");
    expect(c.mine?.id).toBe("b");
  });
});

describe("what it says", () => {
  const [differs, fresh] = checkMarks([portal("FJ-II", 10.8, 15), portal("LLJ-II", 4.1, 8, null)], [mine("FJ-2", 9, 15)]);

  it("names the component, both scores and when the portal entered it", () => {
    expect(describeMark("DSA", differs)).toEqual({ title: "DSA FJ-II: the portal has 10.8/15", body: "You entered 9/15. Entered 24 Feb." });
    expect(describeMark("DSA", fresh, true)).toEqual({ title: "DSA LLJ-II: 4.1/8 on the portal", body: "Added to your marks." });
  });

  it("puts a subject's new marks in one push", () => {
    const both = checkMarks([portal("FJ-III", 9.3, 15), portal("LLJ-II", 4.1, 8)], []);
    expect(announceMarks("DSA", both, false)).toEqual({ title: "DSA: 2 new marks on the portal", body: "FJ-III 9.3/15, LLJ-II 4.1/8." });
  });
});
