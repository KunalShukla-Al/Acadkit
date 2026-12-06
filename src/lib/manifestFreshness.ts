/**
 * Whether Study's copy of the manifest is behind the one in storage.
 *
 * `stamp` is the stored manifest's `updated_at`, `seen` the stamp this device
 * last acted on, and `fetchedAt` when the copy in hand was downloaded (epoch ms).
 * The first stamp is compared by time, so a sync that finished just before a
 * list opened still shows. After that only a change counts, so a phone whose
 * clock runs behind the server refetches once, not on every check.
 */
export function manifestBehind(stamp: string | null, seen: string | undefined, fetchedAt: number): boolean {
  if (!stamp || stamp === seen) return false;
  if (seen === undefined) return Date.parse(stamp) > fetchedAt;
  return true;
}

/** How often an open list asks whether the Mac has synced since. */
export const STAMP_EVERY = 60_000;
