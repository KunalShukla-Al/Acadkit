/**
 * Money's reads and writes (src/api/money.ts). Every write is a named mutation, so one made
 * offline waits in the queue and lands when the phone is back online.
 */

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_CATEGORIES, teach, type Lesson } from "@acadkit/core/money";
import {
  fetchMoneyEntries,
  fetchMoneyRules,
  fetchMoneySettings,
  fetchMoneySubscriptions,
  fetchMoneyUpcoming,
  type EntryPatch,
  type MoneyEntry,
  type MoneyRule,
  type MoneySettings,
  type RuleRow,
} from "@/api/money";
import { useOptimistic, usePin } from "@/hooks/useData";

export function useMoneyEntries() {
  const pin = usePin();
  return useQuery({ queryKey: ["money-entries", pin], queryFn: () => fetchMoneyEntries(pin) });
}

export function useMoneyRules() {
  const pin = usePin();
  return useQuery({ queryKey: ["money-rules", pin], queryFn: () => fetchMoneyRules(pin) });
}

export function useMoneyUpcoming() {
  const pin = usePin();
  return useQuery({ queryKey: ["money-upcoming", pin], queryFn: () => fetchMoneyUpcoming(pin) });
}

export function useMoneySubscriptions() {
  const pin = usePin();
  return useQuery({ queryKey: ["money-subscriptions", pin], queryFn: () => fetchMoneySubscriptions(pin) });
}

/** The settings row, or null before one is written. */
export function useMoneySettings() {
  const pin = usePin();
  return useQuery({ queryKey: ["money-settings", pin], queryFn: () => fetchMoneySettings(pin) });
}

/** The categories in use: the settings row's, or the ones a new row would start with. */
export function useMoneyCategories(): string[] {
  return useMoneySettings().data?.categories ?? DEFAULT_CATEGORIES;
}

/** The monthly budget, in paise; null takes it away. */
export function useSetBudget() {
  const pin = usePin();
  return useOptimistic<number | null, MoneySettings | null>({
    pin,
    root: "money-settings",
    name: "money.budget",
    updater: (old, budget_paise) => ({ categories: DEFAULT_CATEGORIES, card_in_use: false, ...old, budget_paise }),
    errorMessage: "Couldn't save the budget",
  });
}

/** A cash payment, logged by hand. The row is made here, so the queued write and the row on screen are one. */
export function useAddCash() {
  const pin = usePin();
  const add = useOptimistic<MoneyEntry, MoneyEntry[]>({
    pin,
    root: "money-entries",
    name: "money.add",
    updater: (old, row) => [row, ...(old ?? [])],
    errorMessage: "Couldn't add that payment",
  });
  return (v: { amount_paise: number; category: string; date: string }) => {
    const id = crypto.randomUUID();
    add.mutate({
      id,
      key: `manual:${id}`,
      account: "cash",
      direction: "out",
      kind: "cash",
      date: v.date,
      amount_paise: v.amount_paise,
      party: "Cash",
      reverses: null,
      source: "manual",
      category: v.category,
      monthly: null,
      one_off: null,
      settles: null,
      note: null,
      logged_at: new Date().toISOString(),
    });
  };
}

export function useUpdateMoneyEntry() {
  const pin = usePin();
  return useOptimistic<{ id: string; patch: EntryPatch }, MoneyEntry[]>({
    pin,
    root: "money-entries",
    name: "money.update",
    updater: (old, v) => old?.map((e) => (e.id === v.id ? { ...e, ...v.patch } : e)),
    errorMessage: "Couldn't save that",
  });
}

export function useDeleteMoneyEntry() {
  const pin = usePin();
  return useOptimistic<string, MoneyEntry[]>({
    pin,
    root: "money-entries",
    name: "money.delete",
    updater: (old, id) => old?.filter((e) => e.id !== id),
    errorMessage: "Couldn't delete that payment",
  });
}

/**
 * Teach a spend something: its category, or whether it's paid monthly. One logged by hand keeps
 * it on the entry. One from the bank teaches its name instead, so every payment to it follows,
 * however ICICI spells the name.
 */
function useTeach() {
  const pin = usePin();
  const qc = useQueryClient();
  const update = useUpdateMoneyEntry();
  const rules = useOptimistic<RuleRow[], MoneyRule[]>({
    pin,
    root: "money-rules",
    name: "money.teach",
    updater: (old, rows) => {
      const kept = (old ?? []).map((r) => ({ ...r, ...rows.find((t) => t.party_key === r.party_key) }));
      const added = rows
        .filter((t) => !kept.some((k) => k.party_key === t.party_key))
        .map((t) => ({ category: null, monthly: null, person: null, ...t }));
      return [...kept, ...added];
    },
    errorMessage: "Couldn't save that",
  });

  return (entry: MoneyEntry, lesson: Lesson) => {
    if (entry.source === "manual") return update.mutate({ id: entry.id, patch: lesson });
    rules.mutate(teach(entry.party, lesson, qc.getQueryData<MoneyRule[]>(["money-rules", pin]) ?? []));
    // What's set on the entry itself would outrank the rule.
    const field = "category" in lesson ? "category" : "monthly";
    if (entry[field] !== null) update.mutate({ id: entry.id, patch: { [field]: null } });
  };
}

/** Move a spend, and every payment to its name, to a category. */
export function useRecategorise() {
  const teachIt = useTeach();
  return (entry: MoneyEntry, category: string) => teachIt(entry, { category });
}

/** Mark a spend's name as paid monthly (rent), or not. */
export function useSetMonthly() {
  const teachIt = useTeach();
  return (entry: MoneyEntry, monthly: boolean) => teachIt(entry, { monthly });
}
