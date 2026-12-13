import { afterEach, describe, expect, it, vi } from "vitest";
import { canLock, makeLock, shouldRelock, unlock, unlockOnce } from "./trackerLock";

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
    const { create } = device({ create: async () => ({ rawId: new Uint8Array([251, 255, 1]).buffer }) });
    expect(await makeLock()).toEqual({ credentialId: "-_8B" });
    const { publicKey } = create.mock.calls[0][0];
    expect(publicKey?.authenticatorSelection).toMatchObject({ authenticatorAttachment: "platform", userVerification: "required" });
  });

  it("sets no lock when the prompt is cancelled", async () => {
    device({ create: async () => Promise.reject(new DOMException("cancelled", "NotAllowedError")) });
    expect(await makeLock()).toBeNull();
  });

  it("opens only when the device checked a face or fingerprint with that passkey", async () => {
    const { get } = device({ get: async () => ({ response: { authenticatorData: authData(0x05) } }) });
    expect(await unlock({ credentialId: "-_8B" })).toBe(true);
    const { publicKey } = get.mock.calls[0][0];
    expect([...(publicKey?.allowCredentials?.[0].id as Uint8Array)]).toEqual([251, 255, 1]);
    expect(publicKey?.userVerification).toBe("required");

    // Present but not verified (flag 0x01 only), or cancelled: stays shut.
    device({ get: async () => ({ response: { authenticatorData: authData(0x01) } }) });
    expect(await unlock({ credentialId: "-_8B" })).toBe(false);
    device({ get: async () => Promise.reject(new DOMException("cancelled", "NotAllowedError")) });
    expect(await unlock({ credentialId: "-_8B" })).toBe(false);
  });

  it("asks once at a time: the tap's ask and the lock screen's share one answer", async () => {
    let answer: (value: unknown) => void = () => {};
    const { get } = device({ get: () => new Promise((resolve) => (answer = resolve)) });
    const lock = { credentialId: "-_8B" };
    const fromTap = unlockOnce(lock);
    const fromScreen = unlockOnce(lock);
    expect(get).toHaveBeenCalledTimes(1);
    answer({ response: { authenticatorData: authData(0x05) } });
    expect(await Promise.all([fromTap, fromScreen])).toEqual([true, true]);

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
