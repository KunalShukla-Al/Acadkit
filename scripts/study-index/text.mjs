/** Text out of the study folder, cached by content hash. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Reading one file's text, OCR of a long scan included: past this it has hung. */
const READ_MS = 600_000;
/** Pages of a scan read with OCR, at most: spread over the whole document (extract-text.swift). */
export const OCR_PAGES = 400;
/** A file that wouldn't read is tried again after this, not on every sync. */
export const RETRY_FAILED_MS = 7 * 24 * 60 * 60_000;
const here = path.dirname(fileURLToPath(import.meta.url));
const SWIFT_SOURCE = path.join(here, "extract-text.swift");
const CACHE = path.join(homedir(), "Library", "Caches", "AcadKit");
/** Bump when extraction changes, so cached text is read again. */
export const EXTRACT_VERSION = 1;

const NATIVE = new Set(["pdf", "jpg", "jpeg", "png", "heic", "tif", "tiff", "docx", "doc", "rtf"]);
const PLAIN = new Set(["txt", "md", "c", "h", "cpp", "java", "py", "js", "ts", "sql", "csv", "html", "htm", "ipynb"]);

/** Whether this file's text can be read at all. */
export function extractable(ext) {
  return NATIVE.has(ext) || PLAIN.has(ext) || ext === "pptx";
}

let extractorPath = null;

/**
 * The compiled extractor, built on first use. The binary is named after
 * the source's hash, so editing extract-text.swift rebuilds it.
 */
async function extractor() {
  if (extractorPath) return extractorPath;
  const source = readFileSync(SWIFT_SOURCE);
  const tag = createHash("sha256").update(source).digest("hex").slice(0, 12);
  const bin = path.join(CACHE, `extract-text-${tag}`);
  if (!existsSync(bin)) {
    mkdirSync(CACHE, { recursive: true });
    console.log("  Building the text extractor (once; about a minute)…");
    try {
      await run("swiftc", ["-O", SWIFT_SOURCE, "-o", bin], { maxBuffer: 16 << 20 });
    } catch (err) {
      throw new Error(
        `Couldn't build the text extractor: ${err.stderr || err.message}\n` +
          "It needs the Xcode Command Line Tools: xcode-select --install"
      );
    }
  }
  extractorPath = bin;
  return bin;
}

const decode = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");

/** A deck's slides in order, each as its text runs joined up. */
async function pptxSlides(full) {
  const { stdout: list } = await run("unzip", ["-Z1", full], { maxBuffer: 16 << 20, timeout: READ_MS });
  const slides = list
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^ppt\/slides\/slide\d+\.xml$/.test(l))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]));
  const pages = [];
  for (const entry of slides) {
    const { stdout: xml } = await run("unzip", ["-p", full, entry], { maxBuffer: 64 << 20, timeout: READ_MS });
    // Paragraphs become lines; the text itself lives in <a:t> runs.
    const text = xml
      .split(/<\/a:p>/)
      .map((para) => [...para.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decode(m[1])).join(""))
      .filter((line) => line.trim())
      .join("\n");
    pages.push(text);
  }
  return pages;
}

async function plainText(full, ext) {
  const raw = await readFile(full, "utf8");
  if (ext === "html" || ext === "htm") {
    return [decode(raw.replace(/<script\b[\s\S]*?<\/script\b[^>]*>|<style\b[\s\S]*?<\/style\b[^>]*>/gi, " ").replace(/<[^>]+>/g, " "))];
  }
  if (ext === "ipynb") {
    try {
      const nb = JSON.parse(raw);
      return (nb.cells ?? []).map((c) => (Array.isArray(c.source) ? c.source.join("") : String(c.source ?? "")));
    } catch {
      return [];
    }
  }
  return [raw];
}

const SPARSE_LAYER = 200;
const nonSpace = (s) => String(s).replace(/\s/g, "").length;

/** A cached PDF reading with a page whose text layer was thin enough to be a watermark over a scan. */
export function needsSparseCheck(cached, ext) {
  if (ext !== "pdf" || cached.sparseChecked) return false;
  return (cached.pages ?? []).some((p, i) => !cached.ocr?.[i] && nonSpace(p) < SPARSE_LAYER);
}

/** A file's cached reading, without reading the file: null when there's none. */
export function cachedText(sha) {
  try {
    return JSON.parse(readFileSync(path.join(CACHE, "text", `${sha}.json`), "utf8"));
  } catch {
    return null;
  }
}

/**
 * Whether a cached reading still stands. A PDF read before sparse text layers were also OCR'd
 * is read again, but only if it has such a page. A file that failed waits out RETRY_FAILED_MS.
 */
export function reuseCached(cached, ext, now = Date.now()) {
  if (cached.v !== EXTRACT_VERSION) return false;
  if (cached.failed) return now - (cached.at ?? 0) < RETRY_FAILED_MS;
  return !needsSparseCheck(cached, ext);
}

/** Why reading a file failed: `slow` past READ_MS, `unreadable` when the reader gave up on it. */
export function failureOf(err) {
  return err?.killed || err?.signal === "SIGTERM" ? "slow" : "unreadable";
}

/**
 * `{ pages: string[], ocr: boolean[], skipped?: number, failed?: string }` for a file, from cache
 * when its content hasn't changed. Pages are PDF pages or slides; other formats are one page.
 * `skipped` counts scanned pages past the OCR budget. A file that won't read comes back with
 * `failed` and no pages, so one bad file can't stop the rest.
 */
export async function extractText(full, ext, sha, now = Date.now()) {
  const cacheFile = path.join(CACHE, "text", `${sha}.json`);
  if (existsSync(cacheFile)) {
    try {
      const cached = JSON.parse(readFileSync(cacheFile, "utf8"));
      if (reuseCached(cached, ext, now)) return cached;
    } catch {
      // A corrupt cache entry is just re-read.
    }
  }

  // Built outside the try: a missing compiler is this Mac's problem, not the file's.
  const bin = NATIVE.has(ext) ? await extractor() : null;
  let result = { pages: [], ocr: [] };
  try {
    if (bin) {
      const { stdout } = await run(bin, [full, String(OCR_PAGES)], { maxBuffer: 256 << 20, timeout: READ_MS });
      result = JSON.parse(stdout || '{"pages":[],"ocr":[]}');
    } else if (ext === "pptx") {
      const pages = await pptxSlides(full);
      result = { pages, ocr: pages.map(() => false) };
    } else if (PLAIN.has(ext)) {
      const pages = await plainText(full, ext);
      result = { pages, ocr: pages.map(() => false) };
    }
  } catch (err) {
    result = { pages: [], ocr: [], failed: failureOf(err), at: now };
  }

  mkdirSync(path.dirname(cacheFile), { recursive: true });
  writeFileSync(cacheFile, JSON.stringify({ v: EXTRACT_VERSION, sparseChecked: true, ...result }));
  return { v: EXTRACT_VERSION, sparseChecked: true, ...result };
}
