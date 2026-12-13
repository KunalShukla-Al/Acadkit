/**
 * The tracker's optional PIN. Only a salted PBKDF2 hash is kept, so the
 * PIN itself is never stored. It keeps the section closed to someone
 * holding the unlocked phone; the entries underneath are not encrypted.
 */

export interface PinLock {
  salt: string;
  hash: string;
  iterations: number;
}

/** How long the app can sit in the background before the section locks again. */
export const RELOCK_AFTER_MS = 30_000;

const ITERATIONS = 210_000;

/** 4 to 8 digits. */
export function validPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256);
  return hex(bits);
}

export async function makeLock(pin: string, iterations = ITERATIONS): Promise<PinLock> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: await derive(pin, salt, iterations), iterations };
}

export async function checkPin(lock: PinLock, pin: string): Promise<boolean> {
  return (await derive(pin, unhex(lock.salt), lock.iterations)) === lock.hash;
}

/** Whether coming back after `hiddenAt` should lock the section again. */
export function shouldRelock(hiddenAt: number | null, now: number, after = RELOCK_AFTER_MS): boolean {
  return hiddenAt !== null && now - hiddenAt >= after;
}
