/**
 * How ICICI's names compare. Kept apart from the parser (icici.ts), so Money's rules (money.ts)
 * carry none of it into the push function's copy (scripts/gen-edge-money.mjs).
 */

/** A name with ICICI's noise taken off: the card prefix, a title, punctuation and case. */
export function partyKey(party: string): string {
  return party
    .toUpperCase()
    .replace(/^V(IN|SI)\*/, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/^(MR|MRS|MS|DR|M S) /, "");
}

/**
 * Whether two names are one party. ICICI cuts names to a different length in
 * each place (10 letters on a statement, 15 in a text), so one being the start
 * of the other is a match.
 */
export function sameParty(a: string, b: string): boolean {
  const x = partyKey(a);
  const y = partyKey(b);
  if (Math.min(x.length, y.length) < 4) return x === y;
  return x.startsWith(y) || y.startsWith(x);
}
