/**
 * The tracker's entries sealed with the lock's passkey. Face ID or Touch ID
 * gives the app a secret only that passkey can produce (WebAuthn's PRF
 * extension, one input per purpose). A key is derived from it, and the
 * entries are kept as AES-GCM ciphertext. Without the passkey, nothing on
 * the device reads them.
 */

const utf8 = (s: string) => new TextEncoder().encode(s);

/** What the passkey is asked to turn into a secret: one for the entries on this device, one for backups. */
export const SALTS = {
  data: utf8("acadkit tracker data v1"),
  backup: utf8("acadkit tracker backup v1"),
} as const;

export type SealPurpose = keyof typeof SALTS;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** An AES-GCM key from the passkey's secret, bound to its purpose; it can't be exported. */
export async function sealKey(secret: BufferSource, purpose: SealPurpose): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: utf8(`acadkit tracker ${purpose}`) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/** Sealed text: the nonce and the ciphertext, base64. */
export interface Envelope {
  iv: string;
  ct: string;
}

/** Text sealed under `key`, with a fresh nonce each time. */
export async function seal(key: CryptoKey, text: string): Promise<Envelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, utf8(text)));
  return { iv: b64(iv), ct: b64(ct) };
}

/** The text back. Throws when the key is wrong or a byte was changed. */
export async function unseal(key: CryptoKey, { iv, ct }: Envelope): Promise<string> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, key, unb64(ct));
  return new TextDecoder().decode(plain);
}

/** An envelope read from storage or a file, or null when `v` isn't one. */
export function envelopeOf(v: unknown): Envelope | null {
  if (typeof v !== "object" || v === null) return null;
  const { iv, ct } = v as Partial<Envelope>;
  return typeof iv === "string" && typeof ct === "string" ? { iv, ct } : null;
}
