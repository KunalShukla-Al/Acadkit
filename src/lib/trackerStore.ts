/**
 * Where the tracker keeps its entries: an IndexedDB database of its own on
 * this device. Nothing here reaches Supabase, the query cache or the Mac,
 * and signing out or resetting the account leaves it alone. With the lock
 * on, the entries are sealed with its passkey (trackerSeal.ts): they open
 * with Face ID or Touch ID and are dropped from memory when it locks again.
 */
import { useEffect, useSyncExternalStore } from "react";
import { offlineStore, openIdb, type AsyncStore } from "@/lib/offlineStore";
import { emptyData, readData, type TrackerData } from "@/lib/tracker";
import { onRelock, type DeviceLock } from "@/lib/trackerLock";
import { envelopeOf, seal, sealKey, unseal } from "@/lib/trackerSeal";

const DATA_KEY = "tracker";
const SEALED_KEY = "tracker-sealed";
const LOCK_KEY = "tracker-lock";

export interface TrackerState {
  ready: boolean;
  /** The entries on this device are sealed and not open: `data` is empty until the passkey opens them. */
  sealed: boolean;
  data: TrackerData;
  lock: DeviceLock | null;
}

export interface TrackerStore {
  /** Reads what's saved, once; later calls return the same promise. */
  load(): Promise<void>;
  get(): TrackerState;
  subscribe(listener: () => void): () => void;
  /** Applies `change` at once and resolves when it's saved. Refused while the entries are sealed. */
  update(change: (data: TrackerData) => TrackerData): Promise<void>;
  /**
   * Opens sealed entries with the passkey's secret, or seals open ones under it. Throws when the
   * secret doesn't open them, and leaves them as they were.
   */
  open(secret: BufferSource): Promise<void>;
  /** Drops the key and, if they're sealed, the entries from memory. */
  close(): void;
  setLock(lock: DeviceLock | null): Promise<void>;
  /** Puts `data` in place of every entry, sealed if the entries are. */
  replace(data: TrackerData): Promise<void>;
  /** Deletes every entry and weight, and the lock with them. */
  erase(): Promise<void>;
}

function readLock(raw: string | null): DeviceLock | null {
  try {
    const lock = raw ? (JSON.parse(raw) as DeviceLock) : null;
    if (!lock || typeof lock.credentialId !== "string" || !lock.credentialId) return null;
    return typeof lock.encrypts === "boolean" ? { credentialId: lock.credentialId, encrypts: lock.encrypts } : { credentialId: lock.credentialId };
  } catch {
    return null;
  }
}

export function createTrackerStore(storage: AsyncStore): TrackerStore {
  let state: TrackerState = { ready: false, sealed: false, data: emptyData(), lock: null };
  let loading: Promise<void> | null = null;
  // Set while the entries are open under the lock: every write is sealed with it.
  let key: CryptoKey | null = null;
  // Writes go out one after another, so the last change is the one that stays.
  let writes: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  const set = (next: Partial<TrackerState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  /** A value that takes time to make (a seal) comes as a function run in the queue, so writes still land in order. */
  const write = (name: string, value: string | null | (() => Promise<string>)) => {
    const next = writes
      .catch(() => {})
      .then(async () => {
        const v = typeof value === "function" ? await value() : value;
        return v === null ? storage.removeItem(name) : storage.setItem(name, v);
      });
    writes = next;
    return next;
  };

  /** The entries as saved: sealed under the key when there is one, else as they are. */
  const save = () => {
    const text = JSON.stringify(state.data);
    const k = key;
    return k ? write(SEALED_KEY, async () => JSON.stringify(await seal(k, text))) : write(DATA_KEY, text);
  };

  async function read(): Promise<void> {
    const [raw, sealed, lock] = await Promise.all([storage.getItem(DATA_KEY), storage.getItem(SEALED_KEY), storage.getItem(LOCK_KEY)]);
    let data = emptyData();
    if (raw && !sealed) {
      try {
        data = readData(JSON.parse(raw));
      } catch {
        // Unreadable: keep a copy aside before anything is written over it.
        await storage.setItem(`${DATA_KEY}-unreadable-${Date.now()}`, raw);
      }
    }
    set({ ready: true, sealed: !!sealed, data, lock: readLock(lock) });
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
      if (state.sealed) return Promise.reject(new Error("The tracker is locked"));
      set({ data: change(state.data) });
      keepOnDevice();
      return save().then(() => {});
    },
    async open(secret) {
      await store.load();
      const next = await sealKey(secret, "data");
      if (state.sealed) {
        const envelope = envelopeOf(JSON.parse((await storage.getItem(SEALED_KEY)) ?? "null"));
        // A secret that doesn't open them throws here, and nothing changes.
        const data = envelope ? readData(JSON.parse(await unseal(next, envelope))) : emptyData();
        key = next;
        set({ sealed: false, data });
        return;
      }
      if (key) return;
      // Open entries, sealed for the first time: written sealed and read back before the open copy goes.
      const text = JSON.stringify(state.data);
      await write(SEALED_KEY, JSON.stringify(await seal(next, text)));
      const back = envelopeOf(JSON.parse((await storage.getItem(SEALED_KEY)) ?? "null"));
      if (!back || (await unseal(next, back)) !== text) throw new Error("The sealed copy didn't read back");
      key = next;
      await write(DATA_KEY, null);
      if (state.lock && state.lock.encrypts !== true) await store.setLock({ ...state.lock, encrypts: true });
    },
    close() {
      if (!key) return;
      key = null;
      set({ sealed: true, data: emptyData() });
    },
    async setLock(lock) {
      await store.load();
      if (!lock && (key || state.sealed)) {
        // Turning the lock off unseals the entries: they can only be written open while they're open.
        if (state.sealed) throw new Error("Unlock the tracker first");
        key = null;
        await write(DATA_KEY, JSON.stringify(state.data));
        await write(SEALED_KEY, null);
      }
      set({ lock });
      await write(LOCK_KEY, lock && JSON.stringify(lock));
    },
    async replace(data) {
      await store.load();
      if (state.sealed) throw new Error("Unlock the tracker first");
      set({ data });
      await save();
    },
    async erase() {
      await store.load();
      key = null;
      set({ data: emptyData(), lock: null, sealed: false });
      await Promise.all([write(DATA_KEY, null), write(SEALED_KEY, null), write(LOCK_KEY, null)]);
    },
  };
  onRelock(() => store.close());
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
