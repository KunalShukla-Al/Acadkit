import { describe, expect, it } from "vitest";
import { keyCaps, placeTip } from "./tooltip";

describe("keyCaps", () => {
  it("takes the ⌘ shortcut on a Mac and the other one elsewhere", () => {
    expect(keyCaps("Meta+F Control+F", true)).toEqual(["⌘", "F"]);
    expect(keyCaps("Meta+F Control+F", false)).toEqual(["Ctrl", "F"]);
  });

  it("draws arrows and named keys as symbols", () => {
    expect(keyCaps("ArrowLeft", true)).toEqual(["←"]);
    expect(keyCaps("Shift+Escape", false)).toEqual(["Shift", "Esc"]);
    expect(keyCaps("Alt+Enter", true)).toEqual(["⌥", "↩"]);
  });

  it("is nothing without a shortcut", () => {
    expect(keyCaps(null, true)).toEqual([]);
    expect(keyCaps("", false)).toEqual([]);
  });
});

describe("placeTip", () => {
  const view = { width: 1280, height: 800 };
  const size = { width: 120, height: 28 };

  it("centres the tip under the button", () => {
    expect(placeTip({ top: 100, bottom: 140, left: 600, width: 40 }, size, view)).toEqual({ x: 560, y: 148, above: false });
  });

  it("goes over the button at the foot of the window", () => {
    expect(placeTip({ top: 760, bottom: 790, left: 600, width: 40 }, size, view)).toMatchObject({ y: 724, above: true });
  });

  it("stays inside the window at either side", () => {
    expect(placeTip({ top: 100, bottom: 140, left: 0, width: 40 }, size, view).x).toBe(8);
    expect(placeTip({ top: 100, bottom: 140, left: 1250, width: 30 }, size, view).x).toBe(1280 - 8 - 120);
  });
});
