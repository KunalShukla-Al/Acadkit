/**
 * Connected navigation: the name tapped travels into its place on the next page, through the
 * browser's view transition. The destination marks its element with `data-morph` (index.css
 * names it); the source is named only for the moment the old page is captured.
 */

export type Morph = "subject-title" | "file-title";

/** How long the next page gets to render its end of the morph. A lazy page usually needs less. */
const ARRIVAL_MS = 400;

export function canMorph(): boolean {
  return typeof document.startViewTransition === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function morphTo(name: Morph, from: HTMLElement, go: () => void): void {
  from.style.viewTransitionName = name;
  const transition = document.startViewTransition(async () => {
    from.style.viewTransitionName = "";
    go();
    await arrival(name);
  });
  // A skipped transition (two elements under one name, a hidden tab) still navigates.
  transition.ready.catch(() => {});
  void transition.finished.finally(() => (from.style.viewTransitionName = ""));
}

/** Resolves once an element marked `data-morph={name}` is on the page, or after ARRIVAL_MS. */
function arrival(name: Morph): Promise<void> {
  const here = () => document.querySelector(`[data-morph="${name}"]`) !== null;
  if (here()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const observer = new MutationObserver(() => here() && done());
    const timer = setTimeout(done, ARRIVAL_MS);
    observer.observe(document.body, { childList: true, subtree: true });
  });
}
