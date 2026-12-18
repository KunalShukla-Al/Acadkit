/**
 * Everything the connector can read, for one account. It reads with the
 * service role, so row-level security doesn't apply: the PIN is fixed when the
 * reader is made, every query carries it, and no method writes.
 */
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

/** The tables the tools read, each with the columns that order it a page at a time. */
const TABLES = {
  settings: ["device_id"],
  subjects: ["id"],
  timetable_slots: ["id"],
  attendance: ["id"],
  marks: ["id"],
  portal_snapshots: ["id"],
  deadlines: ["id"],
  semester_archives: ["id"],
  classroom_posts: ["id"],
  plan_ticks: ["task_id"],
  syllabus_progress: ["course_code", "unit", "topic"],
  desk_progress: ["item_key"],
  money_entries: ["id"],
  money_rules: ["party_key"],
  money_upcoming: ["key"],
  money_subscriptions: ["ref"],
  money_settings: ["device_id"],
} as const;

export type Table = keyof typeof TABLES;

/** One passage of a study file, as search keeps it (study_chunks, migration 030). */
export interface Passage {
  file_key: string;
  chunk_index: number;
  page: number | null;
  content: string;
}

export interface Reader {
  /** Every row of a table; `since` keeps those on or after a date in its `date` column. */
  rows<T>(table: Table, since?: string): Promise<T[]>;
  /** One of the sync's JSON files in the account's folder, or null when it isn't there. */
  file<T>(name: string): Promise<T | null>;
  /** The passages closest in meaning, among `keys` when given. */
  nearest(query: string, limit: number, keys?: string[]): Promise<Passage[]>;
  /** The passages sharing the query's words. */
  worded(query: string, limit: number): Promise<Passage[]>;
  /** A file's passages on these pages, in order. A file without pages (plain text) counts PLAIN_PAGE passages to a page. */
  passages(key: string, from: number, to: number): Promise<{ passages: Passage[]; lastPage: number }>;
  /** A link that downloads a file for LINK_SECONDS, or null when it isn't there. */
  link(key: string, name: string): Promise<string | null>;
}

const BUCKET = "study-files";
/** PostgREST returns at most this many rows at once (config.toml's max_rows). */
const PAGE_ROWS = 1000;
export const PLAIN_PAGE = 4;
export const LINK_SECONDS = 10 * 60;

const COLUMNS = "file_key, chunk_index, page, content";

function must<T>(what: string, { data, error }: { data: T | null; error: { message: string } | null }): T | null {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

export function supabaseReader(sb: SupabaseClient, pin: string, embed: (text: string) => Promise<number[]>): Reader {
  const bucket = sb.storage.from(BUCKET);
  const chunks = (key: string) => sb.from("study_chunks").select(COLUMNS).eq("device_id", pin).eq("file_key", key);

  return {
    async rows<T>(table: Table, since?: string) {
      const out: T[] = [];
      for (let from = 0; ; from += PAGE_ROWS) {
        let query = sb.from(table).select("*").eq("device_id", pin);
        if (since) query = query.gte("date", since);
        for (const column of TABLES[table]) query = query.order(column);
        const page = must(table, await query.range(from, from + PAGE_ROWS - 1)) ?? [];
        out.push(...(page as T[]));
        if (page.length < PAGE_ROWS) return out;
      }
    },

    async file<T>(name: string) {
      const { data, error } = await bucket.download(`${pin}/${name}`);
      if (error) {
        if (/not.?found|does not exist/i.test(error.message)) return null;
        throw new Error(`${name}: ${error.message}`);
      }
      return JSON.parse(await data.text()) as T;
    },

    async nearest(query, limit, keys) {
      const query_embedding = await embed(query);
      const args = { p_device: pin, query_embedding, match_count: limit };
      const found = keys ? await sb.rpc("match_study_chunks_in", { ...args, p_keys: keys }) : await sb.rpc("match_study_chunks", args);
      return (must("match_study_chunks", found) as Passage[] | null) ?? [];
    },

    async worded(query, limit) {
      return (must("search_study_chunks", await sb.rpc("search_study_chunks", { p_device: pin, query, match_count: limit })) as Passage[] | null) ?? [];
    },

    async passages(key, from, to) {
      const last = must("study_chunks", await chunks(key).not("page", "is", null).order("page", { ascending: false }).limit(1))?.[0] as Passage | undefined;
      if (last) {
        const found = must("study_chunks", await chunks(key).gte("page", from).lte("page", to).order("chunk_index"));
        return { passages: (found ?? []) as Passage[], lastPage: last.page! };
      }
      const end = must("study_chunks", await chunks(key).order("chunk_index", { ascending: false }).limit(1))?.[0] as Passage | undefined;
      if (!end) return { passages: [], lastPage: 0 };
      const found = must("study_chunks", await chunks(key).gte("chunk_index", (from - 1) * PLAIN_PAGE).lt("chunk_index", to * PLAIN_PAGE).order("chunk_index"));
      const passages = ((found ?? []) as Passage[]).map((p) => ({ ...p, page: Math.floor(p.chunk_index / PLAIN_PAGE) + 1 }));
      return { passages, lastPage: Math.floor(end.chunk_index / PLAIN_PAGE) + 1 };
    },

    async link(key, name) {
      const { data, error } = await bucket.createSignedUrl(key, LINK_SECONDS, { download: name });
      return error ? null : data.signedUrl;
    },
  };
}
