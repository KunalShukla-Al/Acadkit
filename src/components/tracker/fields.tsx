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

/** Kilograms to one decimal, saved when the field is left: typing 72 passes through 7 on the way. */
export function WeightField({ value, onSave, label }: { value: number | null; onSave: (kg: number | null) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === null ? "" : String(value);
  const commit = () => {
    if (draft === null) return;
    const t = draft.trim().replace(",", ".");
    const kg = t === "" ? null : Number(t);
    if (kg === null || Number.isFinite(kg)) onSave(kg);
    setDraft(null);
  };
  return (
    <label className="flex items-center gap-2">
      <span className="flex-1 text-sm font-semibold">Weight</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        placeholder="–"
        value={draft ?? shown}
        onFocus={() => setDraft(shown)}
        onChange={(e) => setDraft(e.target.value.replace(/[^\d.,]/g, "").slice(0, 5))}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="tabular h-10 w-20 rounded-xl border bg-surface-2/60 text-center text-base text-ink focus:bg-surface"
      />
      <span className="w-6 text-sm text-muted">kg</span>
    </label>
  );
}
