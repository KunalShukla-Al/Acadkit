/** How long a pointer rests on an icon button before its tip first shows. */
export const TIP_DELAY = 450;

/** Within this long of one tip closing, the next glides over instead of waiting. */
export const GLIDE_WINDOW = 400;

const MAC: Record<string, string> = { Meta: "⌘", Control: "⌃", Alt: "⌥", Shift: "⇧", Enter: "↩" };
const OTHER: Record<string, string> = { Meta: "Win", Control: "Ctrl", Alt: "Alt", Shift: "Shift", Enter: "Enter" };
const BOTH: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Escape: "Esc", Space: "Space", " ": "Space" };

/**
 * An `aria-keyshortcuts` value as key caps, for this platform. Of its
 * alternatives ("Meta+F Control+F") a Mac takes the one with ⌘ and anything
 * else the one without.
 */
export function keyCaps(spec: string | null, mac: boolean): string[] {
  const options = (spec ?? "").split(" ").filter(Boolean);
  if (options.length === 0) return [];
  const pick = options.find((o) => o.includes("Meta") === mac) ?? options[0];
  return pick.split("+").map((k) => BOTH[k] ?? (mac ? MAC : OTHER)[k] ?? (k.length === 1 ? k.toUpperCase() : k));
}

export interface Placed {
  x: number;
  y: number;
  /** It sits above the button: there was no room below. */
  above: boolean;
}

/**
 * Where a tip of `size` goes for a button at `rect`: centred under it, or
 * over it when the window ends first, and never past either side.
 */
export function placeTip(
  rect: { top: number; bottom: number; left: number; width: number },
  size: { width: number; height: number },
  view: { width: number; height: number },
  gap = 8
): Placed {
  const above = rect.bottom + gap + size.height > view.height - gap && rect.top - gap - size.height >= gap;
  const centred = rect.left + rect.width / 2 - size.width / 2;
  return {
    x: Math.round(Math.min(Math.max(centred, gap), view.width - gap - size.width)),
    y: Math.round(above ? rect.top - gap - size.height : rect.bottom + gap),
    above,
  };
}
