import { describe, expect, it } from "vitest";
import type { PortalSnapshot } from "@acadkit/core/types";
import { baselines } from "./portalBaselines";

describe("baselines", () => {
  const snapshots = [{ subject_code: "A" }] as PortalSnapshot[];

  it("builds on the portal's counts until the check is on", () => {
    expect(baselines(undefined, snapshots)).toBe(snapshots);
    expect(baselines("shadow", snapshots)).toBe(snapshots);
  });

  it("uses my marks alone with it on, as the same empty list each time", () => {
    expect(baselines("on", snapshots)).toEqual([]);
    expect(baselines("on", snapshots)).toBe(baselines("on", []));
  });
});
