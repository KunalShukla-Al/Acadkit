import { useRef } from "react";

/** How long a finger rests before it counts as a hold, and how far it may drift meanwhile. */
const HOLD_MS = 500;
const DRIFT_PX = 10;

/**
 * Hold a finger on something, or right-click it, to call `onHold`. The click that would end the
 * hold is swallowed, so a link held open doesn't also navigate. Spread the handlers on the element.
 */
export function useLongPress(onHold: () => void) {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const stop = () => {
    window.clearTimeout(timer.current);
    start.current = null;
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") return;
      held.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = window.setTimeout(() => {
        held.current = true;
        start.current = null;
        onHold();
      }, HOLD_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > DRIFT_PX) stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    // A right-click, the keyboard's menu key, or Android's own long press.
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      stop();
      onHold();
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
