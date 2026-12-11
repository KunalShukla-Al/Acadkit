import { describe, expect, it } from "vitest";
import { COPY } from "@/lib/copy";

// Every line with its arguments filled in: a number, then a date or a duration.
const lines = Object.entries(COPY).map(([key, line]) => {
  const args = Array.from({ length: line.length }, (_, i) => (i === 0 ? 3 : "Thu, 12 Nov"));
  return [key, (line as (...a: unknown[]) => string)(...args)] as const;
});

describe("the app's functional copy", () => {
  it("says something in every line, with its arguments in it, and never exclaims", () => {
    for (const [key, line] of lines) {
      expect(line.trim(), key).not.toBe("");
      expect(line, key).not.toContain("undefined");
      expect(line, key).not.toMatch(/!/);
    }
  });

  it("agrees with itself on plurals", () => {
    expect(COPY.syncStale(1)).toBe("Portal data is 1 day old. Sync from the portal to update it.");
    expect(COPY.syncStale(7)).toContain("7 days old");
    expect(COPY.forecastSelected(1, 1)).toBe("Skipping 1 day · 1 class");
    expect(COPY.forecastSelected(2, 5)).toBe("Skipping 2 days · 5 classes");
    expect(COPY.planLost(1)).toBe("1 subject can no longer reach the attendance bar.");
    expect([COPY.freeDayLeft(0), COPY.freeDayLeft(1)]).toEqual(["No skippable days left.", "1 skippable day left."]);
  });

  it("states what to do where a state needs action", () => {
    expect(COPY.syncStale(3)).toMatch(/Sync from the portal/);
    expect(COPY.walletOwed(4)).toBe("Attend 4 in a row to get back");
    expect(COPY.timetableEmptyBody()).toMatch(/^Add the classes/);
  });
});
