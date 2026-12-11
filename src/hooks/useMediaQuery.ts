import { useSyncExternalStore } from "react";

/** Whether a CSS media query matches now, updating as it changes. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    () => window.matchMedia(query).matches,
    () => false
  );
}

/** A Mac-sized window: wide enough for the file list and a preview side by side. */
export const WIDE = "(min-width: 1024px)";
