import { Plus, X } from "lucide-react";
import { rupees } from "@acadkit/core/money";
import { Button } from "@/components/ui/button";
import { useDecideSuggestion, useSuggestions } from "@/hooks/useData";
import { useConfirmPayment } from "@/hooks/useMoney";
import { dayLabel, nameOf } from "@/lib/money";
import type { PaymentSuggestion } from "@/lib/suggestions";

/** Payments the Mac's model read from messages no rule could, each waiting for a yes (docs/money.md). */
export function Proposals({ today }: { today: string }) {
  const { data } = useSuggestions();
  const confirm = useConfirmPayment();
  const decide = useDecideSuggestion();
  const proposals = (data ?? []).filter((s): s is PaymentSuggestion => s.kind === "payment" && s.status === "pending");
  if (proposals.length === 0) return null;

  return (
    <section aria-labelledby="money-proposals" className="card space-y-3 p-4">
      <h2 id="money-proposals" className="text-sm font-bold">
        To confirm
      </h2>
      <p className="text-xs text-muted">Read by your Mac from messages no rule could. Add the ones that are right.</p>
      <ul className="space-y-3">
        {proposals.map((s) => (
          <li key={s.id} className="space-y-2">
            <p className="tabular text-sm">
              <span className="font-semibold">{rupees(s.payload.paise)}</span> {s.payload.direction === "in" ? "from" : "to"}{" "}
              {nameOf(s.payload)} · {dayLabel(s.payload.date, today)}
            </p>
            {s.evidence && <p className="text-xs text-muted">{s.evidence}</p>}
            <div className="flex gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => confirm(s)}>
                <Plus className="h-4 w-4" aria-hidden /> Add
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => decide.mutate({ id: s.id, status: "dismissed" })}>
                <X className="h-4 w-4" aria-hidden /> Dismiss
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
