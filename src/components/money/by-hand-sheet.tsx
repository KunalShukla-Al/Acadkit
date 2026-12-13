import { useState } from "react";
import { toast } from "sonner";
import { toPaise } from "@acadkit/core/icici";
import { rupees } from "@acadkit/core/money";
import { todayISO } from "@acadkit/core/dates";
import { CategoryChips } from "@/components/money/category-chips";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { NumberPad } from "@/components/ui/number-pad";
import { Sheet } from "@/components/ui/sheet";
import { useAddByHand } from "@/hooks/useMoney";
import { useResetOn } from "@/hooks/useResetOn";
import { nameOf } from "@/lib/money";
import { applyKey, padInput } from "@/lib/numberPad";

/** Whole rupees, or rupees and paise. */
const AMOUNT = /^\d+(\.\d{1,2})?$/;

/** A payment today, by hand: the amount, a category, then cash or UPI. */
export function ByHandSheet({ open, categories, onClose }: { open: boolean; categories: string[]; onClose: () => void }) {
  const add = useAddByHand();
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [pad, setPad] = useState(false);

  useResetOn(open || null, () => {
    setAmount("");
    setCategory(null);
    setPad(false);
  });

  const paise = AMOUNT.test(amount) ? toPaise(amount) : 0;
  const ready = paise > 0 && category !== null;
  const log = (way: "cash" | "upi") => {
    if (!ready) return;
    const record = add({ amount_paise: paise, category, date: todayISO(), way });
    if (record) toast(`ICICI's ${rupees(paise)} to ${nameOf(record)} is filed under ${category}`);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Paid by hand"
      description="Cash, or a UPI payment: ICICI's record takes its place when it comes, and keeps the category and note."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          log("cash");
        }}
      >
        <Field label="Amount">
          <Input {...padInput(() => setPad(true))} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="₹0" autoFocus />
        </Field>
        <NumberPad open={pad} onKey={(key) => setAmount((v) => applyKey(v, key))} />
        {/* The amount comes first, so a category closes the pad and brings the buttons up from under it. */}
        <CategoryChips
          categories={categories}
          value={category}
          onPick={(c) => {
            setCategory(c);
            setPad(false);
          }}
        />
        <div className="grid grid-cols-2 gap-2">
          <Button type="submit" disabled={!ready}>
            {paise ? `Cash ${rupees(paise)}` : "Cash"}
          </Button>
          <Button type="button" disabled={!ready} onClick={() => log("upi")}>
            {paise ? `UPI ${rupees(paise)}` : "UPI"}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
