import { accountEpoch, stillCurrent } from "@/lib/account";
import { getStoredPin } from "@/lib/pin";
import type { StudyFile } from "@/lib/studyFiles";
import { shownFile } from "@/lib/viewer";

/**
 * Offline pins: files I've asked to keep on this device, so they open with no signal. A pin is the
 * intent, kept until I remove it; the file cache (src/lib/fileCache.ts) holds the bytes. The rules
 * (docs/offline.md):
 *
 * - A pin follows its file's path. A new version from the Mac queues the new copy; a file that
 *   leaves the folder takes its pin with it.
 * - Pinned files are never evicted to make room. The cache's cap counts only unpinned files.
 * - Pins have no cap of their own. A pin that wouldn't fit in the room the browser says this device
 *   has left is refused before anything downloads. The manifest's size counts until a file is
 *   here, then the size actually stored.
 * - Pins are the account's: saved with its PIN and read only for it, cleared at sign-out, and a
 *   write begun under an account that has since signed out is dropped.
 * - Auto-download pins what's new from the Mac: paths missing from the last manifest it looked at
 *   (`seen`, the account's like the pins). Its first look only records the folder.
 */

const KEY = "acadkit:offline-pins";
const SEEN_KEY = "acadkit:offline-seen";
/** Waiting its turn, downloading, on this device, or failed (with why). */
export type PinState = "queued" | "downloading" | "ready" | "failed";

export interface OfflinePin {
  /** The cache key of the copy the viewer opens (shownFile). */
  key: string;
  /** Bytes: the manifest's size until it's here, then what was stored. */
  size: number;
  state: PinState;
  /** Why it failed, in words for its row. */
  error?: string;
  /** When it was pinned, epoch ms. */
  at: number;
}

/** One account's pins, by path in the study folder. */
export type Pins = Record<string, OfflinePin>;

type Pinnable = Pick<StudyFile, "path" | "key" | "size" | "preview">;

/** Bytes the pins take, or will once they're all here. */
export const pinnedBytes = (pins: Pins) => Object.values(pins).reduce((s, p) => s + p.size, 0);

/** Bytes of pins not on this device yet: the browser hasn't counted them, though they'll need room. */
const comingBytes = (pins: Pins) => Object.values(pins).reduce((s, p) => (p.state === "ready" ? s : s + p.size), 0);

/** What's left for new pins: the room the browser reports, less what the pins on their way will take. */
export const roomLeft = (pins: Pins, room: number) => Math.max(0, room - comingBytes(pins));

/**
 * Pin `files`, all or none: a course that half fits isn't pinned by halves. Files already pinned
 * keep their pin; the rest are queued. Refused with what they need and what's left.
 */
export function addPins(
  pins: Pins,
  files: Pinnable[],
  now = Date.now(),
  room = Infinity
): { ok: true; pins: Pins } | { ok: false; need: number; left: number } {
  const fresh = files.filter((f, i) => !pins[f.path] && files.findIndex((g) => g.path === f.path) === i);
  const need = fresh.reduce((s, f) => s + f.size, 0);
  const left = roomLeft(pins, room);
  if (need > left) return { ok: false, need, left };
  const next = { ...pins };
  for (const f of fresh) next[f.path] = { key: shownFile(f).key, size: f.size, state: "queued", at: now };
  return { ok: true, pins: next };
}

/** Where a batch of files (a course) stands: none pinned, some, on their way, all ready, or any failed. */
export interface BatchStatus {
  state: "none" | "some" | "keeping" | "ready" | "failed";
  total: number;
  pinned: number;
  ready: number;
  /** The paths whose pin failed. */
  failed: string[];
  /** What pinning the rest would take. */
  rest: number;
}

/**
 * A batch's state, worst first: still downloading, then any failure, then any file not pinned.
 * Ready only when every file in it is.
 */
export function batchStatus(pins: Pins, files: Pick<StudyFile, "path" | "size">[]): BatchStatus {
  const mine = files.map((f) => pins[f.path]);
  const failed = files.filter((_, i) => mine[i]?.state === "failed").map((f) => f.path);
  const pinned = mine.filter(Boolean).length;
  const ready = mine.filter((p) => p?.state === "ready").length;
  const keeping = mine.some((p) => p?.state === "queued" || p?.state === "downloading");
  const rest = files.reduce((s, f, i) => s + (mine[i] ? 0 : f.size), 0);
  const state = pinned === 0 ? "none" : keeping ? "keeping" : failed.length ? "failed" : pinned < files.length ? "some" : "ready";
  return { state, total: files.length, pinned, ready, failed, rest };
}

/** Cache keys no pin in `pins` uses any more, out of `keys`. */
const unused = (pins: Pins, keys: string[]) => {
  const kept = new Set(Object.values(pins).map((p) => p.key));
  return [...new Set(keys)].filter((k) => !kept.has(k));
};

/** Remove the pins on `paths`, and the cache keys that frees (none another pin still uses). */
export function removePins(pins: Pins, paths: string[]): { pins: Pins; freed: string[] } {
  const next = { ...pins };
  const gone: string[] = [];
  for (const path of paths) {
    if (!next[path]) continue;
    gone.push(next[path].key);
    delete next[path];
  }
  return { pins: next, freed: unused(next, gone) };
}

/**
 * Bring pins up to date with the manifest: a file with a new copy goes back to queued for it, one
 * that has left the folder loses its pin. `freed` are the cache keys of copies nothing pins now.
 */
export function followManifest(pins: Pins, files: Pinnable[]): { pins: Pins; freed: string[] } {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const next: Pins = {};
  const old: string[] = [];
  for (const [path, pin] of Object.entries(pins)) {
    const file = byPath.get(path);
    if (!file) {
      old.push(pin.key);
      continue;
    }
    const key = shownFile(file).key;
    if (key === pin.key) {
      next[path] = pin;
      continue;
    }
    old.push(pin.key);
    next[path] = { key, size: file.size, state: "queued", at: pin.at };
  }
  return { pins: next, freed: unused(next, old) };
}

/**
 * A pin's next state. Ready records the size stored; failed records why. A download cut off (the
 * app closed part-way) reads as queued again when the pins are next loaded.
 */
export function setPinState(pins: Pins, path: string, state: PinState, detail: { size?: number; error?: string } = {}): Pins {
  const pin = pins[path];
  if (!pin) return pins;
  const next: OfflinePin = { key: pin.key, size: detail.size ?? pin.size, state, at: pin.at };
  if (state === "failed") next.error = detail.error ?? "Couldn't download it";
  return { ...pins, [path]: next };
}

// The pins as the app shows them: read once per account, then kept in step with each write.
let snapshot: { account: string | null; pins: Pins } | null = null;
const listeners = new Set<() => void>();
const changed = (next: typeof snapshot) => {
  snapshot = next;
  for (const fn of listeners) fn();
};

/** This account's pins now, for useSyncExternalStore: the same object until they change. */
export function currentPins(): Pins {
  const account = getStoredPin();
  if (snapshot?.account !== account) snapshot = { account, pins: readPins(account) };
  return snapshot.pins;
}

export function subscribePins(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** This account's pins as saved (none for another account, or signed out). */
export function readPins(account = getStoredPin()): Pins {
  if (!account) return {};
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { account: string; pins: Pins } | null;
    if (saved?.account !== account) return {};
    const pins: Pins = {};
    for (const [path, pin] of Object.entries(saved.pins)) pins[path] = pin.state === "downloading" ? { ...pin, state: "queued" } : pin;
    return pins;
  } catch {
    return {};
  }
}

/**
 * Save the pins for the account signed in now. Nothing is written for an account that has signed
 * out since `epoch` (src/lib/account.ts), so a slow download can't bring its pins back.
 */
export function writePins(pins: Pins, epoch = accountEpoch(), account = getStoredPin()): boolean {
  if (!account || !stillCurrent(epoch)) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify({ account, pins }));
  } catch {
    return false;
  }
  changed({ account, pins });
  return true;
}

/** Auto-download's record: the paths of the last manifest it looked at, or null before its first look. */
export function readSeen(account = getStoredPin()): Set<string> | null {
  if (!account) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "null") as { account: string; paths: string[] } | null;
    return saved?.account === account ? new Set(saved.paths) : null;
  } catch {
    return null;
  }
}

/** Save the record for the account signed in now, as writePins does. */
export function writeSeen(paths: string[], epoch = accountEpoch(), account = getStoredPin()): boolean {
  if (!account || !stillCurrent(epoch)) return false;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ account, paths }));
    return true;
  } catch {
    return false;
  }
}

/** The files new since auto-download last looked, leaving out any already pinned. */
export const newFiles = <F extends { path: string }>(seen: Set<string>, files: F[], pins: Pins) => files.filter((f) => !seen.has(f.path) && !pins[f.path]);

/** Forget auto-download's record: at sign-out, and when it's turned off, so turning it on again starts from the folder as it is then. */
export function clearSeen() {
  try {
    localStorage.removeItem(SEEN_KEY);
  } catch {
    // Storage off: nothing was saved.
  }
}

/** Forget every pin (sign-out): they were the old account's. */
export function clearPins() {
  clearSeen();
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage off: nothing was saved.
  }
  changed(null);
}

/** Cache keys the file cache must not evict. */
export const pinnedKeys = (pins = currentPins()) => new Set(Object.values(pins).map((p) => p.key));
