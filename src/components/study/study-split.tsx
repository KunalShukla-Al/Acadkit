import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import type { StudyFile } from "@/lib/studyFiles";
import { cn } from "@/lib/utils";

/** The same chunk the app's /view route loads. */
const Viewer = lazy(() => import("@/pages/Viewer"));

const KEY = "acadkit.study-split";
/** The list's share of the width, in percent. */
const MIN = 25;
const MAX = 60;
const START = 40;
const STEP = 5;

const clamp = (n: number) => Math.min(MAX, Math.max(MIN, Math.round(n)));

function saved(): number {
  const n = Number(localStorage.getItem(KEY));
  return n ? clamp(n) : START;
}

/**
 * The right side of Study on a wide window: a divider and the `open` file. `box` is the row they
 * share with the list (Files.tsx), which stays where it is so it never remounts. The divider
 * drags, or takes ←/→ (Home and End for the ends) when focused, and sets the list's width through
 * `--list` on the row; the width is kept for next time. ↑/↓ on a file in the list open the next one.
 */
export default function StudySplit({ box, open, onOpen }: { box: RefObject<HTMLDivElement | null>; open: StudyFile; onOpen: (path: string | null) => void }) {
  const [width, setWidth] = useState(saved);
  const dragging = useRef(false);

  useLayoutEffect(() => {
    box.current?.style.setProperty("--list", `${width}%`);
  }, [box, width]);

  useEffect(() => {
    const list = box.current?.firstElementChild;
    if (!list) return;
    const skim = (e: Event) => {
      const key = (e as globalThis.KeyboardEvent).key;
      if (key !== "ArrowDown" && key !== "ArrowUp") return;
      const rows = [...list.querySelectorAll<HTMLAnchorElement>("a[data-path]")];
      const next = rows[rows.indexOf(e.target as HTMLAnchorElement) + (key === "ArrowDown" ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      next.focus();
      onOpen(next.dataset.path!);
    };
    list.addEventListener("keydown", skim);
    return () => list.removeEventListener("keydown", skim);
  }, [box, onOpen]);

  const set = (n: number) => {
    const w = clamp(n);
    setWidth(w);
    localStorage.setItem(KEY, String(w));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const to = { ArrowLeft: width - STEP, ArrowRight: width + STEP, Home: MIN, End: MAX }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    set(to);
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect();
    if (dragging.current && rect) set(((e.clientX - rect.left) / rect.width) * 100);
  };
  const stop = () => {
    dragging.current = false;
  };

  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the file list"
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={width}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stop}
        onPointerCancel={stop}
        className={cn(
          "group sticky top-8 mx-1.5 flex h-[calc(100dvh-4rem)] w-3 shrink-0 cursor-col-resize touch-none items-center justify-center rounded-full",
          "focus-visible:outline-2 focus-visible:outline-accent"
        )}
      >
        <span className="h-12 w-1 rounded-full bg-border transition-colors group-hover:bg-muted group-focus-visible:bg-accent" />
      </div>
      {/* Layout containment makes this frame the box the viewer's fixed parts (zoom, find) sit in, not the window. */}
      <div className="sticky top-8 h-[calc(100dvh-4rem)] min-w-0 flex-1 overflow-hidden rounded-2xl border [contain:layout]">
        <Suspense fallback={<div className="h-full bg-bg" />}>
          <Viewer key={open.path} pane={{ path: open.path, onClose: () => onOpen(null) }} />
        </Suspense>
      </div>
    </>
  );
}
