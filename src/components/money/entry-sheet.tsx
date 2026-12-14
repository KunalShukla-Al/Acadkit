import { useState } from "react";
import { categoryOf, hasCategory, isCardBill, isMonthly, isTransferKind, personOf, rupees, type Role, type Rule } from "@acadkit/core/money";
import { addDays, formatDate, todayISO } from "@acadkit/core/dates";
import type { MoneyEntry } from "@/api/money";
import { CategoryChips } from "@/components/money/category-chips";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/money/toggle";
import { useDialog } from "@/hooks/useDialog";
import { useDeleteMoneyEntry, useRecategorise, useSetMonthly, useSetPerson, useUpdateMoneyEntry } from "@/hooks/useMoney";
import { useResetOn } from "@/hooks/useResetOn";
import { dayLabel, describeEntry, nameOf } from "@/lib/money";

/** How far back a credit looks for the payment it pays back, and how many it offers. */
const PAYBACK_DAYS = 31;
const PAYBACK_SHOWN = 8;

/**
 * One entry: its category (or, for a transfer, whether it counts as spending), whether it's
 * monthly or a one-off, whether its name is a person, the payment a credit pays back, a note,
 * and for one logged by hand, deleting it.
 */
export function EntrySheet({
  entry,
  entries,
  roles,
  rules,
  categories,
  onClose,
}: {
  entry: MoneyEntry | null;
  entries: MoneyEntry[];
  roles: Map<string, Role>;
  rules: Rule[];
  categories: string[];
  onClose: () => void;
}) {
  const dialog = useDialog();
  const recategorise = useRecategorise();
  const setMonthly = useSetMonthly();
  const setPerson = useSetPerson();
  const update = useUpdateMoneyEntry();
  const remove = useDeleteMoneyEntry();
  const [note, setNote] = useState("");
  const [asSpend, setAsSpend] = useState(false);
  const [picking, setPicking] = useState(false);

  useResetOn(entry?.id ?? null, () => {
    setNote(entry?.note ?? "");
    setAsSpend(false);
    setPicking(false);
  });

  const saveNote = () => {
    if (!entry || note.trim() === (entry.note ?? "")) return;
    update.mutate({ id: entry.id, patch: { note: note.trim() || null } });
  };
  const close = () => {
    saveNote();
    onClose();
  };

  const role = entry ? roles.get(entry.id) : undefined;
  const today = todayISO();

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

          {role === "cancelled" && <p className="text-sm text-muted">ICICI reversed this payment, so it counts nowhere.</p>}
          {role === "reversal" && <p className="text-sm text-muted">{reversalLine(entry, entries)}</p>}

          {role === "card" && (
            <p className="text-sm text-muted">
              The credit card isn't in use, so this counts nowhere: its bill counts when it's paid. Using the card again? Switch it on under Budget.
            </p>
          )}
          {role === "transfer" && isCardBill(entry) && (
            <p className="text-sm text-muted">The credit card is in use, so its spends count and its bill is a transfer.</p>
          )}

          {role === "transfer" &&
            !isCardBill(entry) &&
            (asSpend ? (
              <div className="space-y-2">
                <CategoryChips categories={categories} value={null} onPick={(c) => recategorise(entry, c)} />
                <p className="text-xs text-muted">Only this transfer: the next one to {nameOf(entry)} stays a transfer.</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted">A transfer stays outside spent and the budget.</p>
                <Button type="button" variant="secondary" size="sm" onClick={() => setAsSpend(true)}>
                  Count as spending
                </Button>
              </div>
            ))}

          {hasCategory(entry) && role !== "cancelled" && role !== "card" && !(role === "transfer" && isCardBill(entry)) && (
            <div className="space-y-2">
              <CategoryChips categories={categories} value={categoryOf(entry, rules)} onPick={(c) => recategorise(entry, c)} />
              {isTransferKind(entry) ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => recategorise(entry, null)}>
                  Back to a transfer
                </Button>
              ) : (
                entry.source !== "manual" && (
                  <p className="text-xs text-muted">Every payment to {nameOf(entry)} moves with it, however ICICI spells the name.</p>
                )
              )}
            </div>
          )}

          {role === "spend" && (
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

          {entry.source !== "manual" && (entry.kind === "upi" || entry.kind === "transfer") && (
            <Toggle
              label="A person"
              hint="Their payments file under People, and what they send counts in their balance."
              checked={personOf(entry.party, rules) !== null}
              onChange={(on) => setPerson(entry, on ? nameOf(entry) : null)}
            />
          )}

          {entry.direction === "in" && role !== "reversal" && (
            <PaysBack
              entry={entry}
              settled={entry.settles ? (entries.find((e) => e.id === entry.settles) ?? null) : null}
              candidates={entries
                .filter((e) => roles.get(e.id) === "spend" && e.date <= entry.date && e.date >= addDays(entry.date, -PAYBACK_DAYS))
                .sort((a, b) => b.date.localeCompare(a.date))}
              picking={picking}
              today={today}
              onPick={() => setPicking(true)}
              onSettle={(settles) => {
                update.mutate({ id: entry.id, patch: { settles } });
                setPicking(false);
              }}
            />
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

/** "Cancels the ₹70 payment to A CAFE on Tue, 6 Oct." */
function reversalLine(entry: MoneyEntry, entries: MoneyEntry[]): string {
  const payment = entries.find((e) => e.key === entry.reverses);
  if (!payment) return "Cancels a payment from before Money started reading.";
  return `Cancels the ${rupees(payment.amount_paise)} payment to ${nameOf(payment)} on ${formatDate(payment.date, { weekday: "short" })}.`;
}

/** A credit that pays back one payment comes off it, and stays out of the person's balance. */
function PaysBack({
  entry,
  settled,
  candidates,
  picking,
  today,
  onPick,
  onSettle,
}: {
  entry: MoneyEntry;
  settled: MoneyEntry | null;
  candidates: MoneyEntry[];
  picking: boolean;
  today: string;
  onPick: () => void;
  onSettle: (id: string | null) => void;
}) {
  const label = (e: MoneyEntry) => `${nameOf(e)} · ${dayLabel(e.date, today)}`;

  if (entry.settles) {
    return (
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Pays back</span>
          <span className="tabular mt-0.5 block text-xs text-muted">
            {settled ? `${label(settled)} · ${rupees(settled.amount_paise)}` : "A payment no longer listed"}
          </span>
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => onSettle(null)}>
          Clear
        </Button>
      </div>
    );
  }
  if (!picking) {
    return (
      <Button type="button" variant="secondary" size="sm" onClick={onPick}>
        Pays back a payment
      </Button>
    );
  }
  return (
    <div role="group" aria-label="Pays back" className="space-y-2">
      <p className="text-xs text-muted">It comes off that payment's spending, and out of the person's balance.</p>
      {candidates.length === 0 ? (
        <p className="text-sm text-muted">No payments in the month before it.</p>
      ) : (
        <ul className="divide-y rounded-2xl bg-surface-2 px-3">
          {candidates.slice(0, PAYBACK_SHOWN).map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => onSettle(e.id)} className="flex w-full items-center gap-3 py-2.5 text-left">
                <span className="min-w-0 flex-1 truncate text-sm">{label(e)}</span>
                <span className="tabular shrink-0 text-sm font-semibold">{rupees(e.amount_paise)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
