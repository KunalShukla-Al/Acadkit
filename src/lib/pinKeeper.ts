import { downloadStudyKey } from "@/api/studyFiles";
import { accountEpoch, stillCurrent } from "@/lib/account";
import { dropFiles, storeFile, verifyCached } from "@/lib/fileCache";
import { addPins, currentPins, followManifest, setPinState, writePins } from "@/lib/offlinePins";
import type { StudyFile } from "@/lib/studyFiles";

/**
 * Offline pins, carried out: each queued pin is downloaded in turn, kept in the file cache, and
 * marked ready only once the copy there checks out (its SHA-256 is the one its key names). The
 * rules are in src/lib/offlinePins.ts.
 */

export type PinResult = { ok: true } | { ok: false; need: number; left: number };

/** Pin one file and start keeping it. Refused, with the numbers, when it doesn't fit the budget. */
export function pinFile(file: StudyFile): PinResult {
  const res = addPins(currentPins(), [file]);
  if (!res.ok) return res;
  writePins(res.pins);
  void keepPins();
  return { ok: true };
}

/** Try a failed pin again. */
export function retryPin(path: string) {
  if (currentPins()[path]?.state !== "failed") return;
  writePins(setPinState(currentPins(), path, "queued"));
  void keepPins();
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
  const kept = await verifyCached(key, blob.size);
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
  }
}
