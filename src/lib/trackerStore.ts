/**
 * Where the tracker keeps its entries: an IndexedDB database of its own on
 * this device. Nothing here reaches Supabase, the query cache or the Mac,
 * and signing out or resetting the account leaves it alone.
 */
import { useEffect, useSyncExternalStore } from "react";
import { offlineStore, openIdb, type AsyncStore } from "@/lib/offlineStore";
import { emptyData, readData, type TrackerData } from "@/lib/tracker";
import type { DeviceLock } from "@/lib/trackerLock";

const DATA_KEY = "tracker";
const LOCK_KEY = "tracker-lock";

export interface TrackerState {
  ready: boolean;
  data: TrackerData;
  lock: DeviceLock | null;
}

export interface TrackerStore {
  /** Reads what's saved, once; later calls return the same promise. */
  load(): Promise<void>;
  get(): TrackerState;
  subscribe(listener: () => void): () => void;
  /** Applies `change` at once and resolves when it's saved. */
  update(change: (data: TrackerData) => TrackerData): Promise<void>;
  setLock(lock: DeviceLock | null): Promise<void>;
  /** Deletes every entry and weight, and the lock with them. */
  erase(): Promise<void>;
}

function readLock(raw: string | null): DeviceLock | null {
  try {
    const lock = raw ? (JSON.parse(raw) as DeviceLock) : null;
    return lock && typeof lock.credentialId === "string" && lock.credentialId ? { credentialId: lock.credentialId } : null;
  } catch {
    return null;
  }
}

export function createTrackerStore(storage: AsyncStore): TrackerStore {
  let state: TrackerState = { ready: false, data: emptyData(), lock: null };
  let loading: Promise<void> | null = null;
  // Writes go out one after another, so the last change is the one that stays.
  let writes: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  const set = (next: Partial<TrackerState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  const write = (key: string, value: string | null) => {
    const next = writes.catch(() => {}).then(() => (value === null ? storage.removeItem(key) : storage.setItem(key, value)));
    writes = next;
    return next;
  };

  async function read(): Promise<void> {
    const [raw, lock] = await Promise.all([storage.getItem(DATA_KEY), storage.getItem(LOCK_KEY)]);
    let data = emptyData();
    if (raw) {
      try {
        data = readData(JSON.parse(raw));
      } catch {
        // Unreadable: keep a copy aside before anything is written over it.
        await storage.setItem(`${DATA_KEY}-unreadable-${Date.now()}`, raw);
      }
    }
    set({ ready: true, data, lock: readLock(lock) });
  }

  const store: TrackerStore = {
    load: () => (loading ??= read()),
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(change) {
      // Applied straight away once loaded, so a typed field never lags its input.
      if (!state.ready) return store.load().then(() => store.update(change));
      set({ data: change(state.data) });
      keepOnDevice();
      return write(DATA_KEY, JSON.stringify(state.data)).then(() => {});
    },
    async setLock(lock) {
      await store.load();
      set({ lock });
      await write(LOCK_KEY, lock && JSON.stringify(lock));
    },
    async erase() {
      await store.load();
      set({ data: emptyData(), lock: null });
      await Promise.all([write(DATA_KEY, null), write(LOCK_KEY, null)]);
    },
  };
  return store;
}

/** Asks the browser not to clear the app's storage when space runs low; once is enough. */
let asked = false;
function keepOnDevice() {
  if (asked || typeof navigator === "undefined") return;
  asked = true;
  void navigator.storage?.persist?.().catch(() => {});
}

let shared: TrackerStore | null = null;

export function trackerStore(): TrackerStore {
  return (shared ??= createTrackerStore(offlineStore(() => openIdb("acadkit-tracker"))));
}

/** The tracker's saved state, read on first use. */
export function useTracker(): TrackerState {
  const store = trackerStore();
  const state = useSyncExternalStore(store.subscribe, store.get);
  useEffect(() => void store.load(), [store]);
  return state;
}
