// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { accountEpoch, endAccount } from "@/lib/account";
import { evictionPlan } from "@/lib/fileCache";
import {
  addPins,
  batchStatus,
  roomLeft,
  clearPins,
  followManifest,
  offlineSummary,
  pinnedBytes,
  pinnedKeys,
  readPins,
  removePins,
  setPinState,
  writePins,
  type Pins,
} from "@/lib/offlinePins";
import { storePin } from "@/lib/pin";

const MB = 1024 * 1024;
const file = (path: string, size: number, key = `1234/blobs/${path}`) => ({ path, key, size });

describe("pinning", () => {
  it("queues new files under the key the viewer opens", () => {
    const deck = { ...file("OS/u1.pptx", 4 * MB), preview: { key: "1234/blobs/u1.pdf", ext: "pdf" } };
    const res = addPins({}, [file("OS/u2.pdf", 2 * MB), deck], 7);
    expect(res.ok && res.pins).toEqual({
      "OS/u2.pdf": { key: "1234/blobs/OS/u2.pdf", size: 2 * MB, state: "queued", at: 7 },
      "OS/u1.pptx": { key: "1234/blobs/u1.pdf", size: 4 * MB, state: "queued", at: 7 },
    });
  });

  it("refuses a batch that doesn't fit, whole, with what it needs and what's left", () => {
    const pins = (addPins({}, [file("a", 60 * MB)], 1, 100 * MB) as { pins: Pins }).pins;
    expect(addPins(pins, [file("b", 30 * MB), file("c", 30 * MB)], 2, 100 * MB)).toEqual({ ok: false, need: 60 * MB, left: 40 * MB });
  });

  it("leaves out of the room the pins already here: the browser counted them", () => {
    const pins: Pins = { a: { key: "1234/blobs/a", size: 60 * MB, state: "ready", at: 1 } };
    expect(roomLeft(pins, 100 * MB)).toBe(100 * MB);
    expect(addPins(pins, [file("b", 90 * MB)], 2, 100 * MB).ok).toBe(true);
  });

  it("counts a file once, whether it's already pinned or listed twice", () => {
    const pins = (addPins({}, [file("a", 60 * MB)], 1, 100 * MB) as { pins: Pins }).pins;
    const res = addPins(pins, [file("a", 60 * MB), file("b", 40 * MB), file("b", 40 * MB)], 2, 100 * MB);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.pins.a.at).toBe(1);
    expect(pinnedBytes(res.pins)).toBe(100 * MB);
    expect(roomLeft(res.pins, 100 * MB)).toBe(0);
  });
});

describe("a pin's state", () => {
  const pins = (addPins({}, [file("a", 10)], 1) as { pins: Pins }).pins;

  it("records the stored size once ready, and why when it fails", () => {
    expect(setPinState(pins, "a", "ready", { size: 12 }).a).toEqual({ key: "1234/blobs/a", size: 12, state: "ready", at: 1 });
    expect(setPinState(pins, "a", "failed").a.error).toBe("Couldn't download it");
    expect(setPinState(setPinState(pins, "a", "failed"), "a", "downloading").a.error).toBeUndefined();
  });

  it("leaves pins alone for a path that isn't pinned", () => {
    expect(setPinState(pins, "b", "ready")).toBe(pins);
  });
});

describe("removing pins", () => {
  it("frees the copies only those pins used", () => {
    const pins = (addPins({}, [file("a", 1, "k1"), file("b", 1, "k2"), file("copy-of-a", 1, "k1")], 1) as { pins: Pins }).pins;
    expect(removePins(pins, ["a", "b", "nope"])).toEqual({ pins: { "copy-of-a": pins["copy-of-a"] }, freed: ["k2"] });
    expect(removePins(pins, ["a", "copy-of-a"]).freed).toEqual(["k1"]);
  });
});

describe("following the manifest", () => {
  const pins = setPinState((addPins({}, [file("a", 1, "k1"), file("b", 1, "k2"), file("c", 1, "k3")], 5) as { pins: Pins }).pins, "a", "ready");

  it("queues a new copy, drops a file that's gone, and keeps the rest as they were", () => {
    const res = followManifest(pins, [file("a", 3, "k1-new"), file("c", 1, "k3")]);
    expect(res.pins).toEqual({
      a: { key: "k1-new", size: 3, state: "queued", at: 5 },
      c: pins.c,
    });
    expect(res.freed.sort()).toEqual(["k1", "k2"]);
  });
});

describe("a course's files at once", () => {
  const files = [file("a", 10), file("b", 20), file("c", 30)];
  const all = (addPins({}, files, 1) as { pins: Pins }).pins;

  it("is none, or some with what the rest would take", () => {
    expect(batchStatus({}, files)).toMatchObject({ state: "none", pinned: 0, rest: 60 });
    const one = (addPins({}, [files[0]], 1) as { pins: Pins }).pins;
    expect(batchStatus(setPinState(one, "a", "ready"), files)).toMatchObject({ state: "some", ready: 1, rest: 50 });
  });

  it("is keeping while any file is on its way", () => {
    expect(batchStatus(setPinState(all, "a", "failed"), files).state).toBe("keeping");
  });

  it("is ready only when every file is, and failed when one failed among the ready", () => {
    let pins = all;
    for (const f of files) pins = setPinState(pins, f.path, "ready");
    expect(batchStatus(pins, files)).toMatchObject({ state: "ready", ready: 3, failed: [] });
    pins = setPinState(pins, "b", "failed", { error: "no room" });
    expect(batchStatus(pins, files)).toMatchObject({ state: "failed", ready: 2, failed: ["b"] });
  });
});

describe("pins belong to the account", () => {
  const pins = (addPins({}, [file("a", 1)], 1) as { pins: Pins }).pins;

  beforeEach(() => {
    localStorage.clear();
    storePin("1234");
  });

  it("reads back for the account that saved them, and for no other", () => {
    expect(writePins(pins)).toBe(true);
    expect(readPins()).toEqual(pins);
    expect(readPins("5678")).toEqual({});
    localStorage.removeItem("acadkit:pin");
    expect(readPins()).toEqual({});
    expect(writePins(pins)).toBe(false);
  });

  it("reads a download cut off part-way as queued again", () => {
    writePins(setPinState(pins, "a", "downloading"));
    expect(readPins().a.state).toBe("queued");
  });

  it("drops a write begun before a sign-out, and is cleared by it", () => {
    const epoch = accountEpoch();
    writePins(pins, epoch);
    endAccount();
    expect(writePins(setPinState(pins, "a", "ready"), epoch)).toBe(false);
    expect(readPins().a.state).toBe("queued");
    clearPins();
    expect(readPins()).toEqual({});
  });

  it("protects exactly the pinned copies from eviction", () => {
    writePins(pins);
    const keys = pinnedKeys();
    expect([...keys]).toEqual(["1234/blobs/a"]);
    const index = { "1234/blobs/a": { size: 300, used: 1 }, old: { size: 50, used: 2 }, recent: { size: 50, used: 3 } };
    // The pinned file is the oldest and by far the largest, yet only unpinned files go, and only to fit.
    expect(evictionPlan(index, 60, keys)).toEqual(["old"]);
    expect(evictionPlan(index, 0, keys)).toEqual(["old", "recent"]);
  });
});

describe("the offline summary", () => {
  const at = 0;
  const files = [file("a.pdf", 80 * MB), file("b.pdf", 20 * MB)];

  it("sizes from the manifest, so a finished folder is whole and full", () => {
    const pins: Pins = { "a.pdf": { key: "k", size: 50 * MB, state: "ready", at }, "b.pdf": { key: "k", size: 10 * MB, state: "ready", at } };
    const s = offlineSummary(pins, files);
    expect([s.used, s.total, s.count, s.done]).toEqual([100 * MB, 100 * MB, 2, true]);
  });

  it("isn't done while a file is missing, downloading or failed", () => {
    const ready = { key: "k", size: 80 * MB, state: "ready" as const, at };
    expect(offlineSummary({ "a.pdf": ready }, files).done).toBe(false);
    const coming = offlineSummary({ "a.pdf": ready, "b.pdf": { key: "k", size: 20 * MB, state: "downloading", at } }, files);
    expect([coming.here.length, coming.coming, coming.done]).toEqual([1, 1, false]);
    const failed = offlineSummary({ "a.pdf": ready, "b.pdf": { key: "k", size: 20 * MB, state: "failed", at, error: "No room" } }, files);
    expect([failed.failed, failed.done]).toEqual([["b.pdf"], false]);
  });

  it("leaves a kept file the folder no longer lists out of the count", () => {
    const ready = { key: "k", size: MB, state: "ready" as const, at };
    const s = offlineSummary({ "a.pdf": ready, "b.pdf": ready, "gone.pdf": ready }, files);
    expect([s.here.length, s.count, s.done]).toEqual([2, 2, true]);
  });
});
