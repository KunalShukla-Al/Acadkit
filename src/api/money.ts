/**
 * Money's rows (migration 074, docs/money.md): the entries the Mac writes from ICICI's texts and
 * emails and the ones I log by hand, the rules one tap teaches, and the settings.
 */

import { supabase } from "@/lib/supabase";
import type { Insert, Row } from "@/lib/database";
import { isMissingTable, throwIf } from "@/api/db";
import type { Goal } from "@acadkit/core/money";

export type MoneyEntry = Omit<Row<"money_entries">, "device_id">;
export type MoneyRule = Omit<Row<"money_rules">, "device_id">;
export type MoneySettings = Omit<Row<"money_settings">, "device_id">;
export type MoneyUpcoming = Omit<Row<"money_upcoming">, "device_id">;
export type MoneySubscription = Omit<Row<"money_subscriptions">, "device_id">;

const ENTRY_COLUMNS = "id, key, account, direction, kind, date, amount_paise, party, reverses, source, category, monthly, one_off, settles, note, logged_at";

/** Every entry, newest first. A project that hasn't run 074 has none, rather than an error on every visit. */
export async function fetchMoneyEntries(pin: string): Promise<MoneyEntry[]> {
  const { data, error } = await supabase
    .from("money_entries")
    .select(ENTRY_COLUMNS)
    .eq("device_id", pin)
    .order("date", { ascending: false })
    .order("logged_at", { ascending: false });
  if (isMissingTable(error)) return [];
  throwIf(error);
  return (data ?? []) as MoneyEntry[];
}

export async function fetchMoneyRules(pin: string): Promise<MoneyRule[]> {
  const { data, error } = await supabase.from("money_rules").select("party_key, category, monthly, person").eq("device_id", pin);
  if (isMissingTable(error)) return [];
  throwIf(error);
  return data ?? [];
}

/** The settings row, or null before one is written. */
export async function fetchMoneySettings(pin: string): Promise<MoneySettings | null> {
  const { data, error } = await supabase.from("money_settings").select("budget_paise, categories, card_in_use, goals").eq("device_id", pin).maybeSingle();
  if (!isMissingTable(error)) throwIf(error);
  return data;
}

/** A payment logged by hand. Its id comes from the client, so the row on screen is the row stored. */
export async function addMoneyEntry(pin: string, entry: Insert<"money_entries"> & { id: string }): Promise<void> {
  const { error } = await supabase.from("money_entries").insert({ ...entry, device_id: pin });
  throwIf(error);
}

/** What a tap can change on an entry. */
export type EntryPatch = Pick<Partial<MoneyEntry>, "category" | "note" | "monthly" | "one_off" | "settles">;

export async function updateMoneyEntry(id: string, patch: EntryPatch): Promise<void> {
  const { error } = await supabase.from("money_entries").update(patch).eq("id", id);
  throwIf(error);
}

export async function deleteMoneyEntry(id: string): Promise<void> {
  const { error } = await supabase.from("money_entries").delete().eq("id", id);
  throwIf(error);
}

/** A rule's one taught field: its category, whether it's monthly, or the person it is. */
export type RuleRow = { party_key: string } & ({ category: string | null } | { monthly: boolean } | { person: string | null });

/** Writes the field each row carries and nothing else of the rule: what was taught before stays. */
export async function setRules(pin: string, rows: RuleRow[]): Promise<void> {
  const { error } = await supabase
    .from("money_rules")
    .upsert(rows.map((r) => ({ device_id: pin, ...r })), { onConflict: "device_id,party_key" });
  throwIf(error);
}

/** Payments the bank announced, as the Mac read them. */
export async function fetchMoneyUpcoming(pin: string): Promise<MoneyUpcoming[]> {
  const { data, error } = await supabase.from("money_upcoming").select("key, due, amount_paise, party").eq("device_id", pin);
  if (isMissingTable(error)) return [];
  throwIf(error);
  return data ?? [];
}

export async function fetchMoneySubscriptions(pin: string): Promise<MoneySubscription[]> {
  const { data, error } = await supabase
    .from("money_subscriptions")
    .select("ref, party, currency, max_amount, frequency, starts, ends, ended_on")
    .eq("device_id", pin);
  if (isMissingTable(error)) return [];
  throwIf(error);
  return (data ?? []) as MoneySubscription[];
}

/** The monthly budget; null takes it away. A new row gets the table's categories. */
export async function setMoneyBudget(pin: string, budget_paise: number | null): Promise<void> {
  const { error } = await supabase.from("money_settings").upsert({ device_id: pin, budget_paise }, { onConflict: "device_id" });
  throwIf(error);
}

/** Every savings goal, as one list on the settings row. */
export async function setMoneyGoals(pin: string, goals: Goal[]): Promise<void> {
  const { error } = await supabase.from("money_settings").upsert({ device_id: pin, goals }, { onConflict: "device_id" });
  throwIf(error);
}

/** Whether the credit card is in use: its spends count, and its bill is a transfer. */
export async function setMoneyCard(pin: string, card_in_use: boolean): Promise<void> {
  const { error } = await supabase.from("money_settings").upsert({ device_id: pin, card_in_use }, { onConflict: "device_id" });
  throwIf(error);
}

/** Every Money row the account holds, for the export. */
export async function fetchMoneyBackup(pin: string) {
  const [entries, rules, upcoming, subscriptions, settings] = await Promise.all([
    fetchMoneyEntries(pin),
    fetchMoneyRules(pin),
    fetchMoneyUpcoming(pin),
    fetchMoneySubscriptions(pin),
    fetchMoneySettings(pin),
  ]);
  return { money_entries: entries, money_rules: rules, money_upcoming: upcoming, money_subscriptions: subscriptions, money_settings: settings };
}
