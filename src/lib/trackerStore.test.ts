import { describe, expect, it } from "vitest";
import type { AsyncStore } from "./offlineStore";
import { bump, saveDay, saveWeight } from "./tracker";
import { createTrackerStore } from "./trackerStore";
import { setUnlocked } from "./trackerLock";

/** IndexedDB stand-in: a Map that outlives the stores opened on it, like the device's storage. */
function memoryStorage() {
  const map = new Map<string, string>();
  const storage: AsyncStore = {
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => void map.set(k, v),
    removeItem: async (k) => void map.delete(k),
  };
  return { map, storage };
}

describe("the tracker's store", () => {
  it("keeps entries and weights after a restart", async () => {
    const { storage } = memoryStorage();
    const first = createTrackerStore(storage);
    await first.update((d) => saveDay(d, { date: "2026-12-13", habit: 2, trigger: "bored after class" }));
    await first.update((d) => saveWeight(d, "2026-12-07", 71.8));

    const reopened = createTrackerStore(storage);
    expect(reopened.get().ready).toBe(false);
    await reopened.load();
    expect(reopened.get()).toMatchObject({
      ready: true,
      data: { days: { "2026-12-13": { habit: 2, trigger: "bored after class" } }, weights: { "2026-12-07": 71.8 } },
    });
  });

  it("shows a change at once, and saves quick taps in order", async () => {
    const { storage } = memoryStorage();
    const store = createTrackerStore(storage);
    await store.load();
    const seen: number[] = [];
    store.subscribe(() => seen.push(store.get().data.days["2026-12-13"]?.habit ?? 0));

    const taps = [1, 1, 1, -1].map((by) => store.update((d) => bump(d, "2026-12-13", "habit", by as 1 | -1)));
    expect(store.get().data.days["2026-12-13"].habit).toBe(2);
    await Promise.all(taps);

    expect(seen).toEqual([1, 2, 3, 2]);
    const reopened = createTrackerStore(storage);
    await reopened.load();
    expect(reopened.get().data.days["2026-12-13"].habit).toBe(2);
  });

  it("erases entries and the lock together", async () => {
    const { storage, map } = memoryStorage();
    const store = createTrackerStore(storage);
    await store.update((d) => saveDay(d, { date: "2026-12-13", habit: 1 }));
    await store.setLock({ credentialId: "AQID" });
    expect(map.size).toBe(2);

    await store.erase();
    expect(map.size).toBe(0);
    expect(store.get()).toMatchObject({ data: { days: {} }, lock: null });
  });

  it("sets aside a document it can't read instead of writing over it", async () => {
    const { storage, map } = memoryStorage();
    map.set("tracker", "{not json");
    const store = createTrackerStore(storage);
    await store.load();
    expect(store.get().data.days).toEqual({});
    expect([...map.entries()].find(([k]) => k.startsWith("tracker-unreadable-"))?.[1]).toBe("{not json");
  });
});

describe("the tracker's sealed entries", () => {
  const secret = new Uint8Array(32).fill(7);
  const wrong = new Uint8Array(32).fill(8);
  const lock = { credentialId: "-_8B" };

  async function sealedStore() {
    const { map, storage } = memoryStorage();
    const store = createTrackerStore(storage);
    await store.update((d) => saveDay(d, { date: "2026-12-13", habit: 2, trigger: "bored after class" }));
    await store.setLock(lock);
    await store.open(secret);
    return { map, storage, store };
  }

  it("seals the entries under the passkey's secret, read back before the open copy goes", async () => {
    const { map, store } = await sealedStore();
    expect(map.has("tracker")).toBe(false);
    expect(JSON.parse(map.get("tracker-sealed")!)).toEqual({ iv: expect.any(String), ct: expect.any(String) });
    expect(map.get("tracker-sealed")).not.toContain("bored");
    expect(store.get()).toMatchObject({ sealed: false, lock: { credentialId: "-_8B", encrypts: true } });
    expect(store.get().data.days["2026-12-13"].habit).toBe(2);
  });

  it("starts sealed after a restart, refuses writes, and opens only with that secret", async () => {
    const { storage } = await sealedStore();
    const reopened = createTrackerStore(storage);
    await reopened.load();
    expect(reopened.get()).toMatchObject({ ready: true, sealed: true, data: { days: {} } });
    await expect(reopened.update((d) => bump(d, "2026-12-13", "habit", 1))).rejects.toThrow("locked");

    await expect(reopened.open(wrong)).rejects.toThrow();
    expect(reopened.get().sealed).toBe(true);

    await reopened.open(secret);
    expect(reopened.get().sealed).toBe(false);
    expect(reopened.get().data.days["2026-12-13"]).toMatchObject({ habit: 2, trigger: "bored after class" });
  });

  it("keeps every write sealed while open, and drops the entries from memory on closing", async () => {
    const { map, store } = await sealedStore();
    await store.update((d) => bump(d, "2026-12-13", "habit", 1));
    expect(map.has("tracker")).toBe(false);
    expect(map.get("tracker-sealed")).not.toContain("habit");

    store.close();
    expect(store.get()).toMatchObject({ sealed: true, data: { days: {} } });
    await store.open(secret);
    expect(store.get().data.days["2026-12-13"].habit).toBe(3);
  });

  it("closes when the lock locks again", async () => {
    const { store } = await sealedStore();
    setUnlocked(true);
    setUnlocked(false);
    expect(store.get().sealed).toBe(true);
  });

  it("unseals the entries when the lock is turned off", async () => {
    const { map, store } = await sealedStore();
    await store.setLock(null);
    expect(map.has("tracker-sealed")).toBe(false);
    expect(JSON.parse(map.get("tracker")!).days["2026-12-13"].habit).toBe(2);
    expect(store.get()).toMatchObject({ sealed: false, lock: null });
  });

  it("erasing takes the sealed copy too", async () => {
    const { map, store } = await sealedStore();
    await store.erase();
    expect([...map.keys()]).toEqual([]);
  });
});
