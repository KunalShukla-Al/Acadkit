// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { downloadStudyKey } from "@/api/studyFiles";
import { storeFile, verifyCached } from "@/lib/fileCache";
import { clearPins, currentPins } from "@/lib/offlinePins";
import { autoKeep, followFiles, keepPins, measureRoom, pinFile, pinFiles, PIN_FAILED, retryOffline, retryPin, retryPins, unpinFiles } from "@/lib/pinKeeper";
import { storePin } from "@/lib/pin";
import type { StudyFile } from "@/lib/studyFiles";

vi.mock("@/api/studyFiles", () => ({ downloadStudyKey: vi.fn() }));
const download = vi.mocked(downloadStudyKey);

/** CacheStorage, enough of it. `garble` stores other bytes than it's given, as a failing disk would. */
function fakeCaches({ garble = false } = {}) {
  const stores = new Map<string, Map<string, Response>>();
  return {
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name)!;
      return {
        put: async (url: string, res: Response) => void m.set(url, garble ? new Response("garbled") : res.clone()),
        match: async (url: string) => m.get(url)?.clone(),
        delete: async (url: string) => m.delete(url),
      };
    },
    delete: async (name: string) => stores.delete(name),
  };
}

const bytes = (text: string) => new Blob([text], { type: "application/pdf" });
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
/** A file whose key names the hash of `text`, as the sync names them. */
const file = (path: string, text: string): StudyFile => ({ path, key: `1234/blobs/${sha(text)}.pdf`, size: text.length, mtime: 0 });

const MB = 1024 * 1024;

/** What the browser reports: `room` bytes free, or (null) no estimate at all. Pins read it at the next measure. */
async function deviceRoom(room: number | null) {
  const storage = room === null ? undefined : { estimate: async () => ({ quota: room, usage: 0 }), persist: vi.fn(async () => true) };
  Object.defineProperty(navigator, "storage", { value: storage, configurable: true });
  await measureRoom();
  return storage;
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  vi.stubGlobal("caches", fakeCaches());
  localStorage.clear();
  clearPins();
  storePin("1234");
  download.mockReset();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await deviceRoom(null);
});

describe("pinning one file", () => {
  it("downloads it, and calls it ready only once the copy here checks out", async () => {
    const notes = file("OS/u1.pdf", "unit one notes");
    download.mockResolvedValue(bytes("unit one notes"));
    expect(pinFile(notes)).toEqual({ ok: true });
    expect(currentPins()["OS/u1.pdf"].state).toMatch(/queued|downloading/);
    await settle();
    expect(currentPins()["OS/u1.pdf"]).toMatchObject({ state: "ready", size: 14 });
    expect(await verifyCached(notes.key)).toEqual({ ok: true, size: 14 });
  });

  it("keeps a shrunk copy, whose bytes aren't the ones its key names", async () => {
    // A big PDF goes up shrunk under its original's key (scripts/lib/shrink.mjs).
    download.mockResolvedValue(bytes("shrunk"));
    pinFile(file("OS/u1.pdf", "unit one notes"));
    await settle();
    expect(currentPins()["OS/u1.pdf"]).toMatchObject({ state: "ready", size: 6 });
  });

  it("fails a copy this device didn't keep whole, and says so", async () => {
    vi.stubGlobal("caches", fakeCaches({ garble: true }));
    download.mockResolvedValue(bytes("unit one notes"));
    pinFile(file("OS/u1.pdf", "unit one notes"));
    await settle();
    expect(currentPins()["OS/u1.pdf"]).toMatchObject({ state: "failed", error: PIN_FAILED.mismatch });
  });

  it("fails with why when the download doesn't come, and goes again on Try again", async () => {
    download.mockRejectedValueOnce(new Error("503"));
    pinFile(file("OS/u1.pdf", "unit one notes"));
    await settle();
    expect(currentPins()["OS/u1.pdf"]).toMatchObject({ state: "failed", error: PIN_FAILED.download });

    download.mockResolvedValue(bytes("unit one notes"));
    retryPin("OS/u1.pdf");
    await settle();
    expect(currentPins()["OS/u1.pdf"].state).toBe("ready");
  });

  it("says it's offline instead of trying, when it is", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    pinFile(file("OS/u1.pdf", "unit one notes"));
    await settle();
    expect(download).not.toHaveBeenCalled();
    expect(currentPins()["OS/u1.pdf"]).toMatchObject({ state: "failed", error: PIN_FAILED.offline });
  });

  it("tries again on coming back online what failed for want of a connection, and only that", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    pinFile(file("OS/u1.pdf", "unit one notes"));
    await settle();
    download.mockRejectedValueOnce(new Error("503"));
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    pinFile(file("OS/u2.pdf", "unit two notes"));
    await settle();
    vi.stubGlobal("caches", fakeCaches({ garble: true }));
    download.mockResolvedValue(bytes("unit three notes"));
    pinFile(file("OS/u3.pdf", "unit three notes"));
    await settle();
    expect(currentPins()["OS/u3.pdf"]).toMatchObject({ state: "failed", error: PIN_FAILED.mismatch });

    vi.stubGlobal("caches", fakeCaches());
    download.mockImplementation(async (key: string) => bytes(key.includes(sha("unit one notes")) ? "unit one notes" : "unit two notes"));
    retryOffline();
    await settle();
    expect(currentPins()["OS/u1.pdf"].state).toBe("ready");
    expect(currentPins()["OS/u2.pdf"].state).toBe("ready");
    expect(currentPins()["OS/u3.pdf"]).toMatchObject({ state: "failed", error: PIN_FAILED.mismatch });
  });

  it("leaves offline failures alone while still offline", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    pinFile(file("OS/u1.pdf", "unit one notes"));
    await settle();
    retryOffline();
    await settle();
    expect(download).not.toHaveBeenCalled();
    expect(currentPins()["OS/u1.pdf"]).toMatchObject({ state: "failed", error: PIN_FAILED.offline });
  });

  it("needs no download for a file already here", async () => {
    download.mockResolvedValue(bytes("unit one notes"));
    pinFile(file("OS/u1.pdf", "unit one notes"));
    await settle();
    pinFile(file("OS/copy.pdf", "unit one notes"));
    await settle();
    expect(download).toHaveBeenCalledTimes(1);
    expect(currentPins()["OS/copy.pdf"].state).toBe("ready");
  });

  it("refuses a file bigger than the room the device has left, before downloading anything", async () => {
    await deviceRoom(100 * MB);
    const big = { ...file("OS/huge.pdf", "x"), size: 100 * MB + 1 };
    expect(pinFile(big)).toEqual({ ok: false, need: 100 * MB + 1, left: 100 * MB });
    expect(currentPins()).toEqual({});
    expect(download).not.toHaveBeenCalled();
  });

  it("has no cap of its own where the browser gives no estimate", () => {
    download.mockResolvedValue(bytes("x"));
    expect(pinFile({ ...file("OS/huge.pdf", "x"), size: 4096 * MB })).toEqual({ ok: true });
  });

  it("asks the browser to keep the site's storage when the device runs short", async () => {
    const storage = await deviceRoom(100 * MB);
    download.mockResolvedValue(bytes("unit one notes"));
    pinFile(file("OS/u1.pdf", "unit one notes"));
    expect(storage!.persist).toHaveBeenCalledOnce();
  });
});

describe("pinning a course", () => {
  it("keeps every file, and reports the one that failed without calling the course ready", async () => {
    const texts = ["unit one", "unit two", "unit three"];
    const files = texts.map((t, i) => file(`OS/u${i + 1}.pdf`, t));
    download.mockImplementation(async (key) => {
      if (key === files[1].key) throw new Error("503");
      return bytes(texts[files.findIndex((f) => f.key === key)]);
    });
    expect(pinFiles(files)).toEqual({ ok: true });
    await settle();
    expect(Object.values(currentPins()).map((p) => p.state)).toEqual(["ready", "failed", "ready"]);

    download.mockImplementation(async (key) => bytes(texts[files.findIndex((f) => f.key === key)]));
    retryPins(Object.keys(currentPins()));
    await settle();
    expect(Object.values(currentPins()).every((p) => p.state === "ready")).toBe(true);
  });

  it("pins none of a course that doesn't fit", async () => {
    await deviceRoom(100 * MB);
    const files = [file("OS/a.pdf", "a"), { ...file("OS/b.pdf", "b"), size: 100 * MB }];
    expect(pinFiles(files)).toMatchObject({ ok: false });
    expect(currentPins()).toEqual({});
  });
});

describe("auto-download", () => {
  const notes = file("OS/u1.pdf", "unit one notes");
  const added = file("OS/u2.pdf", "unit two notes");

  const texts: Record<string, string> = { [notes.key]: "unit one notes", [added.key]: "unit two notes" };

  it("keeps every file in the folder, the ones already there too, then each one a sync adds", async () => {
    download.mockImplementation(async (key) => bytes(texts[key]));
    autoKeep([notes]);
    await settle();
    expect(currentPins()["OS/u1.pdf"].state).toBe("ready");

    autoKeep([notes, added]);
    await settle();
    expect(Object.keys(currentPins()).sort()).toEqual(["OS/u1.pdf", "OS/u2.pdf"]);
    expect(currentPins()["OS/u2.pdf"].state).toBe("ready");
    expect(download).toHaveBeenCalledTimes(2);
  });

  it("keeps as many as fit when they don't all, in folder order, and the rest at a later sync", async () => {
    download.mockImplementation(async (key) => bytes(texts[key]));
    const big = { ...file("OS/big.pdf", "big"), size: 100 * MB };
    await deviceRoom(50 * MB);
    autoKeep([notes, big, added]);
    await settle();
    expect(Object.keys(currentPins()).sort()).toEqual(["OS/u1.pdf", "OS/u2.pdf"]);
  });

  it("waits while Data Saver is on", () => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
    autoKeep([notes, added]);
    expect(currentPins()).toEqual({});
    Object.defineProperty(navigator, "connection", { value: undefined, configurable: true });
  });
});

describe("removing pins", () => {
  it("frees the pinned copy's bytes, and keeps files opened here and copies another pin shares", async () => {
    const texts: Record<string, string> = {};
    download.mockImplementation(async (key) => bytes(texts[key]));
    const notes = file("OS/u1.pdf", "unit one notes");
    const paper = file("OS/paper.pdf", "a past paper");
    const twin = file("OS/again/paper.pdf", "a past paper");
    for (const f of [notes, paper]) texts[f.key] = f.key === notes.key ? "unit one notes" : "a past paper";
    pinFiles([notes, paper, twin]);
    await settle();
    // Opened, not pinned.
    const opened = file("OS/opened.pdf", "opened once");
    await storeFile(opened.key, bytes("opened once"));

    expect(await unpinFiles(["OS/u1.pdf", "OS/paper.pdf"])).toBe(14);
    expect(Object.keys(currentPins())).toEqual(["OS/again/paper.pdf"]);
    expect((await verifyCached(notes.key)).ok).toBe(false);
    expect((await verifyCached(twin.key)).ok).toBe(true);
    expect((await verifyCached(opened.key)).ok).toBe(true);
  });

  it("frees nothing for paths that aren't pinned", async () => {
    expect(await unpinFiles(["OS/nope.pdf"])).toBe(0);
  });
});

describe("a new version from the Mac", () => {
  it("queues the new copy, keeps it, and drops the old one", async () => {
    download.mockResolvedValue(bytes("version one"));
    const v1 = file("OS/u1.pdf", "version one");
    pinFile(v1);
    await settle();

    const v2 = file("OS/u1.pdf", "version two");
    download.mockResolvedValue(bytes("version two"));
    await followFiles([v2]);
    expect(currentPins()["OS/u1.pdf"]).toMatchObject({ key: v2.key, state: "queued" });
    expect(await verifyCached(v1.key)).toEqual({ ok: false, why: "missing" });
    await keepPins();
    await settle();
    expect(currentPins()["OS/u1.pdf"]).toMatchObject({ key: v2.key, state: "ready" });
  });
});
