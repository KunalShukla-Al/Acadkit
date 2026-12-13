import { useState } from "react";
import { toPaise } from "@acadkit/core/icici";
import { rupees } from "@acadkit/core/money";
import { todayISO } from "@acadkit/core/dates";
import { CategoryChips } from "@/components/money/category-chips";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { NumberPad } from "@/components/ui/number-pad";
import { Sheet } from "@/components/ui/sheet";
import { useAddCash } from "@/hooks/useMoney";
import { useResetOn } from "@/hooks/useResetOn";
import { applyKey, padInput } from "@/lib/numberPad";

/** Whole rupees, or rupees and paise. */
const AMOUNT = /^\d+(\.\d{1,2})?$/;

/** Cash spent today: the amount, a category, then Add. */
export function CashSheet({ open, categories, onClose }: { open: boolean; categories: string[]; onClose: () => void }) {
  const add = useAddCash();
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [pad, setPad] = useState(false);

  useResetOn(open || null, () => {
    setAmount("");
    setCategory(null);
    setPad(false);
  });

  const paise = AMOUNT.test(amount) ? toPaise(amount) : 0;

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title="Cash payment" description="Paid in cash today.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!paise || !category) return;
          add({ amount_paise: paise, category, date: todayISO() });
          onClose();
        }}
      >
        <Field label="Amount">
          <Input {...padInput(() => setPad(true))} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="₹0" autoFocus />
        </Field>
        <NumberPad open={pad} onKey={(key) => setAmount((v) => applyKey(v, key))} />
        {/* The amount comes first, so a category closes the pad and brings Add up from under it. */}
        <CategoryChips
          categories={categories}
          value={category}
          onPick={(c) => {
            setCategory(c);
            setPad(false);
          }}
        />
        <Button type="submit" className="w-full" disabled={!paise || !category}>
          {paise ? `Add ${rupees(paise)}` : "Add"}
        </Button>
      </form>
    </Sheet>
  );
}
