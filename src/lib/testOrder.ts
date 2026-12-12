import type { Mark } from "@acadkit/core/types";

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5 };

/**
 * Which test round a mark belongs to, from its label: "CT1" and "FT-I" are round 1, "FT-II" and
 * "Assignment 2" round 2. A roman numeral counts only after a dash or space, so "Mini" isn't one.
 */
export function testRound(label: string): number | null {
  const digits = label.match(/\d+/);
  if (digits) return Number(digits[0]);
  const roman = label.trim().match(/[-\s](IV|V|I{1,3})$/i);
  return roman ? ROMAN[roman[1].toUpperCase()] : null;
}

/**
 * A subject's tests in the order they were sat: by round, a round's test before its assignment or
 * lab, then by when they were entered. Entry time alone can't say it, since a portal sync saves a
 * whole batch at one moment.
 */
export function inTestOrder(tests: Mark[]): Mark[] {
  const notTest = (m: Mark) => Number(m.component_type !== "CT");
  return [...tests].sort(
    (a, b) =>
      (testRound(a.label) ?? Infinity) - (testRound(b.label) ?? Infinity) ||
      notTest(a) - notTest(b) ||
      (a.added_at ?? "").localeCompare(b.added_at ?? "") ||
      a.label.localeCompare(b.label)
  );
}

/** The internals percentage after each test: everything scored so far over everything it was out of. */
export function runningPercents(tests: Mark[]): number[] {
  let got = 0;
  let max = 0;
  return tests.map((m) => {
    got += m.marks_obtained;
    max += m.max_marks;
    return max > 0 ? (got / max) * 100 : 0;
  });
}

/**
 * The move from the first test to now, to one decimal. The direction comes from that rounded figure,
 * so the arrow always agrees with the number beside it.
 */
export function tickerMove(running: number[]): { delta: number; dir: "up" | "down" | "flat" } {
  const delta = running.length > 1 ? Math.round((running[running.length - 1] - running[0]) * 10) / 10 : 0;
  return { delta: Math.abs(delta), dir: delta > 0 ? "up" : delta < 0 ? "down" : "flat" };
}
