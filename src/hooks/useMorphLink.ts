import type { MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { canMorph, morphTo, type Morph } from "@/lib/morph";

/**
 * A link's onClick that opens its page with a morph: the link's `[data-morph-from]` element
 * (or the link itself) travels into the next page's `data-morph` element. A modified click, or
 * reduced motion, or a browser without view transitions, leaves the plain link alone.
 */
export function useMorphLink(name: Morph, state?: unknown) {
  const navigate = useNavigate();
  return (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0 || !canMorph()) return;
    e.preventDefault();
    const link = e.currentTarget;
    const to = link.getAttribute("href")!;
    morphTo(name, link.querySelector<HTMLElement>("[data-morph-from]") ?? link, () => navigate(to, { state }));
  };
}
