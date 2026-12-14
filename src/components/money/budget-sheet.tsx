import { useState } from "react";
import { toPaise } from "@acadkit/core/icici";
import { rupees } from "@acadkit/core/money";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { NumberPad } from "@/components/ui/number-pad";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/money/toggle";
import { useSetBudget, useSetCardInUse } from "@/hooks/useMoney";
import { useResetOn } from "@/hooks/useResetOn";
import { applyKey, padInput } from "@/lib/numberPad";

/**
 * One amount for the month from the 1st: everything but one-offs and transfers, rent included.
 * Under it, whether the credit card is in use, which decides what of the card counts.
 */
export function BudgetSheet({ open, budget, cardInUse, onClose }: { open: boolean; budget: number | null; cardInUse: boolean; onClose: () => void }) {
  const save = useSetBudget();
  const setCard = useSetCardInUse();
  const [amount, setAmount] = useState("");
  const [pad, setPad] = useState(false);

  useResetOn(open || null, () => {
    setAmount(budget === null ? "" : String(budget / 100));
    setPad(false);
  });

  const paise = /^\d+$/.test(amount) ? toPaise(amount) : 0;

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Monthly budget"
      description="Everything but one-offs and transfers, rent included. Monthly payments are set aside on the 1st."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!paise) return;
          save.mutate(paise);
          onClose();
        }}
      >
        <Field label="Each month">
          <Input {...padInput(() => setPad(true))} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="₹0" autoFocus />
        </Field>
        <NumberPad open={pad} point={false} onKey={(key) => setAmount((v) => applyKey(v, key))} />
        <Button type="submit" className="w-full" disabled={!paise}>
          {paise ? `Save ${rupees(paise)}` : "Save"}
        </Button>
        {budget !== null && (
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => {
              save.mutate(null);
              onClose();
            }}
          >
            No budget
          </Button>
        )}
      </form>
      <div className="mt-5 border-t pt-4">
        <Toggle
          label="Credit card in use"
          hint={cardInUse ? "Its spends count, and its bill is a transfer." : "Its spends don't count; its bill counts as an EMI when it's paid."}
          checked={cardInUse}
          onChange={(on) => setCard.mutate(on)}
        />
      </div>
    </Sheet>
  );
}
