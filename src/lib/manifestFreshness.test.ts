import { describe, expect, it } from "vitest";
import { manifestBehind } from "./manifestFreshness";

const fetchedAt = Date.parse("2026-12-06T10:00:00Z");

describe("manifestBehind", () => {
  it("is never behind before the Mac has synced", () => {
    expect(manifestBehind(null, undefined, fetchedAt)).toBe(false);
  });

  it("compares the first stamp with when the copy was fetched", () => {
    expect(manifestBehind("2026-12-06T10:05:00Z", undefined, fetchedAt)).toBe(true);
    expect(manifestBehind("2026-12-06T09:55:00Z", undefined, fetchedAt)).toBe(false);
  });

  it("refreshes once a later sync rewrites the manifest", () => {
    expect(manifestBehind("2026-12-06T10:07:00Z", "2026-12-06T09:55:00Z", fetchedAt)).toBe(true);
  });

  it("doesn't refetch again for a stamp it has acted on, whatever the clocks say", () => {
    // A phone clock behind the server: the refetched copy still looks older than the stamp.
    expect(manifestBehind("2026-12-06T10:05:00Z", "2026-12-06T10:05:00Z", fetchedAt)).toBe(false);
  });
});
