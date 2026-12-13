/**
 * What the past-paper export `<folder>/_src/acadkit_paperbank.json` says about a study folder's past
 * papers:
 *
 *   files      each past-paper file's syllabus status (current / old syllabus / another course's
 *              paper) and how well its scan could be read
 *   questions  its questions, read with the paper's layout: no Marks/BL/CO numbers in the text,
 *              MCQ options kept apart, one entry per either/or half
 *   prereqs    the earlier units each of the folder's units leans on
 *
 * The export is fixed: nothing regenerates it, so a paper filed after 12 Oct 2026 has no entry.
 * The checked dataset `<folder>/_src/pyq_dataset` (papers.tsv, questions.tsv, rebuilt by
 * _src/build_pyq_dataset.py) goes over it wherever it has a paper: every paper filed, class tests
 * included, with questions typed or corrected by hand where a scan read badly.
 * Absent files, absent data: the sync works the same without them.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { readTsv } from "./tsv.mjs";

/** One question as practice text: the question, then its options on one line. */
export function questionText(q) {
  const opts = (q.options ?? []).filter((o) => String(o).trim());
  return opts.length ? `${q.text} ${opts.map((o, i) => `(${"ABCD"[i]}) ${o}`).join(" ")}` : q.text;
}

/** papers.tsv's scope, as the export names a file's syllabus status. */
const STATUS = { main: "current", sibling: "neighbour", old: "old" };

/** The dataset's files (`{ status, year, kind }`) and their questions' text, by path; null when there is none. */
export async function readDataset(dir) {
  if (!existsSync(path.join(dir, "papers.tsv")) || !existsSync(path.join(dir, "questions.tsv"))) return null;
  const papers = await readTsv(path.join(dir, "papers.tsv"));
  const fileOf = new Map(papers.map((p) => [p.paper, p.file]));
  const files = new Map();
  for (const p of papers) {
    if (!p.file || files.has(p.file)) continue;
    files.set(p.file, { status: STATUS[p.scope] ?? "current", year: Number(p.date.slice(0, 4)) || null, kind: p.kind === "end" ? "end_sem" : "ct" });
  }
  const questions = new Map();
  for (const q of await readTsv(path.join(dir, "questions.tsv"))) {
    const file = fileOf.get(q.paper);
    if (!file || !q.text.trim()) continue;
    if (!questions.has(file)) questions.set(file, []);
    questions.get(file).push(q.text);
  }
  return { files, questions };
}

/** `[{ root, prefix }]` (prefix "" or "SRM_Sem4/") → merged maps, paths as the manifest writes them. */
export async function readPaperbank(roots, { log = console.log } = {}) {
  const files = new Map();
  const questions = new Map();
  const prereqs = new Map();
  for (const { root, prefix } of roots) {
    let data = null;
    try {
      data = JSON.parse(await readFile(path.join(root, "_src", "acadkit_paperbank.json"), "utf8"));
    } catch {
      /* no export: the dataset alone, if there is one */
    }
    for (const [rel, f] of Object.entries(data?.files ?? {})) {
      files.set(`${prefix}${rel}`, { status: f.status, quality: f.read?.quality ?? null, year: f.year ?? null, kind: f.kind ?? null });
    }
    for (const q of data?.questions ?? []) {
      // End-sem papers only: printed and scanned flat, they are what it reads best (93% of question
      // numbers found). CT answer keys mix solutions into the text; there the old splitter stays.
      if (!q.file || !q.text?.trim() || q.kind !== "end_sem") continue;
      const key = `${prefix}${q.file}`;
      if (!questions.has(key)) questions.set(key, []);
      questions.get(key).push(questionText(q));
    }
    for (const link of data?.prereqs ?? []) prereqs.set(`${link.course}|${link.unit ?? ""}`, link);

    const checked = await readDataset(path.join(root, "_src", "pyq_dataset"));
    for (const [rel, f] of checked?.files ?? []) {
      const key = `${prefix}${rel}`;
      files.set(key, { ...f, quality: files.get(key)?.quality ?? null });
    }
    for (const [rel, texts] of checked?.questions ?? []) questions.set(`${prefix}${rel}`, texts);

    if (data || checked) {
      const n = [...questions].filter(([k]) => k.startsWith(prefix)).reduce((sum, [, q]) => sum + q.length, 0);
      const from = [data && "export", checked && "checked dataset"].filter(Boolean).join(" + ");
      log(`Paperbank (${path.basename(root)}): ${[...files.keys()].filter((k) => k.startsWith(prefix)).length} past-paper files, ${n} questions (${from})`);
    }
  }
  return { files, questions, prereqs: [...prereqs.values()] };
}

/** The manifest's note on a past-paper file, only when there is something to say. */
export function pyqNote(info) {
  if (!info) return null;
  const note = {};
  if (info.status && info.status !== "current") note.status = info.status;
  if (info.quality && info.quality !== "good") note.quality = info.quality;
  return Object.keys(note).length ? note : null;
}
