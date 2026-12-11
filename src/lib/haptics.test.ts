/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canTap, confirmTap, haptic, hapticsOn, setHapticsOn } from "@/lib/haptics";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

/** Switches toggled through a label, as iOS needs for its haptic. */
let switched: number;
let vibrate: ReturnType<typeof vi.fn> | undefined;

function device(ua: string, { vibrates }: { vibrates: boolean }) {
  vibrate = vibrates ? vi.fn() : undefined;
  Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true });
  Object.defineProperty(navigator, "platform", { value: ua === MAC ? "MacIntel" : "", configurable: true });
  Object.defineProperty(navigator, "maxTouchPoints", { value: 0, configurable: true });
  Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
}

beforeEach(() => {
  localStorage.clear();
  switched = 0;
  vi.spyOn(HTMLLabelElement.prototype, "click").mockImplementation(function (this: HTMLLabelElement) {
    if (this.querySelector("input[type=checkbox][switch]")) switched++;
  });
});
afterEach(() => vi.restoreAllMocks());

describe("confirmTap", () => {
  it("on an iPhone, toggles a hidden switch and leaves nothing behind", () => {
    device(IPHONE, { vibrates: false });
    confirmTap();
    expect(switched).toBe(1);
    expect(document.querySelector("input[switch]")).toBeNull();
  });

  it("vibrates where the browser can, with the pattern asked for", () => {
    device(ANDROID, { vibrates: true });
    confirmTap([8, 30, 8]);
    expect(vibrate).toHaveBeenCalledWith([8, 30, 8]);
    expect(switched).toBe(0);
  });

  it("does nothing on a Mac", () => {
    device(MAC, { vibrates: false });
    confirmTap();
    expect(switched).toBe(0);
    expect(canTap()).toBe(false);
  });

  it("does nothing once haptics are off on this device, and taps again once they're back on", () => {
    device(IPHONE, { vibrates: false });
    setHapticsOn(false);
    expect(hapticsOn()).toBe(false);
    confirmTap();
    expect(switched).toBe(0);
    setHapticsOn(true);
    confirmTap();
    expect(switched).toBe(1);
  });
});

describe("haptic", () => {
  it("only buzzes, so moving around the app stays quiet on an iPhone", () => {
    device(IPHONE, { vibrates: false });
    haptic();
    expect(switched).toBe(0);
  });

  it("respects the setting too", () => {
    device(ANDROID, { vibrates: true });
    setHapticsOn(false);
    haptic();
    expect(vibrate).not.toHaveBeenCalled();
  });
});
