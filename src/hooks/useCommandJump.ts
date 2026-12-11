import { useEffect, useState } from "react";

/** Opens ⌘K from a button (the Mac's sidebar). */
export const OPEN_JUMP = "acadkit:open-jump";

/**
 * Whether ⌘K (Ctrl+K elsewhere) is open: the keys toggle it, OPEN_JUMP opens it. With a mouse or
 * trackpad, `load` runs once the page is idle, so the first ⌘K opens at once and keeps every key.
 */
export function useCommandJump(load: () => Promise<unknown>) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1500));
    idle(() => void load());
  }, [load]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_JUMP, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_JUMP, onOpen);
    };
  }, []);
  return [open, setOpen] as const;
}
