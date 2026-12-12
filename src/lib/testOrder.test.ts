import { describe, expect, it } from "vitest";
import type { Mark } from "@acadkit/core/types";
import { inTestOrder, runningPercents, testRound, tickerMove } from "./testOrder";

let seq = 0;
const mark = (label: string, got: number, max: number, addedAt = "2026-10-01T10:00:00Z"): Mark => ({
  id: `m${seq++}`,
  device_id: "0000",
  subject_id: "s1",
  component_type: "CT",
  label,
  marks_obtained: got,
  max_marks: max,
  is_external: false,
  added_at: addedAt,
});

describe("testRound", () => {
  it("reads digits and dashed roman numerals", () => {
    expect(testRound("CT1")).toBe(1);
    expect(testRound("CT-2")).toBe(2);
    expect(testRound("Assignment 3")).toBe(3);
    expect(testRound("FT-II")).toBe(2);
    expect(testRound("LLJ-I")).toBe(1);
    expect(testRound("FT IV")).toBe(4);
  });

  it("finds no round in a plain word", () => {
    expect(testRound("Mini")).toBeNull();
    expect(testRound("Model exam")).toBeNull();
  });
});

describe("inTestOrder", () => {
  it("puts a batch saved at one moment in round order", () => {
    const order = inTestOrder([mark("CT3", 1, 1), mark("CT1", 1, 1), mark("CT2", 1, 1)]).map((m) => m.label);
    expect(order).toEqual(["CT1", "CT2", "CT3"]);
  });

  it("orders roman rounds and keeps entry order within a round", () => {
    const order = inTestOrder([
      mark("FT-II", 1, 1, "2026-09-01T00:00:00Z"),
      mark("Assignment 1", 1, 1, "2026-08-20T00:00:00Z"),
      mark("FT-I", 1, 1, "2026-08-10T00:00:00Z"),
    ]).map((m) => m.label);
    expect(order).toEqual(["FT-I", "Assignment 1", "FT-II"]);
  });

  it("puts a round's test before its assignment, whatever the entry order", () => {
    const assignment = { ...mark("Assignment 1", 9, 10, "2026-08-01T00:00:00Z"), component_type: "Assignment" as const };
    const order = inTestOrder([assignment, mark("CT1", 37, 50, "2026-08-05T00:00:00Z")]).map((m) => m.label);
    expect(order).toEqual(["CT1", "Assignment 1"]);
  });

  it("puts tests with no round last, in entry order", () => {
    const order = inTestOrder([mark("Quiz", 1, 1, "2026-08-01T00:00:00Z"), mark("CT1", 1, 1, "2026-09-01T00:00:00Z")]).map(
      (m) => m.label
    );
    expect(order).toEqual(["CT1", "Quiz"]);
  });
});

describe("runningPercents and tickerMove", () => {
  it("tracks the running total, so the move is the line's end against its start", () => {
    // 37/50, 9/10, 30/50, 41/50: each test's own score ends rising, the running total ends lower than CT1.
    const running = runningPercents([mark("CT1", 37, 50), mark("Assignment 1", 9, 10), mark("CT2", 30, 50), mark("CT3", 41, 50)]);
    expect(running[0]).toBeCloseTo(74, 5);
    expect(running[3]).toBeCloseTo((117 / 160) * 100, 5);
    expect(tickerMove(running)).toEqual({ delta: 0.9, dir: "down" });
  });

  it("calls a move that rounds to nothing flat", () => {
    expect(tickerMove([80, 80.04])).toEqual({ delta: 0, dir: "flat" });
    expect(tickerMove([80, 79.96])).toEqual({ delta: 0, dir: "flat" });
    expect(tickerMove([80, 80.06])).toEqual({ delta: 0.1, dir: "up" });
  });

  it("has no move with one test", () => {
    expect(tickerMove([70])).toEqual({ delta: 0, dir: "flat" });
  });
});
