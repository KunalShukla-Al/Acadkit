import { useState } from "react";
import { toPaise } from "@acadkit/core/icici";
import { retimeGoal, rupees, type Goal, type GoalMonth } from "@acadkit/core/money";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { NumberPad } from "@/components/ui/number-pad";
import { Sheet } from "@/components/ui/sheet";
import { useDialog } from "@/hooks/useDialog";
import { useMoneyGoals, useSetGoals } from "@/hooks/useMoney";
import { useResetOn } from "@/hooks/useResetOn";
import { applyKey, padInput } from "@/lib/numberPad";

/** Each goal: saved against its target, and this month's share set aside on the 1st. */
export function Goals({ goals, onOpen }: { goals: GoalMonth[]; onOpen: (id: string) => void }) {
  if (goals.length === 0) return null;
  return (
    <section aria-labelledby="money-goals" className="space-y-1.5">
      <h2 id="money-goals" className="px-1 text-sm font-bold">
        Goals
      </h2>
      <ul className="card divide-y px-4">
        {goals.map(({ goal, share, saved }) => (
          <li key={goal.id}>
            <button type="button" className="block w-full py-3 text-left" onClick={() => onOpen(goal.id)}>
              <span className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{goal.name}</span>
                <span className="tabular shrink-0 text-sm font-semibold">
                  {rupees(saved)}
                  <span className="text-muted"> of {rupees(goal.target_paise)}</span>
                </span>
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                {saved >= goal.target_paise ? "Reached" : `${rupees(share)} set aside this month`}
              </span>
              <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line/10">
                <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.min(100, (saved / goal.target_paise) * 100)}%` }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type PadFor = "target" | "monthly" | null;

/** A new goal, or one to change or remove: a name, a target, and what's set aside each month. */
export function GoalSheet({ open, id, today, onClose }: { open: boolean; id: string | null; today: string; onClose: () => void }) {
  const goals = useMoneyGoals();
  const save = useSetGoals();
  const dialog = useDialog();
  const goal = goals.find((g) => g.id === id) ?? null;
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [monthly, setMonthly] = useState("");
  const [pad, setPad] = useState<PadFor>(null);

  useResetOn(open || null, () => {
    setName(goal?.name ?? "");
    setTarget(goal ? String(goal.target_paise / 100) : "");
    setMonthly(goal ? String(goal.monthly_paise / 100) : "");
    setPad(null);
  });

  const amount = (v: string) => (/^\d+$/.test(v) ? toPaise(v) : 0);
  const targetPaise = amount(target);
  const monthlyPaise = amount(monthly);
  const ready = name.trim() !== "" && targetPaise > 0 && monthlyPaise > 0;

  const submit = () => {
    if (!ready) return;
    const named = { name: name.trim().slice(0, 40), target_paise: targetPaise };
    const next: Goal = goal
      ? { ...(monthlyPaise === goal.monthly_paise ? goal : retimeGoal(goal, monthlyPaise, today)), ...named }
      : { id: crypto.randomUUID(), ...named, monthly_paise: monthlyPaise, from: `${today.slice(0, 7)}-01`, saved_paise: 0 };
    save.mutate(goal ? goals.map((g) => (g.id === goal.id ? next : g)) : [...goals, next]);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={goal ? goal.name : "New goal"}
      description="Set aside on the 1st like a monthly payment, until it reaches the target."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Name">
          <Input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onFocus={() => setPad(null)} placeholder="Laptop" autoFocus={!goal} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Target">
            <Input {...padInput(() => setPad("target"))} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="₹0" />
          </Field>
          <Field label="Each month">
            <Input {...padInput(() => setPad("monthly"))} value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="₹0" />
          </Field>
        </div>
        <NumberPad open={pad !== null} point={false} onKey={(key) => (pad === "target" ? setTarget : setMonthly)((v) => applyKey(v, key))} />
        <Button type="submit" className="w-full" disabled={!ready}>
          {ready ? `Save ${rupees(monthlyPaise)} a month` : "Save"}
        </Button>
        {goal && (
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={async () => {
              const ok = await dialog.confirm({
                title: `Remove ${goal.name}?`,
                body: "It stops being set aside from this month.",
                confirmLabel: "Remove",
                destructive: true,
              });
              if (!ok) return;
              save.mutate(goals.filter((g) => g.id !== goal.id));
              onClose();
            }}
          >
            Remove goal
          </Button>
        )}
      </form>
    </Sheet>
  );
}
