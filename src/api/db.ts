/** What the query modules share: throwing on an error, telling a missing table apart, and swapping a PIN's rows. */

import { supabase } from "@/lib/supabase";

export function throwIf(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

/** The table isn't there at all: a project that hasn't run its migration. */
export function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/** Delete rows by id, a hundred at a time: every id rides in the URL. */
export async function deleteIds(
  table: "subjects" | "timetable_slots" | "attendance" | "marks" | "deadlines" | "semester_archives" | "money_entries",
  ids: string[]
): Promise<void> {
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await supabase.from(table).delete().in("id", ids.slice(i, i + 100));
    throwIf(error);
  }
}

/**
 * Swap this PIN's rows in `table` for the ones `insert` writes, inserting before deleting: if the
 * insert is rejected, the old rows are still there. The caller does the insert, so its rows are
 * checked against that table, and passes their ids. Returns how to take the swap back (a failed
 * import runs it): the new rows go and the old ones return as they were.
 */
export async function replaceRows(
  table: "timetable_slots" | "deadlines",
  pin: string,
  ids: string[],
  insert: () => PromiseLike<{ error: { message: string } | null }>
): Promise<() => Promise<void>> {
  const { data: old, error } = await supabase.from(table).select("*").eq("device_id", pin);
  throwIf(error);
  const { error: insErr } = await insert();
  throwIf(insErr);
  await deleteIds(table, (old ?? []).map((r) => r.id as string));
  return async () => {
    await deleteIds(table, ids);
    if (!old?.length) return;
    const { error: back } = await supabase.from(table).insert(old as never);
    throwIf(back);
  };
}
