/**
 * Files a sync left off Study, or put there incomplete, and why. jobs.json carries a bounded
 * list of them (scripts/lib/jobs.mjs), so the app can tell a clean sync from a partial one
 * (src/lib/macJobs.ts) and its Mac sheet can name the files.
 *
 *   too-big     over the 50 MB upload limit: not on Study
 *   no-room     the bucket would pass its cap (scripts/lib/storage.mjs): not on Study
 *   unreadable  the Mac couldn't read it, as with an iCloud placeholder; `kept` when Study
 *               still shows its last upload (scripts/lib/unreadable.mjs)
 *   no-preview  an Office file that wouldn't convert (scripts/lib/renditions.mjs): it opens
 *               as a download only
 */

/** At most this many files are named; `count` has them all. */
export const SKIP_LIMIT = 20;

/** The ones missing from Study first, then the ones there in part. */
const ORDER = ["too-big", "no-room", "unreadable", "no-preview"];

const rank = (s) => ORDER.indexOf(s.reason) * 2 + (s.kept ? 1 : 0);

/** What jobs.json carries: every skip counted, the first SKIP_LIMIT named. */
export function skipReport(skips, limit = SKIP_LIMIT) {
  const files = [...skips].sort((a, b) => rank(a) - rank(b)).slice(0, limit);
  return { count: skips.length, files };
}

const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

/** The sync log's line for one. `cap` is the bucket's upload cap, in bytes. */
export function describeSkip(s, { cap } = {}) {
  switch (s.reason) {
    case "too-big":
      return `skipped, over 50 MB: ${s.path} (${mb(s.size)})`;
    case "no-room":
      return `not uploaded, the bucket would pass ${cap ? mb(cap) : "its cap"}: ${s.path} (${mb(s.size)})`;
    case "unreadable":
      return `couldn't read, tried again next sync: ${s.path} (${s.code})${s.kept ? ", kept its last upload" : ""}`;
    case "no-preview":
      return `no preview, opens as a download: ${s.path}`;
    default:
      return `left out: ${s.path}`;
  }
}
