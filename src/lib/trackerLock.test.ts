import { afterEach, describe, expect, it, vi } from "vitest";
import { canLock, makeLock, shouldRelock, unlock, unlockOnce } from "./trackerLock";
import { SALTS } from "./trackerSeal";

/** authenticatorData: 32 bytes of rpIdHash, the flags byte, then a 4-byte counter. */
const authData = (flags: number) => {
  const bytes = new Uint8Array(37);
  bytes[32] = flags;
  return bytes.buffer;
};

function device({ create, get }: { create?: () => Promise<unknown>; get?: () => Promise<unknown> }) {
  const credentials = {
    create: vi.fn<(options: CredentialCreationOptions) => Promise<unknown>>(create ?? (async () => null)),
    get: vi.fn<(options: CredentialRequestOptions) => Promise<unknown>>(get ?? (async () => null)),
  };
  vi.stubGlobal("navigator", { credentials });
  return credentials;
}

afterEach(() => vi.unstubAllGlobals());

describe("the tracker's Face ID / Touch ID lock", () => {
  it("is offered only where the device can check a face or fingerprint", async () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    expect(await canLock()).toBe(false);
    vi.stubGlobal("PublicKeyCredential", { isUserVerifyingPlatformAuthenticatorAvailable: async () => true });
    expect(await canLock()).toBe(true);
    vi.stubGlobal("PublicKeyCredential", { isUserVerifyingPlatformAuthenticatorAvailable: async () => Promise.reject(new Error("no")) });
    expect(await canLock()).toBe(false);
  });

  it("makes a passkey on this device that needs a face or fingerprint, and keeps only its id", async () => {
    const secret = new Uint8Array(32).fill(7).buffer;
    const made = (prf?: ArrayBuffer) => async () => ({
      rawId: new Uint8Array([251, 255, 1]).buffer,
      getClientExtensionResults: () => (prf ? { prf: { enabled: true, results: { first: prf } } } : { prf: { enabled: true } }),
    });
    const { create } = device({ create: made(secret) });
    expect(await makeLock()).toEqual({ lock: { credentialId: "-_8B" }, secret });
    const { publicKey } = create.mock.calls[0][0];
    expect(publicKey?.authenticatorSelection).toMatchObject({ authenticatorAttachment: "platform", userVerification: "required" });
    expect(publicKey?.extensions?.prf?.eval?.first).toEqual(SALTS.data);

    // A device that gives the secret only on an unlock.
    device({ create: made() });
    expect(await makeLock()).toEqual({ lock: { credentialId: "-_8B" }, secret: null });
  });

  it("sets no lock when the prompt is cancelled", async () => {
    device({ create: async () => Promise.reject(new DOMException("cancelled", "NotAllowedError")) });
    expect(await makeLock()).toBeNull();
  });

  it("opens only when the device checked a face or fingerprint with that passkey, and brings its secret", async () => {
    const secret = new Uint8Array(32).fill(7).buffer;
    const answer = (flags: number, prf?: ArrayBuffer) => async () => ({
      response: { authenticatorData: authData(flags) },
      getClientExtensionResults: () => (prf ? { prf: { results: { first: prf } } } : {}),
    });
    const { get } = device({ get: answer(0x05, secret) });
    expect(await unlock({ credentialId: "-_8B" })).toEqual({ verified: true, secret });
    const { publicKey } = get.mock.calls[0][0];
    expect([...(publicKey?.allowCredentials?.[0].id as Uint8Array)]).toEqual([251, 255, 1]);
    expect(publicKey?.userVerification).toBe("required");
    expect(publicKey?.extensions?.prf?.eval?.first).toEqual(SALTS.data);

    // A backup asks for the other secret.
    const backup = device({ get: answer(0x05, secret) });
    await unlock({ credentialId: "-_8B" }, "backup");
    expect(backup.get.mock.calls[0][0].publicKey?.extensions?.prf?.eval?.first).toEqual(SALTS.backup);

    // A passkey that makes no secret still opens; the lock then closes the screen only.
    device({ get: answer(0x05) });
    expect(await unlock({ credentialId: "-_8B" })).toEqual({ verified: true, secret: null });

    // Present but not verified (flag 0x01 only), or cancelled: stays shut, with no secret.
    device({ get: answer(0x01, secret) });
    expect(await unlock({ credentialId: "-_8B" })).toEqual({ verified: false, secret: null });
    device({ get: async () => Promise.reject(new DOMException("cancelled", "NotAllowedError")) });
    expect(await unlock({ credentialId: "-_8B" })).toEqual({ verified: false, secret: null });
  });

  it("asks once at a time: the tap's ask and the lock screen's share one answer", async () => {
    let answer: (value: unknown) => void = () => {};
    const { get } = device({ get: () => new Promise((resolve) => (answer = resolve)) });
    const lock = { credentialId: "-_8B" };
    const fromTap = unlockOnce(lock);
    const fromScreen = unlockOnce(lock);
    expect(get).toHaveBeenCalledTimes(1);
    answer({ response: { authenticatorData: authData(0x05) }, getClientExtensionResults: () => ({}) });
    expect((await Promise.all([fromTap, fromScreen])).map((u) => u.verified)).toEqual([true, true]);

    // Once answered, the next ask is a new one.
    void unlockOnce(lock);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("locks again after 30 seconds away", () => {
    expect(shouldRelock(null, 100_000)).toBe(false);
    expect(shouldRelock(100_000, 129_999)).toBe(false);
    expect(shouldRelock(100_000, 130_000)).toBe(true);
  });
});
