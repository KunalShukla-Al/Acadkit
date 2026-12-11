import { describe, expect, it } from "vitest";
import { firstPhase, nextPhase, PULL_ARM, pullDistance, waiting } from "@/lib/pull";

describe("pullDistance", () => {
  it("follows half the finger, up to a stop, and nothing for a push up", () => {
    expect(pullDistance(-40)).toBe(0);
    expect(pullDistance(60)).toBe(30);
    expect(pullDistance(PULL_ARM * 2)).toBe(PULL_ARM);
    expect(pullDistance(1000)).toBe(96);
  });
});

describe("a request to sync", () => {
  it("goes asked → syncing → done as the Mac's presence moves", () => {
    let phase = firstPhase("awake");
    expect(phase).toBe("asked");
    phase = nextPhase(phase, "syncing");
    expect(phase).toBe("syncing");
    phase = nextPhase(phase, "awake");
    expect(phase).toBe("done");
  });

  it("waits out a tick already running: it's done only after the next one", () => {
    let phase = firstPhase("syncing");
    phase = nextPhase(phase, "awake");
    expect(phase).toBe("asked");
    phase = nextPhase(nextPhase(phase, "syncing"), "awake");
    expect(phase).toBe("done");
  });

  it("says asleep at once for a Mac that's asleep, or that falls asleep while asked", () => {
    expect(firstPhase("asleep")).toBe("asleep");
    expect(nextPhase("asked", "asleep")).toBe("asleep");
    expect(nextPhase("syncing", "asleep")).toBe("asleep");
  });

  it("keeps waiting while presence can't be read", () => {
    expect(firstPhase(null)).toBe("asked");
    expect(nextPhase("asked", null)).toBe("asked");
  });

  it("leaves a finished request alone", () => {
    for (const phase of ["idle", "done", "failed", "silent"] as const) {
      expect(nextPhase(phase, "syncing")).toBe(phase);
      expect(waiting(phase)).toBe(false);
    }
  });
});
