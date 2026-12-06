import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GLIDE_WINDOW, keyCaps, placeTip, TIP_DELAY } from "@/lib/tooltip";

interface Tip {
  el: HTMLElement;
  text: string;
  keys: string[];
  /** Slide over from the last button rather than appear in place. */
  glide: boolean;
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** The icon-only button or link an event came from: one with a label and no text of its own. */
function iconButton(target: EventTarget | null): HTMLElement | null {
  const el = target instanceof Element ? target.closest<HTMLElement>("button, a[href], [role=button]") : null;
  if (!el || el.closest("[aria-hidden=true]") || el.matches(":disabled")) return null;
  const name = el.dataset.tip ?? el.getAttribute("aria-label");
  return name && !el.textContent?.trim() ? el : null;
}

/**
 * One tip for every icon-only button, on devices with a mouse or trackpad.
 * It names the button (its `data-tip`, else its label) after a short rest,
 * or at once on keyboard focus, with any `aria-keyshortcuts` as key caps.
 * Moving to the next button glides the open tip across instead of starting
 * over. Screen readers already have the label, so the tip is hidden from them.
 */
export function GlideTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<"above" | "below">("below");

  useEffect(() => {
    const hover = window.matchMedia("(hover: hover) and (pointer: fine)");
    let on: HTMLElement | null = null;
    let shown = false;
    let closedAt = -Infinity;
    let wait = 0;
    let leave = 0;

    const show = (el: HTMLElement, glide: boolean) => {
      shown = true;
      setTip({ el, text: (el.dataset.tip ?? el.getAttribute("aria-label"))!, keys: keyCaps(el.getAttribute("aria-keyshortcuts"), IS_MAC), glide });
      setOpen(true);
    };
    const begin = (el: HTMLElement, now: boolean) => {
      window.clearTimeout(leave);
      if (el === on) return;
      window.clearTimeout(wait);
      on = el;
      const glide = shown || performance.now() - closedAt < GLIDE_WINDOW;
      if (glide || now) show(el, glide);
      else wait = window.setTimeout(() => show(el, false), TIP_DELAY);
    };
    const end = (now: boolean) => {
      window.clearTimeout(wait);
      window.clearTimeout(leave);
      const done = () => {
        if (shown) closedAt = performance.now();
        on = null;
        shown = false;
        setOpen(false);
      };
      // A beat's grace, so crossing the gap between two buttons glides.
      if (now) done();
      else leave = window.setTimeout(done, 80);
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !hover.matches) return;
      const el = iconButton(e.target);
      if (el) begin(el, false);
      else if (on) end(false);
    };
    const onOut = (e: PointerEvent) => {
      if (on && !e.relatedTarget) end(false);
    };
    const onFocus = (e: FocusEvent) => {
      const el = iconButton(e.target);
      if (el && hover.matches && el.matches(":focus-visible")) begin(el, true);
    };
    const onBlur = (e: FocusEvent) => {
      if (on && e.target === on) end(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (on && e.key !== "Tab" && e.key !== "Shift") end(true);
    };
    const closeNow = () => on && end(true);

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    document.addEventListener("pointerdown", closeNow, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", closeNow, true);
    window.addEventListener("resize", closeNow);
    return () => {
      window.clearTimeout(wait);
      window.clearTimeout(leave);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      document.removeEventListener("pointerdown", closeNow, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", closeNow, true);
      window.removeEventListener("resize", closeNow);
    };
  }, []);

  useLayoutEffect(() => {
    const node = box.current;
    if (!tip || !node) return;
    const at = placeTip(tip.el.getBoundingClientRect(), { width: node.offsetWidth, height: node.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    node.style.transform = `translate(${at.x}px, ${at.y}px)`;
    setSide(at.above ? "above" : "below");
  }, [tip]);

  return createPortal(
    <div ref={box} aria-hidden className="glide-tip" data-open={open} data-glide={tip?.glide ?? false} data-side={side}>
      {tip?.text}
      {tip?.keys.length ? (
        <span className="flex gap-0.5">
          {tip.keys.map((k, i) => (
            <kbd key={i}>{k}</kbd>
          ))}
        </span>
      ) : null}
    </div>,
    document.body
  );
}
