import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { SearchHitRow } from "@/components/study/file-row";
import { NotClose, SearchGaps } from "@/components/study/search-gaps";
import { ScopeChips } from "@/components/study/search-scope";
import { searchError, useStudySearch } from "@/hooks/useStudySearch";
import { inScope, type SearchScope } from "@/lib/searchScope";
import type { StudyFile } from "@/lib/studyFiles";

/**
 * A search inside `files` by meaning, and its results: the scope chips, the files that matched
 * with where each is from, a line when nothing is close, and what search couldn't read. With
 * `everyFile`, no scope searches every file (Study); without, always just `files` (a subject).
 * Loaded once a search is sent, so opening Study doesn't download it.
 */
export default function InsideFiles({
  query,
  files,
  label,
  scope,
  onScope,
  everyFile = false,
  courseName,
}: {
  query: string;
  files: StudyFile[];
  label: string;
  scope: SearchScope;
  onScope: (scope: SearchScope) => void;
  everyFile?: boolean;
  courseName?: (code: string) => string;
}) {
  const scoped = useMemo(
    () => (everyFile && Object.values(scope).every((v) => v == null) ? null : files.filter((f) => inScope(f, scope))),
    [files, scope, everyFile]
  );
  const { hits, grouped, close } = useStudySearch(query, files, scoped);
  return (
    <section className="card divide-y overflow-hidden p-0">
      <p className="flex items-center gap-1.5 px-4 py-2.5 text-[11px] font-bold uppercase tracking-widest text-muted">
        <Sparkles className="h-3 w-3" /> {label}
      </p>
      <ScopeChips files={files} scope={scope} onChange={onScope} courseName={courseName} />
      {hits.isLoading && <p className="px-4 py-6 text-center text-sm font-medium text-muted">Searching…</p>}
      {hits.isError && <p className="px-4 py-6 text-center text-sm font-medium text-muted">{searchError(hits.error)}</p>}
      {grouped.length > 0 && !close && <NotClose />}
      {grouped.map((g) => (
        <SearchHitRow
          key={g.file.key}
          file={g.file}
          hits={g.hits}
          query={query}
          course={courseName && !scope.subject && g.file.subject_code ? courseName(g.file.subject_code) : null}
        />
      ))}
      {hits.data && <SearchGaps files={scoped ?? files} empty={grouped.length === 0} />}
    </section>
  );
}
