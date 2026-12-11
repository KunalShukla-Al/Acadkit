import { useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { useAppStore } from "@/store/app";
import type { ThemeName } from "@/lib/themes";
import { cn, haptic } from "@/lib/utils";

const THEMES: Array<{ name: ThemeName; label: string }> = [
  { name: "brutalist", label: "Brutalist" },
  { name: "oled", label: "OLED" },
  { name: "studio", label: "Studio" },
];

/** Whether the page is drawn dark right now: the class applyTheme (store/app.ts) puts on <html>. */
function onDarkChange(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
const isDark = () => document.documentElement.classList.contains("dark");

/**
 * The looks as small live previews, each painted from its own tokens in the
 * current mode; the ring slides to the one picked.
 *
 * A tile reads its colours as hsl(var(--x)) on itself: the bg-* utilities
 * resolve their variables at the root, so they'd paint the page's theme.
 */
export function ThemePicker() {
  const themeName = useAppStore((s) => s.themeName);
  const setThemeName = useAppStore((s) => s.setThemeName);
  const dark = useSyncExternalStore(onDarkChange, isDark);
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3">
      {THEMES.map(({ name, label }) => {
        const picked = name === themeName;
        return (
          <motion.button
            key={name}
            type="button"
            role="radio"
            aria-checked={picked}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              haptic();
              setThemeName(name);
            }}
            className="min-w-0 text-left"
          >
            <span className="relative block">
              <span
                aria-hidden
                data-theme={name}
                className={cn("relative block aspect-[5/4] overflow-hidden rounded-2xl border", dark && "dark")}
                style={{ background: "hsl(var(--bg))" }}
              >
                <span className="absolute inset-x-2 top-2 block space-y-1 rounded-lg border p-1.5" style={{ background: "hsl(var(--surface))" }}>
                  <span className="block h-1.5 w-3/5 rounded-full" style={{ background: "hsl(var(--ink))" }} />
                  <span className="block h-1.5 w-2/5 rounded-full" style={{ background: "hsl(var(--muted) / 0.5)" }} />
                </span>
                <span
                  className="absolute bottom-1.5 left-2 text-xl font-bold leading-none"
                  style={{ color: "hsl(var(--ink))", fontFamily: name === "brutalist" ? "var(--font-display)" : undefined }}
                >
                  Aa
                </span>
                <span className="absolute bottom-2.5 right-2 h-3 w-7 rounded-full" style={{ background: "hsl(var(--brand))" }} />
              </span>
              {picked && (
                <motion.span
                  layoutId="theme-ring"
                  aria-hidden
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="pointer-events-none absolute -inset-1 rounded-[20px] border-2 border-brand"
                />
              )}
            </span>
            <span className={cn("mt-2 block truncate px-0.5 text-sm font-semibold", picked ? "text-ink" : "text-muted")}>{label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
