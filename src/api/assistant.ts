/** The assistant connector's key (feed_tokens, migrations 047 and 082; supabase/functions/connect). */

import { supabase } from "@/lib/supabase";
import { isMissingTable, throwIf } from "@/api/db";

export interface AssistantKey {
  token: string;
  /** Whether the key also reads Money. */
  money: boolean;
  last_used_at: string | null;
}

const COLUMNS = "token, money, last_used_at";

export async function fetchAssistantKey(pin: string): Promise<AssistantKey | null> {
  const { data, error } = await supabase.from("feed_tokens").select(COLUMNS).eq("device_id", pin).maybeSingle();
  if (isMissingTable(error)) return null;
  throwIf(error);
  return data;
}

/** A new key. The database makes it, so only the PIN is sent. */
export async function makeAssistantKey(pin: string): Promise<AssistantKey> {
  const { data, error } = await supabase.from("feed_tokens").insert({ device_id: pin }).select(COLUMNS).single();
  throwIf(error);
  return data!;
}

export async function setAssistantMoney(pin: string, money: boolean): Promise<void> {
  const { error } = await supabase.from("feed_tokens").update({ money }).eq("device_id", pin);
  throwIf(error);
}

/** Turning it off deletes the key: whatever holds it stops reading at once. */
export async function deleteAssistantKey(pin: string): Promise<void> {
  const { error } = await supabase.from("feed_tokens").delete().eq("device_id", pin);
  throwIf(error);
}
