import { describe, expect, it } from "vitest";
import { uploadsToPush, type FreshUpload } from "./mytube.ts";

const now = Date.parse("2026-12-01T10:00:00Z");
const up = (i: string, c: string, hoursAgo: number): FreshUpload => ({ i, t: `Video ${i}`, c, n: `Channel ${c}`, p: new Date(now - hoursAgo * 3_600_000).toISOString() });
const fresh = [up("a", "s1", 1), up("b", "x", 1), up("c", "s2", 5), up("d", "s1", 30), up("e", "s2", 0.5), up("f", "s1", 2)];

describe("MyTube upload alerts", () => {
  it("pushes recent uploads from starred channels, newest first, at most three", () => {
    expect(uploadsToPush(fresh, { starredChannels: ["s1", "s2"] }, now).map((u) => u.i)).toEqual(["e", "a", "f"]);
  });
  it("leaves out other channels and anything older than the window", () => {
    expect(uploadsToPush(fresh, { starredChannels: ["s1"] }, now, 12, 10).map((u) => u.i)).toEqual(["a", "f"]);
  });
  it("sends nothing when switched off, with no stars, or without a document", () => {
    expect(uploadsToPush(fresh, { starredChannels: ["s1"], notifyStarred: false }, now)).toEqual([]);
    expect(uploadsToPush(fresh, { starredChannels: [] }, now)).toEqual([]);
    expect(uploadsToPush(fresh, null, now)).toEqual([]);
  });
});
