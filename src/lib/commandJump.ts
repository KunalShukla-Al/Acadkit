import { SCREENS } from "@/lib/screens";
import { baseName, prettyName, searchFiles, type StudyFile } from "@/lib/studyFiles";

/** Something ⌘K can open or do. */
export interface JumpItem {
  id: string;
  label: string;
  /** Where it is, shown after the label. */
  hint?: string;
  /** A page to open, or an action. */
  to?: string;
  action?: "sync" | "search";
}

export interface JumpGroup {
  name: "Pages" | "Subjects" | "Files" | "Actions";
  items: JumpItem[];
}

/** Every page there is to jump to: the five tabs, the Desk's, and the corner's. */
export const JUMP_PAGES: JumpItem[] = [
  ...SCREENS.map((s) => ({ id: `page:${s.to}`, label: s.label, to: s.to })),
  { id: "page:/desk", label: "Desk", to: "/desk" },
  { id: "page:/desk/priorities", label: "Priorities", hint: "Desk", to: "/desk/priorities" },
  { id: "page:/desk/practice", label: "Practice", hint: "Desk", to: "/desk/practice" },
  { id: "page:/calendar", label: "Calendar", to: "/calendar" },
  { id: "page:/deadlines", label: "Deadlines", to: "/deadlines" },
  { id: "page:/history", label: "History", to: "/history" },
  { id: "page:/tracker", label: "Tracker", to: "/tracker" },
  { id: "page:/money", label: "Money", to: "/money" },
  { id: "page:/settings", label: "Settings", to: "/settings" },
];

/** How well `text` matches `query`: 0 starts with it, 1 a word starts with each query word, 2 holds each, else null. */
export function matchRank(text: string, query: string): number | null {
  const t = text.toLowerCase();
  const q = query.trim().toLowerCase();
  if (!q) return 2;
  if (t.startsWith(q)) return 0;
  const words = q.split(/\s+/);
  const starts = t.split(/[^a-z0-9]+/);
  if (words.every((w) => starts.some((s) => s.startsWith(w)))) return 1;
  if (words.every((w) => t.includes(w))) return 2;
  return null;
}

function ranked<T>(items: T[], text: (item: T) => string, query: string): T[] {
  return items
    .map((item) => ({ item, rank: matchRank(text(item), query) }))
    .filter((x) => x.rank !== null)
    .sort((a, b) => a.rank! - b.rank!)
    .map((x) => x.item);
}

/**
 * What ⌘K lists for `query`, in order: pages, subjects, files (only once something is typed, the
 * best few by name), then actions. A file opens beside Study's list, in its folder.
 */
export function jumpGroups(query: string, subjects: { code: string; name: string }[], files: StudyFile[]): JumpGroup[] {
  const q = query.trim();
  const pages = ranked(JUMP_PAGES, (p) => p.label, q);
  const courses = ranked(subjects, (s) => `${s.name} ${s.code}`, q).map((s) => ({
    id: `subject:${s.code}`,
    label: s.name,
    hint: s.code,
    to: `/subject/${encodeURIComponent(s.code)}`,
  }));
  const found = q
    ? searchFiles(files, q, 6).map((f) => {
        const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
        return {
          id: `file:${f.path}`,
          label: baseName(f.path),
          hint: prettyName(dir) || undefined,
          to: `/study?${new URLSearchParams({ ...(dir ? { dir } : {}), open: f.path })}`,
        };
      })
    : [];
  const actions: JumpItem[] = [
    ...(matchRank("Sync your Mac now", q) !== null ? [{ id: "action:sync", label: "Sync your Mac now", action: "sync" as const }] : []),
    ...(q.length >= 3 ? [{ id: "action:search", label: `Search inside files for “${q}”`, action: "search" as const }] : []),
  ];
  const groups: JumpGroup[] = [
    { name: "Pages", items: pages },
    { name: "Subjects", items: courses },
    { name: "Files", items: found },
    { name: "Actions", items: actions },
  ];
  return groups.filter((g) => g.items.length > 0);
}
