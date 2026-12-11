/**
 * How well search finds the answer, on the labelled queries in eval/search-queries.tsv.
 *
 *   npm run search:eval -- index           read, cut and embed STUDY_DIR into the local database
 *   npm run search:eval                    score every query; EVAL.md records the numbers
 *   npm run search:eval -- --save <file>   and write each query's result, one line each
 *   --method vector|text|hybrid            how to search (hybrid takes --k, --w and --every, fuse.ts)
 *   --method course|course-filtered        search within the course of a query's first label, as the
 *                                          subject page does (073), or the global 24 kept to it
 *   --split dev                            only the dev queries: tune there, then check held-out once
 *
 * It runs against the local Supabase (scripts/local-db.sh passes its URL and service key), with
 * the sync's own indexer and the app's own grouping, so it measures what the phone shows.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { CLOSE_MATCH, groupHits } from "../../src/lib/studyFiles.ts";
import { fuseHits } from "./fuse.ts";
import { embedTexts } from "../study-index/embed.mjs";
import { indexStudyFolder } from "../study-index/index.mjs";
import { readCorpus } from "./corpus.mjs";
import { readQueries, scoreQuery, summarize } from "./metrics.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const QUERIES = path.join(here, "../../eval/search-queries.tsv");
/** The evaluation's own PIN in the local database. */
const PIN = "0000";
/** As the app asks (searchStudyFiles). */
const LIMIT = 24;

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};

const dir = process.env.STUDY_DIR;
if (!dir) throw new Error("Set STUDY_DIR to the folder the queries were labelled on.");
const db = createClient(process.env.SEARCH_EVAL_URL, process.env.SEARCH_EVAL_KEY, { auth: { persistSession: false } });
const files = await readCorpus(dir, PIN);

if (args[0] === "index") {
  await indexStudyFolder({ supabase: db, pin: PIN, files });
  process.exit(0);
}

/** Each way of searching: a query (and its vector, if `embeds`) in, passages out, best first, each with a `similarity` to rank by. */
const vectorSearch = async (vector) => {
  const { data, error } = await db.rpc("match_study_chunks", { p_device: PIN, query_embedding: vector, match_count: LIMIT });
  if (error) throw new Error(error.message);
  return data;
};
const textSearch = async (query) => {
  const { data, error } = await db.rpc("search_study_chunks", { p_device: PIN, query, match_count: LIMIT });
  if (error) throw new Error(error.message);
  return data;
};
/** The keys of the course a query's first labelled file belongs to, or null. */
const courseKeys = (q) => {
  const code = files.find((f) => f.path === q.relevant[0]?.path)?.subject_code;
  return code ? [...new Set(files.filter((f) => f.subject_code === code).map((f) => f.key))] : null;
};
const fusion = { k: Number(flag("--k") ?? 60), termWeight: Number(flag("--w") ?? 1), limit: LIMIT };
const METHODS = {
  vector: {
    embeds: true,
    search: (query, vector) => vectorSearch(vector),
  },
  // Migration 072: exact terms, ranked 0-2 (every word first).
  text: {
    embeds: false,
    search: async (query) => (await textSearch(query)).map((h) => ({ ...h, similarity: h.rank })),
  },
  course: {
    embeds: true,
    search: async (query, vector, q) => {
      const { data, error } = await db.rpc("match_study_chunks_in", { p_device: PIN, query_embedding: vector, p_keys: courseKeys(q), match_count: LIMIT });
      if (error) throw new Error(error.message);
      return data;
    },
  },
  "course-filtered": {
    embeds: true,
    search: async (query, vector, q) => {
      const keys = new Set(courseKeys(q));
      return (await vectorSearch(vector)).filter((h) => keys.has(h.file_key));
    },
  },
  // Both at once, fused by rank (fuse.ts); grouped by the fused score.
  hybrid: {
    embeds: true,
    search: async (query, vector) => {
      const [meaning, terms] = await Promise.all([vectorSearch(vector), textSearch(query)]);
      // --every: only passages holding every word vote (rank 1 and up, migration 072).
      const voting = args.includes("--every") ? terms.filter((h) => h.rank >= 1) : terms;
      return fuseHits(meaning, voting, fusion).map((h) => ({ ...h, similarity: h.score }));
    },
  },
};
const method = flag("--method") ?? "vector";
if (!METHODS[method]) throw new Error(`--method is one of ${Object.keys(METHODS).join(", ")}`);

const split = flag("--split");
const queries = readQueries(readFileSync(QUERIES, "utf8"))
  .filter((q) => !split || q.split === split)
  .filter((q) => !method.startsWith("course") || courseKeys(q));
const keyOf = new Map(files.map((f) => [f.path, f.key]));
const missing = queries.flatMap((q) => q.relevant.filter((l) => !keyOf.has(l.path)).map((l) => `${q.id}: ${l.path}`));
if (missing.length) throw new Error(`Labels name files that aren't in ${dir}:\n  ${missing.join("\n  ")}`);

// A labelled file without passages is a miss no ranking can fix: named, so it reads as coverage.
const { data: firsts, error } = await db.from("study_chunks").select("file_key").eq("device_id", PIN).eq("chunk_index", 0);
if (error) throw new Error(error.message);
const searchable = new Set(firsts.map((r) => r.file_key));
const unread = [...new Set(queries.flatMap((q) => q.relevant.map((l) => l.path)))].filter((p) => !searchable.has(keyOf.get(p)));
if (unread.length) console.log(`Labelled files search can't read (${unread.length}):\n  ${unread.join("\n  ")}`);

await embedTexts(["warm up"]);
const results = [];
for (const q of queries) {
  const t0 = performance.now();
  const [vector] = METHODS[method].embeds ? await embedTexts([q.query]) : [null];
  const t1 = performance.now();
  const hits = await METHODS[method].search(q.query, vector, q);
  const t2 = performance.now();
  const ranked = groupHits(hits, files).map((g) => ({ key: g.file.key, path: g.file.path, page: g.hits[0].page }));
  const relevant = q.relevant.map((l) => ({ key: keyOf.get(l.path), pages: l.pages }));
  results.push({
    ...q,
    ...scoreQuery(ranked, relevant),
    top: hits[0]?.similarity ?? 0,
    close: (hits[0]?.similarity ?? 0) >= CLOSE_MATCH,
    shown: ranked.length,
    embedMs: t1 - t0,
    searchMs: t2 - t1,
    ms: t2 - t0,
    firsts: ranked.slice(0, 3).map((r) => `${r.path}${r.page ? `#${r.page}` : ""}`),
  });
}

const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)}%`);
const row = (name, s) =>
  `| ${name} | ${s.queries} | ${pct(s.hit1)} | ${pct(s.hit3)} | ${pct(s.hit5)} | ${pct(s.page5)} | ${s.mrr?.toFixed(2) ?? "–"} | ${s.absent} | ${pct(s.absentMarked)} | ${pct(s.answeredMarked)} | ${Math.round(s.p50)} / ${Math.round(s.p95)} ms |`;
console.log(`\n${method}${method === "hybrid" ? ` (k ${fusion.k}, terms ×${fusion.termWeight})` : ""}, ${files.length} files in ${path.basename(dir)}\n`);
console.log("| Split | Queries | First | Top 3 | Top 5 | Page in top 5 | MRR | Absent | Absent marked | Answered marked | p50 / p95 |");
console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const name of split ? [split] : ["dev", "held-out"]) console.log(row(name, summarize(results.filter((r) => r.split === name))));
const all = summarize(results);
if (!split) console.log(row("all", all));
if (all.bar) console.log(`\nBest bar between answered and absent: ${all.bar.bar.toFixed(3)}, right for ${pct(all.bar.accuracy)} of queries.`);
const ms = (key) => results.map((r) => r[key]).sort((a, b) => a - b)[Math.floor(results.length / 2)];
console.log(`Median embed ${Math.round(ms("embedMs"))} ms, search ${Math.round(ms("searchMs"))} ms.`);

const save = flag("--save");
if (save) {
  const lines = results.map((r) =>
    [r.id, r.split, r.kind, r.rank ?? "", r.pageRank ?? "", r.top.toFixed(3), Math.round(r.ms), r.query, r.firsts.join(" | ")].join("\t")
  );
  writeFileSync(save, `${["id", "split", "kind", "rank", "page_rank", "top", "ms", "query", "first_three"].join("\t")}\n${lines.join("\n")}\n`);
  console.log(`Wrote ${save}.`);
}
