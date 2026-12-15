/**
 * Money's reads and writes (src/api/money.ts). Every write is a named mutation, so one made
 * offline waits in the queue and lands when the phone is back online.
 */

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_CATEGORIES, isTransferKind, readGoals, rolesOf, teach, type Goal, type Lesson } from "@acadkit/core/money";
import { bankRecordFor } from "@/lib/money";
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
import { useDecideSuggestion, useOptimistic, usePin } from "@/hooks/useData";
import type { PaymentSuggestion } from "@/lib/suggestions";

export function useMoneyEntries() {
  const pin = usePin();
  return useQuery({ queryKey: ["money-entries", pin], queryFn: () => fetchMoneyEntries(pin) });
}

/**
 * Money's entries and rules as this device last fetched them, never fetching: the tracker reads
 * them and makes no network call. Null until Money has entries here.
 */
export function useMoneyOnDevice() {
  const pin = usePin();
  const entries = useQuery({ queryKey: ["money-entries", pin], queryFn: () => fetchMoneyEntries(pin), enabled: false });
  const rules = useQuery({ queryKey: ["money-rules", pin], queryFn: () => fetchMoneyRules(pin), enabled: false });
  const settings = useQuery({ queryKey: ["money-settings", pin], queryFn: () => fetchMoneySettings(pin), enabled: false });
  const cardInUse = settings.data?.card_in_use ?? false;
  const roles = useMemo(() => (entries.data ? rolesOf(entries.data, rules.data ?? [], cardInUse) : null), [entries.data, rules.data, cardInUse]);
  if (!entries.data?.length || !roles) return null;
  return { entries: entries.data, rules: rules.data ?? [], roles, asOf: entries.dataUpdatedAt };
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
    updater: (old, budget_paise) => ({ categories: DEFAULT_CATEGORIES, card_in_use: false, goals: [], ...old, budget_paise }),
    errorMessage: "Couldn't save the budget",
  });
}

/** Whether the credit card is in use (rolesOf in core Money). */
export function useSetCardInUse() {
  const pin = usePin();
  return useOptimistic<boolean, MoneySettings | null>({
    pin,
    root: "money-settings",
    name: "money.card",
    updater: (old, card_in_use) => ({ categories: DEFAULT_CATEGORIES, budget_paise: null, goals: [], ...old, card_in_use }),
    errorMessage: "Couldn't save that",
  });
}

/** The savings goals, whole ones only. */
export function useMoneyGoals(): Goal[] {
  const goals = useMoneySettings().data?.goals;
  return useMemo(() => readGoals(goals), [goals]);
}

/** Every savings goal, saved as one list. */
export function useSetGoals() {
  const pin = usePin();
  return useOptimistic<Goal[], MoneySettings | null>({
    pin,
    root: "money-settings",
    name: "money.goals",
    updater: (old, goals) => ({ categories: DEFAULT_CATEGORIES, budget_paise: null, card_in_use: false, ...old, goals }),
    errorMessage: "Couldn't save the goal",
  });
}

/**
 * A payment logged by hand: cash, or a UPI payment that ICICI's record fills in once it comes (the
 * Mac's matchPlaceholders). When that record is already here, the category goes on it and no
 * second row is made; it's returned so the sheet can say so. Rows are made here, so the queued
 * write and the row on screen are one.
 */
function useAddEntry() {
  const pin = usePin();
  return useOptimistic<MoneyEntry, MoneyEntry[]>({
    pin,
    root: "money-entries",
    name: "money.add",
    updater: (old, row) => [row, ...(old ?? [])],
    errorMessage: "Couldn't add that payment",
  });
}

export function useAddByHand() {
  const pin = usePin();
  const qc = useQueryClient();
  const update = useUpdateMoneyEntry();
  const add = useAddEntry();
  return (v: { amount_paise: number; category: string; date: string; way: "cash" | "upi" }): MoneyEntry | null => {
    if (v.way === "upi") {
      const record = bankRecordFor(qc.getQueryData<MoneyEntry[]>(["money-entries", pin]) ?? [], v.amount_paise, v.date);
      if (record) {
        update.mutate({ id: record.id, patch: { category: v.category } });
        return record;
      }
    }
    const id = crypto.randomUUID();
    add.mutate({
      id,
      key: `manual:${id}`,
      account: v.way === "cash" ? "cash" : "savings",
      direction: "out",
      kind: v.way === "cash" ? "cash" : "upi",
      date: v.date,
      amount_paise: v.amount_paise,
      party: v.way === "cash" ? "Cash" : "UPI",
      reverses: null,
      source: "manual",
      category: v.category,
      monthly: null,
      one_off: null,
      settles: null,
      note: null,
      logged_at: new Date().toISOString(),
    });
    return null;
  };
}

/**
 * Add a payment the Mac's model proposed, as the Mac would have logged it, and settle the proposal.
 * One a statement has logged since under the same key is only settled.
 */
export function useConfirmPayment() {
  const pin = usePin();
  const qc = useQueryClient();
  const add = useAddEntry();
  const decide = useDecideSuggestion();
  return (s: PaymentSuggestion) => {
    const p = s.payload;
    const logged = (qc.getQueryData<MoneyEntry[]>(["money-entries", pin]) ?? []).some((e) => e.key === p.key);
    if (!logged) {
      add.mutate({
        id: crypto.randomUUID(),
        key: p.key,
        account: p.account,
        direction: p.direction,
        kind: p.kind,
        date: p.date,
        amount_paise: p.paise,
        party: p.party,
        reverses: null,
        source: p.source,
        category: null,
        monthly: null,
        one_off: null,
        settles: null,
        note: null,
        logged_at: p.at,
      });
    }
    decide.mutate({ id: s.id, status: "accepted" });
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
 * Teach an entry something: its category, whether it's paid monthly, or the person it is. One
 * from the bank teaches its name, so every payment to it follows, however ICICI spells the name.
 * One logged by hand keeps it on itself, and so does a transfer's category: one transfer to an
 * account says nothing about the next.
 */
function useTeach() {
  const pin = usePin();
  const qc = useQueryClient();
  const update = useUpdateMoneyEntry();
  const rules = useSetRules();

  return (entry: MoneyEntry, lesson: Lesson) => {
    if ("category" in lesson && (entry.source === "manual" || isTransferKind(entry))) return update.mutate({ id: entry.id, patch: lesson });
    if ("monthly" in lesson && entry.source === "manual") return update.mutate({ id: entry.id, patch: lesson });
    rules.mutate(teach(entry.party, lesson, qc.getQueryData<MoneyRule[]>(["money-rules", pin]) ?? []));
    // What's set on the entry itself would outrank the rule.
    if ("category" in lesson && entry.category !== null) update.mutate({ id: entry.id, patch: { category: null } });
    if ("monthly" in lesson && entry.monthly !== null) update.mutate({ id: entry.id, patch: { monthly: null } });
  };
}

/** Rule rows written as given: merging two people names every spelling of one after the other. */
function useSetRules() {
  const pin = usePin();
  return useOptimistic<RuleRow[], MoneyRule[]>({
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
}

/** Move a spend, and every payment to its name, to a category. A transfer moves alone; null makes it a transfer again. */
export function useRecategorise() {
  const teachIt = useTeach();
  return (entry: MoneyEntry, category: string | null) => teachIt(entry, { category });
}

/** Mark a spend's name as paid monthly (rent), or not. */
export function useSetMonthly() {
  const teachIt = useTeach();
  return (entry: MoneyEntry, monthly: boolean) => teachIt(entry, { monthly });
}

/** Say an entry's name is a person, under that name, or that it isn't. */
export function useSetPerson() {
  const teachIt = useTeach();
  return (entry: MoneyEntry, person: string | null) => teachIt(entry, { person });
}

/** One person under two names: every rule naming `from` names `into` instead. Null says they aren't a person. */
export function useMergePerson() {
  const pin = usePin();
  const qc = useQueryClient();
  const rules = useSetRules();
  return (from: string, into: string | null) => {
    const all = qc.getQueryData<MoneyRule[]>(["money-rules", pin]) ?? [];
    rules.mutate(all.filter((r) => r.person === from).map((r) => ({ party_key: r.party_key, person: into })));
  };
}
