import { describe, expect, it } from "vitest";
import type { AsyncStore } from "./offlineStore";
import { bump, saveDay, saveWeight } from "./tracker";
import { createTrackerStore } from "./trackerStore";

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

  it("erases entries and the PIN together", async () => {
    const { storage, map } = memoryStorage();
    const store = createTrackerStore(storage);
    await store.update((d) => saveDay(d, { date: "2026-12-13", habit: 1 }));
    await store.setLock({ salt: "00", hash: "11", iterations: 1 });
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
