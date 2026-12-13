/**
 * One file's passages written to study_chunks: all or nothing, and tried again
 * from the start when the connection drops.
 *
 * supabase-js retries only reads. A delete or insert whose connection dropped
 * comes back with status 0 ("TypeError: fetch failed"), and on 12 Dec 2026 three
 * of a day's runs stopped that way, each part-way through a dozen files. Writing
 * again from the delete is safe: the rows are unique per (device, file, chunk).
 */
const INSERT_BATCH = 100;

/** Pauses before each new try after a dropped connection. */
export const RETRY_PAUSES_MS = [2_000, 15_000];

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Status 0: no answer from the server at all, so nothing was refused. */
const dropped = (res) => Boolean(res.error) && res.status === 0;

/** Replaces `key`'s passages with `rows`. Returns the last error, or null once written. */
export async function writeChunks(supabase, pin, key, rows, { pauses = RETRY_PAUSES_MS, sleep = pause } = {}) {
  const clear = () => supabase.from("study_chunks").delete().eq("device_id", pin).eq("file_key", key);
  for (let attempt = 0; ; attempt++) {
    let res = await clear();
    for (let i = 0; !res.error && i < rows.length; i += INSERT_BATCH) {
      res = await supabase.from("study_chunks").insert(rows.slice(i, i + INSERT_BATCH));
    }
    if (!res.error) return null;
    // A half-written file would look indexed next time.
    await clear();
    if (!dropped(res) || attempt >= pauses.length) return res.error;
    await sleep(pauses[attempt]);
  }
}
