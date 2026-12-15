/** Classroom's materials, which the Mac reads from Classroom's emails (migration 079). */

import type { Row } from "@/lib/database";
import { supabase } from "@/lib/supabase";
import { isMissingTable, throwIf } from "@/api/db";

export type ClassroomPost = Pick<Row<"classroom_posts">, "id" | "subject_code" | "title" | "link" | "posted_at">;

/** Every material of the account, newest first. Each subject's page takes its own. */
export async function fetchClassroomPosts(pin: string): Promise<ClassroomPost[]> {
  const { data, error } = await supabase
    .from("classroom_posts")
    .select("id, subject_code, title, link, posted_at")
    .eq("device_id", pin)
    .order("posted_at", { ascending: false })
    .limit(500);
  // Before migration 079 runs, there are none.
  if (isMissingTable(error)) return [];
  throwIf(error);
  return data ?? [];
}

/** Hide one: the Mac never reads its email again, so it stays gone. */
export async function hideClassroomPost(id: string): Promise<void> {
  const { error } = await supabase.from("classroom_posts").delete().eq("id", id);
  throwIf(error);
}
