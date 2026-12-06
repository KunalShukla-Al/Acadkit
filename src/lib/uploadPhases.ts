/**
 * What Study says about a file on its way into the folder, and about files the
 * last sync handled differently. An upload is sent to the server first and
 * saved by the Mac later, so the two are never called the same thing.
 */
import { baseName } from "@/lib/studyFiles";
import { skipWhy, type SkippedFile } from "@/lib/macJobs";

/** An upload row as the server holds it (migration 033). */
export interface UploadRecord {
  id: string;
  path: string;
  key: string;
  size: number;
  status: "pending" | "done" | "skipped";
  note?: string | null;
  done_at?: string | null;
}

export type UploadPhase = "sending" | "failed" | "waiting" | "saved" | "skipped";

export interface UploadLine {
  id: string;
  /** Where it lands in the study folder. */
  path: string;
  size: number;
  phase: UploadPhase;
  /** The line under the name. */
  text: string;
}

/** How long a settled upload keeps its row, so what the Mac did stays visible. */
export const SETTLED_FOR = 24 * 60 * 60_000;

/** Where the Mac put it: its note reads "saved as <path>" when the name was taken. */
export function savedPath(u: Pick<UploadRecord, "path" | "note">): string {
  const m = u.note?.match(/^saved as (.+)$/);
  return m ? m[1] : u.path;
}

/**
 * The server's uploads as rows. A pending one waits for the Mac; a saved one
 * stays until the synced list has the file; a skipped one says why. Settled
 * rows go after a day.
 */
export function serverUploadLines(uploads: UploadRecord[], listed: Set<string>, now: number, macAway: boolean): UploadLine[] {
  const lines: UploadLine[] = [];
  for (const u of uploads) {
    const base = { id: u.id, path: u.path, size: u.size };
    if (u.status === "pending") {
      lines.push({ ...base, phase: "waiting", text: macAway ? "Sent · waiting for your Mac, which has been away" : "Sent · waiting for your Mac to save it" });
      continue;
    }
    const doneAt = u.done_at ? Date.parse(u.done_at) : NaN;
    if (!(now - doneAt < SETTLED_FOR)) continue;
    if (u.status === "skipped") {
      lines.push({ ...base, phase: "skipped", text: `Your Mac didn't save it: ${u.note || "no reason given"}` });
      continue;
    }
    const at = savedPath(u);
    if (listed.has(at)) continue;
    lines.push({
      ...base,
      path: at,
      phase: "saved",
      text: at === u.path ? "Saved on your Mac · shows here after its sync" : `Saved on your Mac as ${baseName(at)} · shows here after its sync`,
    });
  }
  return lines;
}

/** The line under a listed file the last sync didn't refresh: an old copy kept, or no preview. */
export function syncNotes(skipped: SkippedFile[] | undefined): Map<string, string> {
  const notes = new Map<string, string>();
  for (const f of skipped ?? []) {
    if (f.reason === "unreadable" && f.kept) notes.set(f.path, "Stale: your Mac couldn't read the latest version, so this is the last one it sent");
    else if (f.reason === "no-preview") notes.set(f.path, "No preview: it opens as a download");
  }
  return notes;
}

/** Files the last sync left off Study altogether, with why. */
export function leftOut(skipped: SkippedFile[] | undefined, listed: Set<string>): { path: string; size?: number; text: string }[] {
  return (skipped ?? [])
    .filter((f) => (f.reason === "too-big" || f.reason === "no-room" || (f.reason === "unreadable" && !f.kept)) && !listed.has(f.path))
    .map((f) => ({ path: f.path, size: f.size, text: `Not on Study: ${skipWhy(f).replace(/^./, (c) => c.toLowerCase())}` }));
}
