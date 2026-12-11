/** The study folder as the sync indexes it, for the search evaluation (scripts/search-eval/run.mjs). */
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pyqNote, readPaperbank } from "../lib/paperbank.mjs";
import { readCourseTitles, subjectIndex, tagFile } from "../lib/tags.mjs";
import { MAX_FILE_BYTES, walk } from "../lib/walk.mjs";

/**
 * One entry per file under `dir`, keyed as the sync keys it (`<pin>/blobs/<sha256>.<ext>`), with
 * the tags and past-paper notes the app's ranking reads (searchWeight in src/lib/studyFiles.ts).
 */
export async function readCorpus(dir, pin) {
  const rels = (await walk(dir)).sort();
  const tops = [...new Set(rels.filter((r) => r.includes("/")).map((r) => r.split("/")[0]))];
  const subjects = subjectIndex(tops, await readCourseTitles(dir));
  const paperbank = await readPaperbank([{ root: dir, prefix: "" }], { log: () => {} });
  const files = [];
  for (const rel of rels) {
    const full = path.join(dir, rel);
    const { size } = await stat(full);
    if (size > MAX_FILE_BYTES) continue;
    const sha = createHash("sha256").update(await readFile(full)).digest("hex");
    const ext = path.extname(rel).slice(1).toLowerCase();
    const pyq = pyqNote(paperbank.files.get(rel));
    files.push({ path: rel, size, key: `${pin}/blobs/${sha}${ext ? `.${ext}` : ""}`, ext, full, rel, ...tagFile(rel, subjects), ...(pyq ? { pyq } : {}) });
  }
  return files;
}
