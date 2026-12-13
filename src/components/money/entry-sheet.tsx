import { useState } from "react";
import { categoryOf, hasCategory, rupees, type CategoryRule } from "@acadkit/core/money";
import type { MoneyEntry } from "@/api/money";
import { CategoryChips } from "@/components/money/category-chips";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useDialog } from "@/hooks/useDialog";
import { useDeleteMoneyEntry, useRecategorise, useUpdateMoneyEntry } from "@/hooks/useMoney";
import { useResetOn } from "@/hooks/useResetOn";
import { describeEntry, nameOf } from "@/lib/money";

/** One entry: its category, a note, and for one logged by hand, deleting it. */
export function EntrySheet({
  entry,
  rules,
  categories,
  onClose,
}: {
  entry: MoneyEntry | null;
  rules: CategoryRule[];
  categories: string[];
  onClose: () => void;
}) {
  const dialog = useDialog();
  const recategorise = useRecategorise();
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
