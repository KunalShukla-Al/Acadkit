import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { Minus, Plus, type LucideIcon } from "lucide-react";
import { RollingNumber } from "@/components/primitives/rolling-number";
import { cn, haptic } from "@/lib/utils";

/** A held button waits this long, in ms, then steps every HOLD_EVERY. */
const HOLD_DELAY = 380;
const HOLD_EVERY = 70;

/**
 * A number set with − and +, rolling as it changes. Holding a button keeps
 * stepping until it's let go or reaches the end of the range.
 */
export function Stepper({
  value,
  onChange,
  min,
  max,
  step,
  decimals = 0,
  label,
  className,
}: {
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  /** What it sets, for screen readers: "Target SGPA". */
  label: string;
  className?: string;
}) {
  // The value a held button steps from: ahead of the props until the parent re-renders.
  const latest = useRef(value);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  const release = () => window.clearTimeout(timer.current);
  useEffect(() => release, []);

  function nudge(dir: 1 | -1) {
    const next = Math.min(max, Math.max(min, Number((latest.current + dir * step).toFixed(decimals))));
    if (next === latest.current) return release();
    latest.current = next;
    onChange(next);
  }

  function hold(dir: 1 | -1) {
    nudge(dir);
    const again = () => {
      nudge(dir);
      timer.current = window.setTimeout(again, HOLD_EVERY);
    };
    timer.current = window.setTimeout(again, HOLD_DELAY);
  }

  const button = (dir: 1 | -1, Icon: LucideIcon) => (
    <motion.button
      type="button"
      aria-label={`${dir > 0 ? "Raise" : "Lower"} ${label}`}
      disabled={dir > 0 ? value >= max : value <= min}
      whileTap={{ scale: 0.9 }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        haptic();
        hold(dir);
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      // A pointer already stepped on its way down; Enter and Space arrive as a click with no detail.
      onClick={(e) => e.detail === 0 && nudge(dir)}
      onContextMenu={(e) => e.preventDefault()}
      className="flex h-9 w-9 touch-manipulation select-none items-center justify-center rounded-xl bg-surface text-ink [-webkit-touch-callout:none] disabled:opacity-35"
    >
      <Icon className="h-4 w-4" strokeWidth={2.5} />
    </motion.button>
  );

  return (
    <div role="group" aria-label={label} className={cn("flex shrink-0 items-center rounded-2xl bg-surface-2 p-1", className)}>
      {button(-1, Minus)}
      <output aria-live="polite" className="min-w-14 text-center text-lg font-bold leading-none">
        <RollingNumber value={value} decimals={decimals} />
      </output>
      {button(1, Plus)}
    </div>
  );
}
