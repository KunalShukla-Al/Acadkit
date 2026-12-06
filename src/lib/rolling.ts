/** One character of a rolling number, and what it rolls from. */
export interface RollColumn {
  /** Its place: whole-number digits count from the right, the rest from the point. */
  key: string;
  char: string;
  /** A digit that changed: it rolls in. */
  rolled: boolean;
  /** The digit it replaces, rolling out (none for a new column). */
  was?: string;
}

const DIGIT = /\d/;

/** The whole-number digits, and everything after them. */
function split(s: string): [string, string] {
  const m = s.match(/^(\d*)(.*)$/s)!;
  return [m[1], m[2]];
}

/**
 * Lines up `to` under `from` so each digit rolls in its own column: whole
 * digits match from the right (ones under ones), the rest from the point,
 * so 9.5 → 10.25 rolls the right places. Only digits roll.
 */
export function rollColumns(to: string, from: string | null): RollColumn[] {
  const [whole, rest] = split(to);
  const [wasWhole, wasRest] = from === null ? ["", ""] : split(from);
  const column = (key: string, char: string, was: string | undefined): RollColumn => {
    const rolled = from !== null && was !== char && DIGIT.test(char);
    return { key, char, rolled, was: rolled && was !== undefined && DIGIT.test(was) ? was : undefined };
  };
  return [
    ...[...whole].map((c, i) => {
      const place = whole.length - 1 - i;
      return column(`i${place}`, c, wasWhole[wasWhole.length - 1 - place]);
    }),
    ...[...rest].map((c, i) => column(`f${i}`, c, wasRest[i])),
  ];
}

/** The number as shown: fixed places, or with trailing zeros dropped (9.60 → "9.6"), or as it is. */
export function formatRolling(value: number, decimals?: number, trim = false): string {
  if (decimals === undefined) return String(value);
  return trim ? String(Number(value.toFixed(decimals))) : value.toFixed(decimals);
}
