/**
 * When the Mac last ran each of its jobs (scripts/lib/jobs.mjs writes
 * <pin>/jobs.json), said plainly for Study's Mac line.
 */

export type JobName = "sync" | "night" | "money" | "classroom" | "portal";

/** Why a sync left a file off Study, or put it there incomplete (scripts/lib/skips.mjs). */
export type SkipReason = "too-big" | "no-room" | "unreadable" | "no-preview";

export interface SkippedFile {
  path: string;
  reason: SkipReason;
  size?: number;
  /** An unreadable file whose last upload Study still shows. */
  kept?: boolean;
}

export interface MacJob {
  /** When it last ran, epoch ms. */
  at: number;
  ok: boolean;
  /** What it did ("412 files") or its error. */
  note?: string;
  /** A sync's files left out or incomplete: all of them counted, the first 20 named. */
  skipped?: { count: number; files: SkippedFile[] };
}

export interface MacJobsData {
  version: 1;
  jobs: Partial<Record<JobName, MacJob>>;
}

/**
 * In the order the sheet lists them. An optional job is listed once it has
 * run: the portal check stays off until Settings turns it on.
 */
export const JOBS: { name: JobName; label: string; optional?: true }[] = [
  { name: "sync", label: "Study folder sync" },
  { name: "night", label: "Night shift" },
  { name: "money", label: "ICICI texts, emails and statements" },
  { name: "classroom", label: "Classroom emails" },
  { name: "portal", label: "Portal attendance check", optional: true },
];

/** A day without a sync: the Mac has been off, asleep or away. */
export const QUIET_AFTER = 24 * 60 * 60_000;

/** "just now", "4 min ago", "2 h ago", "yesterday", "3 days ago". */
export function ago(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

export interface MacLineText {
  text: string;
  value: string;
  tone: "ink" | "warn" | "bad";
}

/** Why, in a few words, for the Mac sheet. */
export function skipWhy(file: SkippedFile): string {
  switch (file.reason) {
    case "too-big":
      return "Over 50 MB, so it isn't uploaded";
    case "no-room":
      return "No room left in the 1 GB of storage";
    case "unreadable":
      return file.kept ? "The Mac couldn't read it; Study shows its last version" : "The Mac couldn't read it";
    case "no-preview":
      return "Wouldn't convert for a preview; it opens as a download";
    default:
      return "Left out";
  }
}

/** How the last sync went: null before one, "failed" when it did, else whether it left anything out. */
export function lastSync(data: MacJobsData | null | undefined): "clean" | "partial" | "failed" | null {
  const sync = data?.jobs.sync;
  if (!sync) return null;
  if (!sync.ok) return "failed";
  return sync.skipped?.count ? "partial" : "clean";
}

/**
 * The one line: a job that failed, else a Mac that hasn't synced in a day,
 * else a sync that left files out, else that it's keeping up, with when it
 * last synced. Null before the Mac has said anything.
 */
export function macLine(data: MacJobsData | null | undefined, now: number): MacLineText | null {
  const ran = JOBS.flatMap(({ name, label }) => (data?.jobs[name] ? [{ label, job: data.jobs[name]! }] : []));
  if (!ran.length) return null;
  const failed = ran.find((r) => !r.job.ok);
  if (failed) return { text: `${failed.label} failed on your Mac`, value: ago(now - failed.job.at), tone: "bad" };
  const sync = data?.jobs.sync;
  if (sync && now - sync.at > QUIET_AFTER) return { text: "Your Mac last synced", value: ago(now - sync.at), tone: "warn" };
  if (sync && lastSync(data) === "partial") {
    const n = sync.skipped!.count;
    return { text: "Your Mac's last sync was partial", value: `${n} file${n === 1 ? "" : "s"} left out`, tone: "warn" };
  }
  const last = sync ?? ran.reduce((a, b) => (b.job.at > a.job.at ? b : a)).job;
  return { text: "Your Mac is keeping up", value: `${sync ? "synced" : "ran"} ${ago(now - last.at)}`, tone: "ink" };
}
