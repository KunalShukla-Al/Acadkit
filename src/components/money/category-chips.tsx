import { cn } from "@/lib/utils";

/** One tap picks a category; the one in use is pressed. */
export function CategoryChips({ categories, value, onPick }: { categories: string[]; value: string | null; onPick: (category: string) => void }) {
  return (
    <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
      {categories.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={c === value}
          onClick={() => onPick(c)}
          className={cn(
            "h-9 rounded-xl px-3 text-sm font-semibold transition-colors",
            c === value ? "bg-accent/15 text-accent-deep ring-1.5 ring-inset ring-accent" : "bg-surface-2 text-ink hover:bg-surface-2/70"
          )}
        >
          {c}
        </button>
      ))}
    </div>
  );
}
