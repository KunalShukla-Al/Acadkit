import { useState } from "react";
import { categoryOf, hasCategory, isMonthly, rupees, type Rule } from "@acadkit/core/money";
import type { MoneyEntry } from "@/api/money";
import { CategoryChips } from "@/components/money/category-chips";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useDialog } from "@/hooks/useDialog";
import { useDeleteMoneyEntry, useRecategorise, useSetMonthly, useUpdateMoneyEntry } from "@/hooks/useMoney";
import { useResetOn } from "@/hooks/useResetOn";
import { describeEntry, nameOf } from "@/lib/money";

/** One entry: its category, whether it's monthly or a one-off, a note, and for one logged by hand, deleting it. */
export function EntrySheet({
  entry,
  rules,
  categories,
  onClose,
}: {
  entry: MoneyEntry | null;
  rules: Rule[];
  categories: string[];
  onClose: () => void;
}) {
  const dialog = useDialog();
  const recategorise = useRecategorise();
  const setMonthly = useSetMonthly();
  const update = useUpdateMoneyEntry();
  const remove = useDeleteMoneyEntry();
  const [note, setNote] = useState("");

  useResetOn(entry?.id ?? null, () => setNote(entry?.note ?? ""));

  const saveNote = () => {
    if (!entry || note.trim() === (entry.note ?? "")) return;
    update.mutate({ id: entry.id, patch: { note: note.trim() || null } });
  };
  const close = () => {
    saveNote();
    onClose();
  };

  return (
    <Sheet
      open={entry !== null}
      onOpenChange={(o) => !o && close()}
      title={entry ? nameOf(entry) : ""}
      description={entry ? describeEntry(entry) : undefined}
    >
      {entry && (
        <div className="space-y-4">
          <p className="tabular text-3xl font-extrabold tracking-tight">
            {entry.direction === "in" && "+"}
            {rupees(entry.amount_paise)}
          </p>

          {hasCategory(entry) && (
            <div className="space-y-2">
              <CategoryChips categories={categories} value={categoryOf(entry, rules)} onPick={(c) => recategorise(entry, c)} />
              {entry.source !== "manual" && (
                <p className="text-xs text-muted">Every payment to {nameOf(entry)} moves with it, however ICICI spells the name.</p>
              )}
            </div>
          )}

          {entry.direction === "out" && entry.kind !== "transfer" && (
            <div className="space-y-3">
              {!entry.one_off && (
                <Toggle
                  label="Paid every month"
                  hint={entry.source === "manual" ? "Set aside on the 1st." : `Set aside on the 1st, for every payment to ${nameOf(entry)}.`}
                  checked={isMonthly(entry, rules)}
                  onChange={(on) => setMonthly(entry, on)}
                />
              )}
              <Toggle
                label="One-off"
                hint="Counts in spent, outside the budget."
                checked={entry.one_off === true}
                onChange={(one_off) => update.mutate({ id: entry.id, patch: { one_off } })}
              />
            </div>
          )}

          <Field label="Note">
            <Input value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} onBlur={saveNote} placeholder="What it was for" />
          </Field>

          {entry.source === "manual" && (
            <Button
              type="button"
              variant="danger"
              className="w-full"
              onClick={async () => {
                const ok = await dialog.confirm({
                  title: "Delete this payment?",
                  body: "It was logged by hand, so nothing brings it back.",
                  confirmLabel: "Delete payment",
                  destructive: true,
                });
                if (!ok) return;
                remove.mutate(entry.id);
                onClose();
              }}
            >
              Delete
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="mt-0.5 block text-xs text-muted">{hint}</span>
      </span>
      <Switch checked={checked} onChange={onChange} label={label} tone="accent" />
    </div>
  );
}
