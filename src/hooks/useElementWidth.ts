import { useLayoutEffect, useRef, useState } from "react";

/**
 * An element's width in CSS pixels, kept current as it resizes. An SVG drawn at this width with a
 * matching viewBox has one unit per pixel, so its 11px labels are 11px on screen.
 */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}
