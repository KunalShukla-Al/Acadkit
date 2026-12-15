/**
 * My marks against the portal's Internal Mark Details. The portal lists each subject's
 * components ("FJ-II", "LLT-I", "PBL-I") with the day each was entered. A component
 * lines up with my mark of the same name in any dialect (labelMatchKey), and a score
 * typed out of the paper's total (38/50) is the same as the portal's scaled one
 * (11.4/15). A mark I typed is never changed; a mark the portal gave me follows it.
 */
import { labelMatchKey } from "./componentLabel.ts";
import { formatDate } from "./dates.ts";
import type { MarkSource } from "./types.ts";

export interface Score {
  obtained: number;
  max: number;
}

/** One component as the portal lists it. */
export interface PortalMark extends Score {
  label: string;
  /** "YYYY-MM-DD", when the portal says. */
  enteredOn: string | null;
}

/** One of my marks, as AcadKit keeps it. */
export interface MyMark {
  id: string;
  label: string;
  marks_obtained: number;
  max_marks: number;
  is_external: boolean;
  source?: MarkSource;
}

/**
 * - new: the portal has it and AcadKit doesn't.
 * - match: the same score, on any scale.
 * - differs: I typed a different score.
 * - changed: the portal gave me this mark before and now says something else.
 */
export type MarkState = "new" | "match" | "differs" | "changed";

export interface MarkCheck {
  label: string;
  key: string;
  portal: PortalMark;
  mine: (Score & { id: string; source: MarkSource }) | null;
  state: MarkState;
}

/** The portal prints two decimals; a score scaled from the paper's total can be a little off. */
export function sameScore(a: Score, b: Score): boolean {
  if (a.max <= 0 || b.max <= 0) return a.max === b.max && a.obtained === b.obtained;
  if (Math.abs(a.max - b.max) < 0.005) return Math.abs(a.obtained - b.obtained) < 0.005;
  return Math.abs((a.obtained * b.max) / a.max - b.obtained) < 0.1;
}

/** Each portal component of a subject against my marks for it. External marks (the end-sem) never match. */
export function checkMarks(portal: PortalMark[], mine: MyMark[]): MarkCheck[] {
  const internal = mine.filter((m) => !m.is_external);
  return portal.map((p) => {
    const key = labelMatchKey(p.label);
    const named = internal
      .filter((m) => labelMatchKey(m.label) === key)
      .map((m) => ({ id: m.id, obtained: Number(m.marks_obtained), max: Number(m.max_marks), source: m.source ?? "manual" }));
    const mark = named.find((m) => sameScore(m, p)) ?? named.find((m) => m.source === "manual") ?? named[0] ?? null;
    const state: MarkState = !mark ? "new" : sameScore(mark, p) ? "match" : mark.source === "portal" ? "changed" : "differs";
    return { label: p.label, key, portal: p, mine: mark, state };
  });
}

const n = (x: number) => String(Math.round(x * 100) / 100);
/** "10.8/15". */
export const scoreText = (s: Score) => `${n(s.obtained)}/${n(s.max)}`;

/**
 * What to say about one component; null when it matches. `added` is a mark the Mac
 * has just written into AcadKit (the check on).
 */
export function describeMark(subject: string, c: MarkCheck, added = false): { title: string; body: string } | null {
  const on = c.portal.enteredOn ? ` Entered ${formatDate(c.portal.enteredOn)}.` : "";
  switch (c.state) {
    case "match":
      return null;
    case "new":
      return {
        title: `${subject} ${c.label}: ${scoreText(c.portal)} on the portal`,
        body: `${added ? "Added to your marks." : "Not in AcadKit yet."}${on}`,
      };
    case "differs":
      return { title: `${subject} ${c.label}: the portal has ${scoreText(c.portal)}`, body: `You entered ${scoreText(c.mine!)}.${on}` };
    case "changed":
      return {
        title: `${subject} ${c.label}: the portal changed it to ${scoreText(c.portal)}`,
        body: `It was ${scoreText(c.mine!)}.${added ? " Your marks have the new one." : ""}`,
      };
  }
}

/** One push for a subject's marks that went up since the last read. */
export function announceMarks(subject: string, fresh: MarkCheck[], added: boolean): { title: string; body: string } {
  if (fresh.length === 1) return describeMark(subject, fresh[0], added)!;
  return {
    title: `${subject}: ${fresh.length} new marks on the portal`,
    body: `${fresh.map((c) => `${c.label} ${scoreText(c.portal)}`).join(", ")}.${added ? " Added to your marks." : ""}`,
  };
}
