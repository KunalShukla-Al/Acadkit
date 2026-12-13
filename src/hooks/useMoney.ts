/**
 * Money's reads and writes (src/api/money.ts). Every write is a named mutation, so one made
 * offline waits in the queue and lands when the phone is back online.
 */

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_CATEGORIES, teach } from "@acadkit/core/money";
import { fetchMoneyEntries, fetchMoneyRules, fetchMoneySettings, type MoneyEntry, type MoneyRule } from "@/api/money";
import { useOptimistic, usePin } from "@/hooks/useData";

export function useMoneyEntries() {
  const pin = usePin();
  return useQuery({ queryKey: ["money-entries", pin], queryFn: () => fetchMoneyEntries(pin) });
}

export function useMoneyRules() {
  const pin = usePin();
  return useQuery({ queryKey: ["money-rules", pin], queryFn: () => fetchMoneyRules(pin) });
}

/** The categories in use: the settings row's, or the ones a new row would start with. */
export function useMoneyCategories(): string[] {
  const pin = usePin();
  const { data } = useQuery({ queryKey: ["money-settings", pin], queryFn: () => fetchMoneySettings(pin) });
  return data?.categories ?? DEFAULT_CATEGORIES;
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
  return useOptimistic<{ id: string; patch: Pick<Partial<MoneyEntry>, "category" | "note"> }, MoneyEntry[]>({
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
 * Move a spend to a category. One logged by hand keeps it on the entry. One from the bank
 * teaches its merchant instead, so every payment to it moves, however ICICI spells the name.
 */
export function useRecategorise() {
  const pin = usePin();
  const qc = useQueryClient();
  const update = useUpdateMoneyEntry();
  const rules = useOptimistic<{ party_key: string; category: string }[], MoneyRule[]>({
    pin,
    root: "money-rules",
    name: "money.teach",
    updater: (old, rows) => {
      const taught = new Map(rows.map((r) => [r.party_key, r.category]));
      const kept = (old ?? []).map((r) => (taught.has(r.party_key) ? { ...r, category: taught.get(r.party_key)! } : r));
      const added = rows.filter((r) => !kept.some((k) => k.party_key === r.party_key)).map((r) => ({ ...r, monthly: null, person: null }));
      return [...kept, ...added];
    },
    errorMessage: "Couldn't move that payment",
  });

  return (entry: MoneyEntry, category: string) => {
    if (entry.source === "manual") return update.mutate({ id: entry.id, patch: { category } });
    rules.mutate(teach(entry.party, category, qc.getQueryData<MoneyRule[]>(["money-rules", pin]) ?? []));
    // Its own category would outrank the rule.
    if (entry.category !== null) update.mutate({ id: entry.id, patch: { category: null } });
  };
}
