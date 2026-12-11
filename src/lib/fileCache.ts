/** Study files kept on this device, so opening one you've opened before costs no download at all - and works with no signal. */

import { accountEpoch, stillCurrent } from "@/lib/account";
import { PIN_BUDGET, pinnedKeys } from "@/lib/offlinePins";

const CACHE = "acadkit-files-v1";
const INDEX = "acadkit:file-cache";
/** What unpinned files may take before the least recently opened go. Pins have their own budget (src/lib/offlinePins.ts). */
export const CAP_BYTES = 400 * 1024 * 1024;

export interface CacheEntry {
  size: number;
  /** Last opened, ms since epoch. */
  used: number;
}
export type CacheIndex = Record<string, CacheEntry>;

/** Keys to drop so the unpinned files fit `cap`: least recently opened first. Pinned files never go. */
export function evictionPlan(index: CacheIndex, cap = CAP_BYTES, pinned: ReadonlySet<string> = new Set()): string[] {
  const loose = Object.entries(index).filter(([key]) => !pinned.has(key));
  let total = loose.reduce((s, [, e]) => s + e.size, 0);
  const out: string[] = [];
  for (const [key, e] of loose.sort((a, b) => a[1].used - b[1].used)) {
    if (total <= cap) break;
    out.push(key);
    total -= e.size;
  }
  return out;
}

function readIndex(): CacheIndex {
  try {
    return JSON.parse(localStorage.getItem(INDEX) ?? "{}") as CacheIndex;
  } catch {
    return {};
  }
}
function writeIndex(index: CacheIndex) {
  try {
    localStorage.setItem(INDEX, JSON.stringify(index));
  } catch {
    // Storage full or disabled: the cache still works, it just can't evict well.
  }
}

/** A same-origin URL the cache files a key under. Never fetched from the network. */
const urlFor = (key: string) => `/__study-file/${encodeURIComponent(key)}`;

function available(): boolean {
  return typeof caches !== "undefined";
}

/** The cached copy of `key`, or null. */
export async function cachedFile(key: string): Promise<Blob | null> {
  if (!available()) return null;
  try {
    const hit = await (await caches.open(CACHE)).match(urlFor(key));
    if (!hit) return null;
    const blob = await hit.blob();
    const index = readIndex();
    index[key] = { size: blob.size, used: Date.now() };
    writeIndex(index);
    return blob;
  } catch {
    return null;
  }
}

/** Whether `key` is on this device, without reading it or marking it opened. */
export async function isCached(key: string): Promise<boolean> {
  if (!available()) return false;
  try {
    return !!(await (await caches.open(CACHE)).match(urlFor(key)));
  } catch {
    return false;
  }
}

/**
 * Keep `blob` under `key`, then trim the cache to size. Never throws.
 * Writes nothing for an account that has signed out since `epoch`
 * (src/lib/account.ts), so a slow download can't refill a cleared cache.
 */
export async function storeFile(key: string, blob: Blob, epoch = accountEpoch()): Promise<void> {
  const pinned = pinnedKeys();
  // One unpinned file may take a quarter of the cap; a pinned one, what its pin was allowed.
  if (!available() || blob.size > (pinned.has(key) ? PIN_BUDGET : CAP_BYTES / 4) || !stillCurrent(epoch)) return;
  try {
    const cache = await caches.open(CACHE);
    if (!stillCurrent(epoch)) return;
    await cache.put(urlFor(key), new Response(blob, { headers: { "content-type": blob.type || "application/octet-stream" } }));
    // Signed out while that was writing: the clear may have run first, so take the copy back out.
    if (!stillCurrent(epoch)) {
      await (await caches.open(CACHE)).delete(urlFor(key));
      return;
    }
    const index = readIndex();
    index[key] = { size: blob.size, used: Date.now() };
    for (const gone of evictionPlan(index, CAP_BYTES, pinned)) {
      await cache.delete(urlFor(gone));
      delete index[gone];
    }
    writeIndex(index);
  } catch {
    // Quota, private mode: opening still works, just not from disk next time.
  }
}

/** Drop every cached file (sign-out). */
export async function clearFileCache(): Promise<void> {
  try {
    localStorage.removeItem(INDEX);
  } catch {
    // ignore
  }
  if (available()) await caches.delete(CACHE).catch(() => false);
}
