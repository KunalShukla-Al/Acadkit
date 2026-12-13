import { rupees, type Recurring } from "@acadkit/core/money";
import { Sheet } from "@/components/ui/sheet";
import { nameOf, recurringLine } from "@/lib/money";

/** Standing instructions, autopay mandates and payments marked monthly, with what they cost a month. */
export function SubscriptionsSheet({ open, lines, today, onClose }: { open: boolean; lines: Recurring[]; today: string; onClose: () => void }) {
  const perMonth = lines.reduce((sum, l) => sum + (l.perMonth ?? 0), 0);
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Subscriptions"
      description="Standing instructions, autopay mandates, and payments marked monthly."
    >
      {lines.length === 0 ? (
        <p className="text-sm text-muted">None yet. ICICI's texts add standing instructions and mandates; a payment marked monthly adds itself.</p>
      ) : (
        <div className="space-y-3">
          <p className="tabular text-sm font-semibold">{rupees(perMonth)} a month in all</p>
          <ul className="divide-y">
            {lines.map((l) => (
              <li key={l.party} className="py-3">
                <span className="block truncate text-sm font-semibold">{nameOf(l)}</span>
                <span className="tabular mt-0.5 block text-xs text-muted">{recurringLine(l, today)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  );
}
