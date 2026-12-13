import { describe, expect, it } from "vitest";
import { checkPin, makeLock, shouldRelock, validPin } from "./trackerLock";

describe("the tracker's PIN", () => {
  it("opens with the right PIN only, and never stores the PIN itself", async () => {
    const lock = await makeLock("4821", 1000);
    expect(await checkPin(lock, "4821")).toBe(true);
    expect(await checkPin(lock, "4822")).toBe(false);
    expect(JSON.stringify(lock)).not.toContain("4821");
  });

  it("salts each lock, so the same PIN hashes differently", async () => {
    const [a, b] = await Promise.all([makeLock("4821", 1000), makeLock("4821", 1000)]);
    expect(a.hash).not.toBe(b.hash);
  });

  it("takes 4 to 8 digits", () => {
    expect(["4821", "48210000"].every(validPin)).toBe(true);
    expect(["482", "482100001", "48a1", ""].some(validPin)).toBe(false);
  });

  it("locks again after 30 seconds away", () => {
    expect(shouldRelock(null, 100_000)).toBe(false);
    expect(shouldRelock(100_000, 129_999)).toBe(false);
    expect(shouldRelock(100_000, 130_000)).toBe(true);
  });
});
