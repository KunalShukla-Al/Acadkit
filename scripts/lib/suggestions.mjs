/**
 * Deadline suggestions (migration 026), from the weekly scan (scripts/sync-study-folder.mjs) and
 * Classroom's emails (scripts/classroom.mjs). The app offers each until I add or dismiss it.
 */
import { createHash } from "node:crypto";

/** Letters and digits only, lower case: how a code or label is compared. */
export const squash = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** One key per subject, label and IST day, so the same deadline found twice is one suggestion. */
export function deadlineKey({ subject_code, label, type, due_date }) {
  const day = new Date(due_date).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return createHash("sha256").update(`deadline|${squash(subject_code)}|${squash(label) || type}|${day}`).digest("hex").slice(0, 32);
}
