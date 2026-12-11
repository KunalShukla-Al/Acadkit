import type { StudyFile } from "@/lib/studyFiles";

/** What search can read, from the last index run (scripts/study-index/coverage.mjs): <pin>/search-index.json. */
export interface SearchIndexReport {
  version: 1;
  at: number;
  /** Keys with passages. */
  indexed: string[];
  gaps: { key: string; why: "format" | "no-text" | "refused" }[];
}

/** Why search can't find anything in a file; `later` is a file added after the last index run. */
export type GapReason = SearchIndexReport["gaps"][number]["why"] | "later";

export interface SearchGap {
  file: StudyFile;
  why: GapReason;
}

export const GAP_REASONS: Record<GapReason, string> = {
  "no-text": "No readable text, even scanned",
  format: "A kind of file search can't read",
  refused: "Couldn't be indexed",
  later: "Not read yet: the next sync reads it",
};

/** Of `files`, how many search reads, and the rest with why. One path per content, as search shows them. */
export function searchCoverage(report: SearchIndexReport, files: StudyFile[]): { searched: number; gaps: SearchGap[] } {
  const indexed = new Set(report.indexed);
  const why = new Map(report.gaps.map((g) => [g.key, g.why]));
  const seen = new Set<string>();
  let searched = 0;
  const gaps: SearchGap[] = [];
  for (const file of files) {
    if (seen.has(file.key)) continue;
    seen.add(file.key);
    if (indexed.has(file.key)) searched++;
    else gaps.push({ file, why: why.get(file.key) ?? "later" });
  }
  return { searched, gaps };
}
