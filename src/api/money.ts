/**
 * Money's rows (migration 074, docs/money.md): the entries the Mac writes from ICICI's texts and
 * emails and the ones I log by hand, the rules one tap teaches, and the settings.
 */

import { supabase } from "@/lib/supabase";
import type { Insert, Row } from "@/lib/database";
import { isMissingTable, throwIf } from "@/api/db";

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
  const { data, error } = await supabase.from("money_settings").select("budget_paise, categories, card_in_use").eq("device_id", pin).maybeSingle();
  if (!isMissingTable(error)) throwIf(error);
  return data;
}

/** A payment logged by hand. Its id comes from the client, so the row on screen is the row stored. */
export async function addMoneyEntry(pin: string, entry: Insert<"money_entries"> & { id: string }): Promise<void> {
  const { error } = await supabase.from("money_entries").insert({ ...entry, device_id: pin });
  throwIf(error);
}

export async function updateMoneyEntry(id: string, patch: Pick<Partial<MoneyEntry>, "category" | "note">): Promise<void> {
  const { error } = await supabase.from("money_entries").update(patch).eq("id", id);
  throwIf(error);
}

export async function deleteMoneyEntry(id: string): Promise<void> {
  const { error } = await supabase.from("money_entries").delete().eq("id", id);
  throwIf(error);
}

/** Writes each rule's category and nothing else of it: a person or monthly already set stays. */
export async function setRuleCategories(pin: string, rows: { party_key: string; category: string }[]): Promise<void> {
  const { error } = await supabase
    .from("money_rules")
    .upsert(rows.map((r) => ({ device_id: pin, ...r })), { onConflict: "device_id,party_key" });
  throwIf(error);
}

/** Every Money row the account holds, for the export. */
export async function fetchMoneyBackup(pin: string) {
  const [entries, rules, upcoming, subscriptions, settings] = await Promise.all([
    fetchMoneyEntries(pin),
    fetchMoneyRules(pin),
    supabase.from("money_upcoming").select("key, due, amount_paise, party").eq("device_id", pin),
    supabase
      .from("money_subscriptions")
      .select("ref, party, currency, max_amount, frequency, starts, ends, ended_on")
      .eq("device_id", pin),
    fetchMoneySettings(pin),
  ]);
  for (const { error } of [upcoming, subscriptions]) if (!isMissingTable(error)) throwIf(error);
  return {
    money_entries: entries,
    money_rules: rules,
    money_upcoming: (upcoming.data ?? []) as MoneyUpcoming[],
    money_subscriptions: (subscriptions.data ?? []) as MoneySubscription[],
    money_settings: settings,
  };
}
