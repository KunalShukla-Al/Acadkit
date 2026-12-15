/**
 * A tracker backup only the lock's passkey opens: every entry, weight and
 * limit sealed under the passkey's backup secret (trackerSeal.ts), with the
 * passkey's id so a restore knows which one to ask for. A synced passkey
 * opens it on any device that has the passkey.
 */
import { readData, type TrackerData } from "@/lib/tracker";
import { envelopeOf, seal, sealKey, unseal, type Envelope } from "@/lib/trackerSeal";

const KIND = "acadkit-tracker-backup";

export interface Backup extends Envelope {
  kind: typeof KIND;
  v: 1;
  /** The passkey that opens it, base64url. */
  credentialId: string;
  /** The day it was made, YYYY-MM-DD. */
  savedOn: string;
}

export const backupName = (savedOn: string) => `tracker-backup-${savedOn}.json`;

/** The entries sealed as a backup file. */
export async function makeBackup(secret: BufferSource, credentialId: string, data: TrackerData, savedOn: string): Promise<Blob> {
  const envelope = await seal(await sealKey(secret, "backup"), JSON.stringify(data));
  const backup: Backup = { kind: KIND, v: 1, credentialId, savedOn, ...envelope };
  return new Blob([JSON.stringify(backup)], { type: "application/json" });
}

/** A backup file's contents, or null when it isn't one. */
export function readBackup(text: string): Backup | null {
  try {
    const v = JSON.parse(text) as Partial<Backup>;
    const envelope = envelopeOf(v);
    if (v.kind !== KIND || v.v !== 1 || !envelope) return null;
    if (typeof v.credentialId !== "string" || !v.credentialId || typeof v.savedOn !== "string") return null;
    return { kind: KIND, v: 1, credentialId: v.credentialId, savedOn: v.savedOn, ...envelope };
  } catch {
    return null;
  }
}

/** The entries back. Throws when the secret isn't the backup's passkey's, or the file was changed. */
export async function openBackup(secret: BufferSource, backup: Backup): Promise<TrackerData> {
  return readData(JSON.parse(await unseal(await sealKey(secret, "backup"), backup)));
}
