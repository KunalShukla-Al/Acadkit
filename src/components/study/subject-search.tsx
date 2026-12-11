import { lazy, Suspense, useMemo, useState } from "react";
import { ChevronRight, Search, Sparkles, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { FileRow } from "@/components/study/file-row";
import { useStudyDeletions } from "@/hooks/useStudyDeletions";
import type { SearchScope } from "@/lib/searchScope";
import { searchFiles, type StudyFile } from "@/lib/studyFiles";

const MIN_DEEP = 3;

/** Loaded once a search inside files is sent. */
const InsideFiles = lazy(() => import("@/components/study/inside-files"));

/**
 * Search one subject's files: typing matches their names at once, Enter
 * searches inside them by meaning, among this subject's passages only,
 * narrowed further by unit or kind of file.
 */
export function SubjectSearch({ files, name }: { files: StudyFile[]; name: string }) {
  const { available: canDelete, askDelete, deleteWithUndo } = useStudyDeletions();
  const [query, setQuery] = useState("");
  const [deep, setDeep] = useState<string | null>(null);
  const [scope, setScope] = useState<SearchScope>({});
  const trimmed = query.trim();
  const searching = trimmed.length > 0;
  const deepActive = deep !== null && deep === trimmed;

  const byName = useMemo(() => (searching ? searchFiles(files, trimmed, 20) : []), [files, trimmed, searching]);

  return (
    <section className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && trimmed.length >= MIN_DEEP) setDeep(trimmed);
          }}
          placeholder="Search this subject's files"
          className="pl-11 pr-11"
          aria-label={`Search ${name}'s files`}
        />
        {searching && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setDeep(null);
            }}
            className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl text-muted hover:text-ink"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {searching && trimmed.length >= MIN_DEEP && !deepActive && (
        <button
          type="button"
          onClick={() => setDeep(trimmed)}
          className="card flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold transition-colors hover:bg-surface-2/60"
        >
          <Sparkles className="h-4 w-4 shrink-0 text-accent" />
          <span className="min-w-0 flex-1 truncate">Search inside {name}'s files for “{trimmed}”</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
        </button>
      )}

      {deepActive && (
        <Suspense fallback={<p className="card px-4 py-6 text-center text-sm font-medium text-muted">Searching…</p>}>
          <InsideFiles query={deep!} files={files} label="Inside these files" scope={scope} onScope={setScope} />
        </Suspense>
      )}

      {searching && !deepActive && (
        <section className="card divide-y overflow-hidden p-0">
          {byName.map((f) => (
            <FileRow
              key={f.path}
              file={f}
              showFolder
              onDelete={canDelete ? () => askDelete(f) : undefined}
              onDeleteNow={canDelete ? () => deleteWithUndo(f) : undefined}
              swipeToDelete
            />
          ))}
          {byName.length === 0 && (
            <p className="px-4 py-6 text-center text-sm font-medium text-muted">
              No file names match “{trimmed}”.{trimmed.length >= MIN_DEEP && " Press Enter to search inside them."}
            </p>
          )}
        </section>
      )}
    </section>
  );
}
