/**
 * What search can read: <pin>/search-index.json, written after each index run, so the app can
 * tell a question with no answer in the folder from one whose answer sits in a file search never
 * read (src/lib/searchCoverage.ts).
 *
 *   indexed  the keys with passages
 *   gaps     the files without, and why:
 *            format   a kind of file search can't read (a zip, a spreadsheet, a video)
 *            no-text  no readable text, even with OCR: a blank page, a photo of nothing legible
 *            refused  the database turned its passages down
 *            failed   reading it took over 10 minutes or the reader gave up; tried again weekly
 *   part     indexed keys read in part: a long book's passages spread thin, or a long scan
 *            OCR'd on some of its pages (scripts/study-index/chunk.mjs, extract-text.swift)
 * A file in none of these was added after the last run that reached it: the next sync reads it.
 */
import { extractable } from "./text.mjs";

export function coverageReport(files, { indexed, noText, refused, failed = new Set(), part = new Set() }, now = Date.now()) {
  const seen = new Set();
  const gaps = [];
  const kept = [];
  for (const f of files) {
    if (seen.has(f.key)) continue;
    seen.add(f.key);
    if (indexed.has(f.key)) kept.push(f.key);
    else if (!extractable(f.ext)) gaps.push({ key: f.key, why: "format" });
    else if (noText.has(f.key)) gaps.push({ key: f.key, why: "no-text" });
    else if (refused.has(f.key)) gaps.push({ key: f.key, why: "refused" });
    else if (failed.has(f.key)) gaps.push({ key: f.key, why: "failed" });
  }
  return { version: 1, at: now, indexed: kept, gaps, part: kept.filter((k) => part.has(k)) };
}
