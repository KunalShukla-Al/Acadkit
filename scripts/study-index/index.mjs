/** Keep the search index (study_chunks, migration 030) in step with the study folder. */
import { chunkPages, fitPassages, titleFor } from "./chunk.mjs";
import { coverageReport } from "./coverage.mjs";
import { embedTexts } from "./embed.mjs";
import { cachedText, extractText, extractable } from "./text.mjs";

/** Formats whose pages mean something to open at. */
const PAGED = new Set(["pdf", "pptx"]);
/** Passages per file, at most: a long book's are spread over all of it (fitPassages). */
const MAX_CHUNKS_PER_FILE = 400;
const INSERT_BATCH = 100;
/**
 * Files indexed at once. Most files are a handful of passages, so one at
 * a time spent the run waiting on round trips: the first full index took
 * over two hours that way. Each file still writes all or nothing.
 */
const FILE_CONCURRENCY = 3;

const shaOf = (key) => key.slice(key.lastIndexOf("/") + 1).split(".")[0];
const missingTable = (e) => e?.code === "42P01" || e?.code === "PGRST205";

/** The file keys that already have passages. */
async function indexedKeys(supabase, pin) {
  const keys = new Set();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("study_chunks")
      .select("file_key")
      .eq("device_id", pin)
      .eq("chunk_index", 0)
      .range(from, from + 999);
    if (error) throw error;
    for (const r of data) keys.add(r.file_key);
    if (data.length < 1000) break;
  }
  return keys;
}

/**
 * A long paged file indexed when only its first passages were kept: its last indexed page falls
 * short of where its passages reach now. Re-cut once, it matches, so this asks again only of
 * long files.
 */
async function stopsShort(supabase, pin, f) {
  if (!PAGED.has(f.ext)) return false;
  const text = cachedText(shaOf(f.key));
  if (!text?.pages || chunkPages(text.pages).length <= MAX_CHUNKS_PER_FILE) return false;
  const { chunks } = fitPassages(text.pages, MAX_CHUNKS_PER_FILE);
  const { data, error } = await supabase
    .from("study_chunks")
    .select("page")
    .eq("device_id", pin)
    .eq("file_key", f.key)
    .order("chunk_index", { ascending: false })
    .limit(1);
  if (error) throw error;
  return (data[0]?.page ?? 0) < chunks[chunks.length - 1].page;
}

export async function indexStudyFolder({ supabase, pin, files, reindex = false, dryRun = false, log = console.log }) {
  let indexed;
  try {
    indexed = await indexedKeys(supabase, pin);
  } catch (err) {
    if (missingTable(err)) {
      log("Search index: skipped — run migration 030 (study search) first.");
      return null;
    }
    throw err;
  }

  // One entry per content: the same file in two folders is indexed once.
  const byKey = new Map();
  for (const f of files) if (extractable(f.ext) && !byKey.has(f.key)) byKey.set(f.key, f);
  // A file kept from the last sync (no bytes this run) keeps its passages as they are.
  const todo = [...byKey.values()].filter((f) => f.full && (reindex || !indexed.has(f.key)));
  for (const f of byKey.values()) if (f.full && !todo.includes(f) && (await stopsShort(supabase, pin, f))) todo.push(f);
  const gone = [...indexed].filter((k) => !byKey.has(k));
  log(`Search index: ${byKey.size} readable files · ${todo.length} to index · ${gone.length} to drop`);
  if (dryRun) return { todo: todo.length, gone: gone.length };

  const noText = [];
  /** Files the database refused (bad data in one file), named and skipped rather than ending the run. */
  const rejected = [];
  /** Files that wouldn't read (scripts/study-index/text.mjs), tried again in a week. */
  const unread = [];
  const added = new Set();
  const noTextKeys = new Set();
  const refusedKeys = new Set();
  const failedKeys = new Set();
  let passages = 0;
  let done = 0;
  const queue = [...todo];
  async function indexOne(f) {
    const { pages, ocr, failed } = await extractText(f.full, f.ext, shaOf(f.key));
    if (failed) {
      done++;
      unread.push(`${f.path} (${failed === "slow" ? "took over 10 minutes" : "wouldn't open"})`);
      failedKeys.add(f.key);
      return;
    }
    const { chunks } = fitPassages(pages, MAX_CHUNKS_PER_FILE);
    if (chunks.length === 0) {
      done++;
      noText.push(f.path);
      noTextKeys.add(f.key);
      return;
    }
    // Inside its own folder: "SRM_Sem4/Artificial_Intelligence/…" is titled by its subject, not "SRM Sem4".
    const title = titleFor(f.rel ?? f.path);
    const paged = PAGED.has(f.ext);
    const vectors = await embedTexts(chunks.map((c) => `${title}${paged ? ` (p. ${c.page})` : ""}\n${c.content}`));

    const { error: delErr } = await supabase.from("study_chunks").delete().eq("device_id", pin).eq("file_key", f.key);
    if (delErr) throw delErr;
    const rows = chunks.map((c, i) => ({
      device_id: pin,
      file_key: f.key,
      chunk_index: c.index,
      page: paged ? c.page : null,
      content: c.content,
      embedding: vectors[i],
    }));
    try {
      for (let i = 0; i < rows.length; i += INSERT_BATCH) {
        const { error } = await supabase.from("study_chunks").insert(rows.slice(i, i + INSERT_BATCH));
        if (error) throw error;
      }
    } catch (err) {
      // All or nothing: a half-written file would look indexed next time.
      await supabase.from("study_chunks").delete().eq("device_id", pin).eq("file_key", f.key);
      // Bad data in one file (Postgres code 22xxx) is that file's problem,
      // not the run's; anything else - network, auth - stops the run.
      if (!String(err?.code ?? "").startsWith("22")) throw err;
      done++;
      rejected.push(`${f.path} (${err.message})`);
      refusedKeys.add(f.key);
      log(`  ✗ ${done}/${todo.length} ${f.path} — skipped: ${err.message}`);
      return;
    }
    passages += rows.length;
    added.add(f.key);
    done++;
    const scanned = ocr.some(Boolean) ? " (OCR)" : "";
    log(`  ✓ ${done}/${todo.length} ${f.path} — ${rows.length} passages${scanned}`);
  }
  await Promise.all(
    Array.from({ length: Math.min(FILE_CONCURRENCY, queue.length) }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) await indexOne(f);
    })
  );

  for (let i = 0; i < gone.length; i += 100) {
    const { error } = await supabase.from("study_chunks").delete().eq("device_id", pin).in("file_key", gone.slice(i, i + 100));
    if (error) throw error;
  }

  if (noText.length) log(`  No readable text in ${noText.length} file(s): ${noText.slice(0, 5).join(", ")}${noText.length > 5 ? "…" : ""}`);
  if (rejected.length) log(`  Skipped ${rejected.length} file(s) the database refused: ${rejected.join("; ")}`);
  if (unread.length) log(`  Couldn't read ${unread.length} file(s), trying again in a week: ${unread.join("; ")}`);
  log(`Search index: ${passages} passages added from ${todo.length - noText.length - rejected.length - unread.length} files, ${gone.length} files dropped.`);
  const now = new Set([...indexed, ...added].filter((k) => !refusedKeys.has(k) && byKey.has(k)));
  // Read in part: thinned to the budget, or a scan past the OCR budget. From the text cache, so a
  // file indexed in an earlier run counts too.
  const part = new Set(
    [...now].filter((k) => {
      const text = cachedText(shaOf(k));
      return Boolean(text?.skipped) || (text?.pages && fitPassages(text.pages, MAX_CHUNKS_PER_FILE).part);
    })
  );
  const coverage = coverageReport(files, { indexed: now, noText: noTextKeys, refused: refusedKeys, failed: failedKeys, part });
  const read = todo.length - noText.length - rejected.length - unread.length;
  return { indexed: read, passages, dropped: gone.length, noText, rejected, unread, coverage };
}
