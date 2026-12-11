/**
 * A light tap under the finger. Browsers with the Vibration API buzz. iOS has
 * no such API, but toggling a switch inside a tap plays the system's switch
 * haptic, so `confirmTap` flips a hidden one there. It only counts while the
 * browser is handling the tap, so call it from the tap's own handler.
 */

import { isAppleMobile } from "@/lib/saveFile";

/** "1" when haptics are turned off on this device (Settings). */
const OFF_KEY = "acadkit:haptics-off";

export function hapticsOn(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) !== "1";
  } catch {
    return true;
  }
}

export function setHapticsOn(on: boolean) {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, "1");
  } catch {
    // Storage off: the choice lasts this page load.
  }
}

const canVibrate = () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

/** Whether this device can tap at all, so Settings shows the switch only where it does something. */
export function canTap(): boolean {
  return canVibrate() || (typeof navigator !== "undefined" && isAppleMobile());
}

/** A buzz where the browser can vibrate; nothing on iOS. For taps that only move around the app. */
export function haptic(pattern: number | number[] = 10) {
  if (!hapticsOn()) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

/** iOS's switch haptic: a hidden switch, toggled through its label, then thrown away. */
function switchTap() {
  const label = document.createElement("label");
  label.setAttribute("aria-hidden", "true");
  label.style.display = "none";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  label.append(input);
  document.head.append(label);
  label.click();
  label.remove();
}

/** A tap that confirms something you did: marking a class, ticking a task, grading an answer. On iOS too. */
export function confirmTap(pattern: number | number[] = 10) {
  if (!hapticsOn()) return;
  if (canVibrate()) {
    haptic(pattern);
  } else if (isAppleMobile()) {
    switchTap();
  }
}
