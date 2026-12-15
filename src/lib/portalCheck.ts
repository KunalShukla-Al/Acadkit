/**
 * The Mac's portal check, as the app shows it. The Mac (scripts/portal-check.mjs) leaves
 * <pin>/portal-check.json; this is its shape and what the Attendance and Marks cards say about it.
 */
import type { CheckState, SubjectCheck } from "@acadkit/core/portalCheck";
import type { MarkCheck, Score } from "@acadkit/core/portalMarks";
import type { PortalCheckMode, PortalSnapshot } from "@acadkit/core/types";

export type PortalOutcome = "ok" | "signed_out" | "blocked" | "held" | "failed" | "other_semester";

export interface PortalCheckSubject {
  code: string;
  id: string;
  label: string;
  reading: { conducted: number; absent: number; percentage: number | null };
  check: SubjectCheck | null;
  said: { title: string; body: string } | null;
}

export interface PortalMarkCheck extends MarkCheck {
  /** It went up, or changed, since the Mac's last read. */
  fresh: boolean;
  /** The Mac has just written it into my marks (the check on). */
  added?: boolean;
  said: { title: string; body: string } | null;
}

/** The Mac's last read of Internal Mark Details, once a day. */
export interface PortalMarks {
  at: string;
  outcome: Exclude<PortalOutcome, "signed_out" | "blocked">;
  note: string | null;
  subjects: Array<{ code: string; id: string; label: string; total: Score; checks: PortalMarkCheck[] }>;
  unmatched: string[];
}

/** What scripts/lib/portal.mjs buildReport writes. */
export interface PortalCheckReport {
  v: 1;
  at: string;
  mode: PortalCheckMode;
  outcome: PortalOutcome;
  note: string | null;
  subjects: PortalCheckSubject[];
  unmatched: string[];
  /** Null until the Mac first reads the marks. */
  marks?: PortalMarks | null;
}

/** The check runs twice a day: a report older than a day and a bit means it has stopped. */
export const STALE_AFTER = 26 * 3_600_000;

const NONE: PortalSnapshot[] = [];

/**
 * The portal counts attendance builds on. With the check on, none: every number is my
 * own marks, and the portal's sits beside them on the card. One empty array, so a memo
 * that depends on it holds.
 */
export function baselines(mode: PortalCheckMode | undefined, snapshots: PortalSnapshot[]): PortalSnapshot[] {
  return mode === "on" ? NONE : snapshots;
}

export interface Headline {
  tone: "good" | "warn" | "bad";
  text: string;
}

/** The card's first line: what needs me, else whether my marks match. */
export function headline(report: PortalCheckReport | null, now: number): Headline {
  if (!report) return { tone: "warn", text: "The Mac hasn't checked yet. Run npm run mac:install on it." };
  if (now - Date.parse(report.at) > STALE_AFTER) return { tone: "warn", text: "The Mac hasn't checked for over a day." };
  switch (report.outcome) {
    case "signed_out":
      return { tone: "bad", text: "Sign in to the portal again: on your Mac, open AcadKit Browser." };
    case "blocked":
      return { tone: "warn", text: "The portal's firewall turned the check away. It tries again tomorrow." };
    case "held":
      return { tone: "warn", text: "The portal's numbers didn't add up, so AcadKit kept them out." };
    case "failed":
      return { tone: "warn", text: `The last check failed${report.note ? `: ${report.note}` : "."}` };
    case "other_semester":
      return { tone: "good", text: "The portal is still on another semester." };
  }
  const differ = report.subjects.filter((s) => s.check?.state === "mismatch").length;
  if (differ) return { tone: "bad", text: `${differ} ${differ === 1 ? "subject differs" : "subjects differ"} from the portal` };
  return { tone: "good", text: "Your marks match the portal" };
}

const ORDER: Record<CheckState, number> = { mismatch: 0, od_pending: 1, portal_kinder: 2, match: 3 };

/** The subjects with something to say, mismatches first. */
export function worthSaying(report: PortalCheckReport | null): PortalCheckSubject[] {
  if (report?.outcome !== "ok") return [];
  return report.subjects
    .filter((s) => s.said && s.check)
    .sort((a, b) => ORDER[a.check!.state] - ORDER[b.check!.state]);
}

/** The portal's percentage for a subject, from its reading. */
export function portalPercentage(s: PortalCheckSubject): number | null {
  const { conducted, absent, percentage } = s.reading;
  if (percentage != null) return percentage;
  return conducted > 0 ? ((conducted - absent) / conducted) * 100 : null;
}

/** The Marks card's first line; null before the Mac first reads the marks. */
export function marksHeadline(marks: PortalMarks | null | undefined): Headline | null {
  if (!marks) return null;
  switch (marks.outcome) {
    case "held":
      return { tone: "warn", text: "The portal's marks didn't add up, so AcadKit kept them out." };
    case "failed":
      return { tone: "warn", text: `The last marks read failed${marks.note ? `: ${marks.note}` : "."}` };
    case "other_semester":
      return { tone: "good", text: "The portal's marks are still another semester's." };
  }
  const checks = marks.subjects.flatMap((s) => s.checks);
  const differ = checks.filter((c) => c.state === "differs").length;
  if (differ) return { tone: "bad", text: `${differ} ${differ === 1 ? "mark differs" : "marks differ"} from the portal` };
  const missing = checks.filter((c) => (c.state === "new" || c.state === "changed") && !c.added).length;
  if (missing) return { tone: "warn", text: `${missing} ${missing === 1 ? "mark on the portal isn't" : "marks on the portal aren't"} in AcadKit` };
  return { tone: "good", text: "Your marks match the portal" };
}

/**
 * The Marks card's lines, those that differ first: every difference, every portal mark
 * AcadKit lacks, and one the Mac added only in the read that added it.
 */
export function marksWorthSaying(marks: PortalMarks | null | undefined): Array<{ key: string; differs: boolean; title: string; body: string }> {
  if (marks?.outcome !== "ok") return [];
  return marks.subjects
    .flatMap((s) =>
      s.checks
        .filter((c) => c.said && (c.state === "differs" || !c.added || c.fresh))
        .map((c) => ({ key: `${s.code}|${c.key}`, differs: c.state === "differs", ...c.said! }))
    )
    .sort((a, b) => Number(b.differs) - Number(a.differs));
}
