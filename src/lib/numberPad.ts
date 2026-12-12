/** The sheet number pad's keys and rules; the pad itself is src/components/ui/number-pad.tsx. */

export type PadKey = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "0" | "back";

export const KEYS: PadKey[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];

/** Long enough for any score or weight: "100.25". */
const MAX_LENGTH = 6;

/** On a touch screen the sheet's own pad stands in for the keyboard, so nothing slides up over the sheet. */
export const usesPad = () => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

/**
 * A number field's input props. With the pad it's a text field that opens no keyboard (a number
 * field would drop the "12." the pad passes through on the way to "12.5"); without, a plain one.
 */
export function padInput(onFocus: () => void) {
  return usesPad() ? { type: "text", inputMode: "none" as const, onFocus } : { type: "number", inputMode: "decimal" as const };
}

/** A field's text after a key: one point at most, no leading zero, and never longer than MAX_LENGTH. */
export function applyKey(value: string, key: PadKey): string {
  if (key === "back") return value.slice(0, -1);
  if (value.length >= MAX_LENGTH) return value;
  if (key === ".") return value.includes(".") ? value : `${value || "0"}.`;
  return value === "0" ? key : value + key;
}
