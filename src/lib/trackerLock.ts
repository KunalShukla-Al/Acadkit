/**
 * The tracker's optional lock: Face ID or Touch ID, through a passkey this
 * device keeps for the app (WebAuthn, platform authenticator). It closes
 * Tracker and Money both. Opening asks the device to confirm it's you;
 * nothing goes to a server, so the lock keeps them closed to someone holding
 * the unlocked phone, and the data underneath is not encrypted.
 */

import { useSyncExternalStore } from "react";

export interface DeviceLock {
  /** The passkey's id, base64url. */
  credentialId: string;
}

/** How long the app can sit in the background before the section locks again. */
export const RELOCK_AFTER_MS = 30_000;

const b64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Whether this device can check a face or fingerprint for the app (an iPhone, a Mac with Touch ID). */
export async function canLock(): Promise<boolean> {
  try {
    return (await globalThis.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.()) === true;
  } catch {
    return false;
  }
}

/** Makes the passkey; the device asks for Face ID or Touch ID. Null if that was cancelled. */
export async function makeLock(): Promise<DeviceLock | null> {
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        rp: { name: "AcadKit" },
        user: { id: random(16), name: "AcadKit tracker", displayName: "AcadKit tracker" },
        challenge: random(32),
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    return credential ? { credentialId: b64url(credential.rawId) } : null;
  } catch {
    return null;
  }
}

/**
 * Asks the device to confirm it's you with the lock's passkey. True only when
 * it did and says it checked a face or fingerprint (the UV flag), not just a tap.
 */
export async function unlock(lock: DeviceLock): Promise<boolean> {
  try {
    const credential = (await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: "public-key", id: unb64url(lock.credentialId) }],
        userVerification: "required",
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    const data = (credential?.response as AuthenticatorAssertionResponse | undefined)?.authenticatorData;
    // authenticatorData: 32 bytes of rpIdHash, then the flags; bit 2 is "user verified".
    return !!data && data.byteLength > 32 && (new Uint8Array(data)[32] & 0x04) !== 0;
  } catch {
    return false;
  }
}

let asking: Promise<boolean> | null = null;

/**
 * unlock(), one at a time: a second ask while the device is still asking
 * gets the same answer. So a tap on the way in can start the check (Safari
 * shows Face ID only from a tap) and the lock screen can wait on it.
 */
export function unlockOnce(lock: DeviceLock): Promise<boolean> {
  asking ??= unlock(lock).finally(() => {
    asking = null;
  });
  return asking;
}

/** Whether coming back after `hiddenAt` should lock the section again. */
export function shouldRelock(hiddenAt: number | null, now: number, after = RELOCK_AFTER_MS): boolean {
  return hiddenAt !== null && now - hiddenAt >= after;
}

// ---------- open or locked ----------

let unlocked = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Opens Tracker and Money, or locks them again: one unlock opens both. */
export function setUnlocked(value: boolean): void {
  if (unlocked === value) return;
  unlocked = value;
  for (const listener of listeners) listener();
}

/** Whether the lock is open right now. */
export function useUnlocked(): boolean {
  return useSyncExternalStore(subscribe, () => unlocked);
}
