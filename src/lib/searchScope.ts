import { FILE_KINDS, kindOfFile, type FileKind, type StudyFile } from "@/lib/studyFiles";

/** What a search inside files looks through: a course, one of its units, a kind of file. Empty is every file. */
export interface SearchScope {
  subject?: string;
  unit?: number;
  kind?: FileKind;
}

export function inScope(f: StudyFile, s: SearchScope): boolean {
  return (!s.subject || f.subject_code === s.subject) && (s.unit == null || f.unit === s.unit) && (!s.kind || kindOfFile(f) === s.kind);
}

/** Files one search can name: study-search's MAX_KEYS. */
export const MAX_SCOPE_KEYS = 500;

/** One key per content among `files`: what the search function is asked to look through. */
export function scopeKeys(files: StudyFile[]): string[] {
  return [...new Set(files.map((f) => f.key))];
}

/**
 * The keys to send for a scope: none for every file, and none for a scope past MAX_SCOPE_KEYS,
 * which then searches every file and keeps the scope's.
 */
export function requestKeys(scope: StudyFile[] | null): string[] | undefined {
  const keys = scope ? scopeKeys(scope) : null;
  return keys && keys.length <= MAX_SCOPE_KEYS ? keys : undefined;
}

/**
 * The choices worth offering within `files`, each with how many files it holds: courses, units
 * (a course's own: one course must be in view), and kinds, in the subject page's order. Each
 * list leaves out what the other choices in `s` already rule out, and is empty unless there are
 * two values to choose between or one is chosen.
 */
export function scopeChoices(files: StudyFile[], s: SearchScope) {
  const count = <T>(within: StudyFile[], of: (f: StudyFile) => T | null | undefined) => {
    const n = new Map<T, number>();
    for (const f of within) {
      const v = of(f);
      if (v != null) n.set(v, (n.get(v) ?? 0) + 1);
    }
    return n;
  };
  const offer = <T>(n: Map<T, number>, chosen: T | undefined) => (n.size >= 2 || chosen !== undefined ? n : new Map<T, number>());
  const subjects = offer(count(files.filter((f) => inScope(f, { ...s, subject: undefined })), (f) => f.subject_code), s.subject);
  const oneCourse = new Set(files.map((f) => f.subject_code).filter(Boolean)).size === 1 || !!s.subject;
  const units = oneCourse ? offer(count(files.filter((f) => inScope(f, { ...s, unit: undefined })), (f) => f.unit), s.unit) : new Map<number, number>();
  const kindCounts = offer(count(files.filter((f) => inScope(f, { ...s, kind: undefined })), (f) => kindOfFile(f)), s.kind);
  return {
    subjects: [...subjects].sort(([a], [b]) => a.localeCompare(b)),
    units: [...units].sort(([a], [b]) => a - b),
    kinds: FILE_KINDS.filter((k) => kindCounts.has(k.kind)).map((k) => ({ ...k, files: kindCounts.get(k.kind)! })),
  };
}
