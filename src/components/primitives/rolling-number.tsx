import { useState } from "react";
import { cn } from "@/lib/utils";
import { formatRolling, rollColumns } from "@/lib/rolling";

/**
 * A number whose changed digits roll like an odometer: up as it grows, down
 * as it shrinks, the old digit sliding out as the new one slides in. Under
 * reduced motion it just changes (index.css, .roll-*).
 *
 * The number is in the page once, as text screen readers hear and a copy
 * takes. The columns draw their digits from `data-d`, so none of them adds
 * to the text.
 */
export function RollingNumber({
  value,
  decimals,
  trim,
  className,
}: {
  value: number;
  /** Digits after the point; omitted, the number as it is. */
  decimals?: number;
  /** Drop trailing zeros: 9.60 → "9.6". */
  trim?: boolean;
  className?: string;
}) {
  const [prev, setPrev] = useState(value);
  const [from, setFrom] = useState<number | null>(null);
  if (value !== prev) {
    setFrom(prev);
    setPrev(value);
  }
  const text = formatRolling(value, decimals, trim);
  const up = from === null || value > from;
  const columns = rollColumns(text, from === null ? null : formatRolling(from, decimals, trim));
  return (
    <span className={cn("tabular", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {columns.map((c) =>
          // clip-path clips the roll without making a scroll box, so the digit keeps the line's baseline.
          /\d/.test(c.char) ? (
            <span key={c.key} className="relative inline-block w-[1ch] text-center [clip-path:inset(0)]">
              {c.was !== undefined && (
                <span key={`was-${text}`} data-d={c.was} className={cn("roll-digit absolute inset-0", up ? "roll-out-up" : "roll-out-down")} />
              )}
              <span key={`is-${text}`} data-d={c.char} className={cn("roll-digit inline-block", c.rolled && (up ? "roll-in-up" : "roll-in-down"))} />
            </span>
          ) : (
            <span key={c.key} data-d={c.char} className="roll-digit" />
          )
        )}
      </span>
    </span>
  );
}
