import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn, haptic } from "@/lib/utils";

const digits = (s: string, max: number) => s.replace(/\D/g, "").slice(0, String(max).length);

/**
 * A whole number typed in place. It saves as it's typed; while it has focus
 * it holds the typed text, so clearing it to type a new number doesn't snap
 * back to 0 in between.
 */
export function NumberField({
  value,
  onChange,
  max,
  label,
  className,
}: {
  value: number;
  onChange: (next: number) => void;
  max: number;
  label: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      value={draft ?? String(value)}
      onFocus={(e) => {
        setDraft(String(value));
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const t = digits(e.target.value, max);
        setDraft(t);
        if (t !== "") onChange(Math.min(max, Number(t)));
      }}
      onBlur={() => {
        if (draft === "") onChange(0);
        setDraft(null);
      }}
      className={cn("tabular h-11 rounded-xl border bg-surface-2/60 text-center text-xl text-ink focus:bg-surface", className)}
    />
  );
}

/** A count with −1 and +1 either side, for logging in the moment. */
export function CountRow({
  label,
  value,
  max,
  onStep,
  onSet,
}: {
  label: string;
  value: number;
  max: number;
  onStep: (by: 1 | -1) => void;
  onSet: (next: number) => void;
}) {
  const step = (by: 1 | -1) => {
    haptic();
    onStep(by);
  };
  return (
    <div className="flex items-center gap-2 py-2.5">
      <span className="flex-1 text-sm font-semibold">{label}</span>
      <Button type="button" variant="secondary" size="icon" aria-label={`${label}, minus one`} disabled={value <= 0} onClick={() => step(-1)}>
        −1
      </Button>
      <NumberField label={label} value={value} max={max} onChange={onSet} className="w-16" />
      <Button type="button" variant="secondary" size="icon" aria-label={`${label}, plus one`} disabled={value >= max} onClick={() => step(1)}>
        +1
      </Button>
    </div>
  );
}

/**
 * A number saved when the field is left, or cleared when it's left blank.
 * Saving as it's typed would save 7 on the way to 72.
 */
export function SettledField({
  title,
  label,
  value,
  onSave,
  unit,
  prefix,
  decimals = false,
}: {
  /** What the row says: "Weight". */
  title: string;
  /** What a screen reader says, with its context: "Weight, week of 5 Oct, kg". */
  label: string;
  value: number | null;
  onSave: (next: number | null) => void;
  unit?: string;
  prefix?: string;
  decimals?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === null ? "" : String(value);
  const commit = () => {
    if (draft === null || draft === shown) return setDraft(null);
    const t = draft.trim().replace(",", ".");
    const n = t === "" ? null : Number(t);
    if (n === null || Number.isFinite(n)) onSave(n);
    setDraft(null);
  };
  return (
    <label className="flex items-center gap-2">
      <span className="flex-1 text-sm font-semibold">{title}</span>
      {prefix && <span className="text-sm text-muted">{prefix}</span>}
      <input
        type="text"
        inputMode={decimals ? "decimal" : "numeric"}
        autoComplete="off"
        aria-label={label}
        placeholder="–"
        value={draft ?? shown}
        onFocus={() => setDraft(shown)}
        onChange={(e) => setDraft(e.target.value.replace(decimals ? /[^\d.,]/g : /\D/g, "").slice(0, 7))}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="tabular h-10 w-20 rounded-xl border bg-surface-2/60 text-center text-base text-ink focus:bg-surface"
      />
      {unit && <span className="min-w-6 text-sm text-muted">{unit}</span>}
    </label>
  );
}
