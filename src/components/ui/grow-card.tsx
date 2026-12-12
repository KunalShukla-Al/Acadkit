import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The opened card's shape: the whole stack, its corners rounded. */
const FULL = "inset(0px 0px 0px 0px round 20px)";

/**
 * A card that grows out of the tile it opens from and shrinks back into it. It shares a grid cell
 * with what it covers (the parent stacks both), so the parent grows when the card is the taller.
 * The reveal is a clip-path transition on the card itself: its buttons work from the first frame.
 * Escape, or a tap anywhere outside it, closes it.
 */
export function GrowCard({
  openKey,
  origin,
  closing,
  dismissable = true,
  onClose,
  onClosed,
  labelledBy,
  className,
  children,
}: {
  /** Changes for each opening, so the card regrows from a new tile. */
  openKey: string;
  /** The tile it grows from and shrinks back into. */
  origin: HTMLElement | null;
  closing: boolean;
  /** False while something it opened is up: Escape and outside taps belong to that. */
  dismissable?: boolean;
  /** Escape or a tap outside asks to close. */
  onClose: () => void;
  /** Called once the card has shrunk back into its tile. */
  onClosed: () => void;
  labelledBy: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const from = useRef(FULL);

  // The tile's box as an inset of the card's: the bottom is measured from the top, so it holds
  // however tall the card turns out.
  useLayoutEffect(() => {
    const el = ref.current;
    const stack = el?.parentElement;
    if (!el || !stack) return;
    if (origin) {
      const box = stack.getBoundingClientRect();
      const r = origin.getBoundingClientRect();
      from.current = `inset(${r.top - box.top}px ${box.right - r.right}px calc(100% - ${r.bottom - box.top}px) ${r.left - box.left}px round 12px)`;
    } else {
      from.current = FULL;
    }
    el.style.transition = "none";
    el.style.clipPath = from.current;
    void el.getBoundingClientRect();
    el.style.transition = "";
    el.style.clipPath = FULL;
    el.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
  }, [openKey, origin]);

  useEffect(() => {
    const el = ref.current;
    if (!closing || !el) return;
    el.style.clipPath = from.current;

    // No shrink runs when motion is reduced, or when the card closes before it has grown at all.
    const shrink = el.getAnimations?.().find((a) => a instanceof CSSTransition && a.transitionProperty === "clip-path");
    if (!shrink) {
      onClosed();
      return;
    }
    let live = true;
    shrink.finished.then(() => live && onClosed(), () => {});
    return () => {
      live = false;
    };
  }, [closing, onClosed]);

  useEffect(() => {
    if (closing || !dismissable) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();

    // A click, not a pointerdown: a scroll that starts outside the card leaves it open. Captured, so
    // the tap that opened it, still on its way up, never counts. A dialog it opened is not outside.
    const onTap = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target || ref.current?.contains(target) || target.closest('[role="dialog"], [role="alertdialog"]')) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onTap, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onTap, true);
    };
  }, [closing, dismissable, onClose]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-labelledby={labelledBy}
      className={cn(
        "z-10 [grid-area:1/1] transition-[clip-path] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none",
        closing && "pointer-events-none",
        className
      )}
    >
      {children}
    </div>
  );
}
