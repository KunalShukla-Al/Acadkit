import { rupees, spent, type Role, type Rule } from "@acadkit/core/money";
import type { MoneyEntry } from "@/api/money";
import { Dot } from "@/components/ui/misc";
import { dayLabel, lineOf, nameOf } from "@/lib/money";
import { cn } from "@/lib/utils";

/**
 * One day as a passbook block: its date and what was spent, then each payment. A filled dot marks
 * what counts as spending, like the month bar's ink; an empty one, what doesn't.
 */
export function Day({
  date,
  entries,
  today,
  rules,
  roles,
  back,
  onOpen,
}: {
  date: string;
  entries: MoneyEntry[];
  today: string;
  rules: Rule[];
  roles: Map<string, Role>;
  /** What credits have paid back of each payment. */
  back: Map<string, number>;
  onOpen: (id: string) => void;
}) {
  const total = spent(entries, roles);
  return (
    <section aria-labelledby={`day-${date}`} className="card overflow-hidden">
      <div className="flex items-baseline gap-3 border-b px-4 py-2.5">
        <h2 id={`day-${date}`} className="eyebrow flex-1 text-muted">
          {dayLabel(date, today)}
        </h2>
        {total > 0 && <span className="tabular text-base">{rupees(total)}</span>}
      </div>
      <ul className="divide-y px-4">
        {entries.map((e) => {
          const role = roles.get(e.id)!;
          const counts = role === "spend";
          return (
            <li key={e.id}>
              <button type="button" onClick={() => onOpen(e.id)} className="flex w-full items-center gap-3 py-2.5 text-left">
                <Dot color={counts ? "var(--color-ink)" : "transparent"} className={cn(!counts && "border border-line/30")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{nameOf(e)}</span>
                  <span className="block truncate text-xs text-muted">{lineOf(e, rules, role, back.get(e.id))}</span>
                </span>
                <span
                  className={cn(
                    "tabular shrink-0 text-base",
                    role === "cancelled" && "text-muted line-through",
                    role === "card" && "text-muted",
                    e.direction === "in" && role !== "card" && "text-good-deep"
                  )}
                >
                  {e.direction === "in" && "+"}
                  {rupees(e.amount_paise)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
