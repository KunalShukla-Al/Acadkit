import { downloadStudyKey } from "@/api/studyFiles";
import { accountEpoch, stillCurrent } from "@/lib/account";
import { dropFiles, sha256, storeFile, verifyCached } from "@/lib/fileCache";
import { addPins, currentPins, followManifest, removePins, roomLeft, setPinState, writePins } from "@/lib/offlinePins";
import type { StudyFile } from "@/lib/studyFiles";

/**
 * Offline pins, carried out: each queued pin is downloaded in turn, kept in the file cache, and
 * marked ready only once the copy there checks out (its SHA-256 is that of the bytes that came
 * down). The rules are in src/lib/offlinePins.ts.
 */

export type PinResult = { ok: true } | { ok: false; need: number; left: number };

/**
 * What the browser says this device can still take, from its last estimate. Infinity until it
 * answers, and where it can't: then a download that doesn't fit fails with why.
 */
let room = Infinity;

/** Ask the browser again: when the app starts, and after each round of downloads. */
export async function measureRoom(): Promise<void> {
  let next = Infinity;
  try {
    const { quota, usage } = await navigator.storage.estimate();
    if (quota !== undefined) next = Math.max(0, quota - (usage ?? 0));
  } catch {
    // No estimate in this browser.
  }
  room = next;
}
void measureRoom();

/**
 * Pin files, a course's at once, and start keeping them. All or none: refused, with the numbers,
 * when they don't fit the room this device has left.
 *
 * A pin also asks the browser to keep the site's storage when the device runs short, so iOS
 * doesn't clear pinned files to make space.
 */
export function pinFiles(files: StudyFile[]): PinResult {
  const res = addPins(currentPins(), files, Date.now(), room);
  if (!res.ok) return res;
  writePins(res.pins);
  void navigator.storage?.persist?.()?.catch(() => {});
  void keepPins();
  return { ok: true };
}

export const pinFile = (file: StudyFile) => pinFiles([file]);

/**
 * Auto-download, at each manifest: keep every file in the folder offline, so each one the Mac
 * syncs downloads as soon as the app sees it. When they don't all fit the room left, as many as
 * do, in folder order; the rest wait for the next sync. With Data Saver on it waits too.
 */
export function autoKeep(files: StudyFile[]) {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const pins = currentPins();
  const missing = files.filter((f) => !pins[f.path]);
  if (!missing.length || pinFiles(missing).ok) return;
  let left = roomLeft(pins, room);
  const fit: StudyFile[] = [];
  for (const f of missing) {
    if (f.size > left) continue;
    fit.push(f);
    left -= f.size;
  }
  if (fit.length) pinFiles(fit);
}

/** Try failed pins again. */
export function retryPins(paths: string[]) {
  let pins = currentPins();
  for (const path of paths) if (pins[path]?.state === "failed") pins = setPinState(pins, path, "queued");
  if (pins === currentPins()) return;
  writePins(pins);
  void keepPins();
}

export const retryPin = (path: string) => retryPins([path]);

/**
 * Unpin files and drop the copies only they kept: a copy another pin shares stays, and so does
 * every file cached by opening it. The bytes freed, for the line that says so.
 */
export async function unpinFiles(paths: string[]): Promise<number> {
  const before = currentPins();
  const { pins, freed } = removePins(before, paths);
  if (Object.keys(pins).length === Object.keys(before).length) return 0;
  if (!writePins(pins)) return 0;
  const sizes = new Map(paths.map((p) => before[p]).filter(Boolean).map((p) => [p.key, p.size]));
  await dropFiles(freed);
  return freed.reduce((s, key) => s + (sizes.get(key) ?? 0), 0);
}

/** Bring the pins up to date with a new manifest, and drop the copies that no pin needs now. */
export async function followFiles(files: StudyFile[], epoch = accountEpoch()): Promise<void> {
  const before = currentPins();
  const { pins, freed } = followManifest(before, files);
  if (!freed.length && Object.keys(pins).length === Object.keys(before).length && Object.entries(pins).every(([p, pin]) => pin === before[p])) return;
  if (!writePins(pins, epoch)) return;
  await dropFiles(freed);
}

/** Why a pin failed, in words for its row. */
export const PIN_FAILED = {
  offline: "You're offline. Try again once you're back online.",
  download: "Couldn't download it. Try again.",
  room: "There wasn't room to keep it on this device.",
  mismatch: "The copy on this device didn't match the original. Try again.",
} as const;

const NETWORK: string[] = [PIN_FAILED.offline, PIN_FAILED.download];

/**
 * Online again, or the app opened again: try once more the pins that failed for want of a
 * connection. A pin that failed for room or a bad copy waits for its own Try again.
 */
export function retryOffline() {
  if (!navigator.onLine) return;
  const pins = currentPins();
  retryPins(Object.keys(pins).filter((path) => NETWORK.includes(pins[path].error ?? "")));
}

/** One pin's copy: already here and whole, or downloaded, kept and checked. */
async function keepCopy(key: string, epoch: number): Promise<{ ok: true; size: number } | { ok: false; error: string }> {
  const here = await verifyCached(key);
  if (here.ok) return here;
  if (!navigator.onLine) return { ok: false, error: PIN_FAILED.offline };
  let blob: Blob;
  try {
    blob = await downloadStudyKey(key);
  } catch {
    return { ok: false, error: navigator.onLine ? PIN_FAILED.download : PIN_FAILED.offline };
  }
  await storeFile(key, blob, epoch);
  // Checked against what came down, not the key's hash: a big PDF goes up shrunk under its
  // original's key (scripts/lib/shrink.mjs), so its bytes never hash to the key.
  const kept = await verifyCached(key, { sha: await sha256(blob) });
  if (kept.ok) return kept;
  return { ok: false, error: kept.why === "missing" ? PIN_FAILED.room : PIN_FAILED.mismatch };
}

let running = false;

/** Keep every queued pin, one at a time. A sign-out part-way stops the run before its next write. */
export async function keepPins(): Promise<void> {
  if (running) return;
  running = true;
  const epoch = accountEpoch();
  try {
    for (;;) {
      if (!stillCurrent(epoch)) return;
      const next = Object.entries(currentPins()).find(([, pin]) => pin.state === "queued");
      if (!next) return;
      const [path, { key }] = next;
      if (!writePins(setPinState(currentPins(), path, "downloading"), epoch)) return;
      const copy = await keepCopy(key, epoch);
      // Unpinned meanwhile, or a newer copy queued in its place: that one is next.
      if (currentPins()[path]?.key !== key) continue;
      const done = copy.ok ? setPinState(currentPins(), path, "ready", { size: copy.size }) : setPinState(currentPins(), path, "failed", { error: copy.error });
      if (!writePins(done, epoch)) return;
    }
  } finally {
    running = false;
    void measureRoom();
  }
}
