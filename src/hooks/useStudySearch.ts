import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { searchStudyFiles } from "@/api/studyFiles";
import { usePin } from "@/hooks/useData";
import { MAX_SCOPE_KEYS, scopeKeys } from "@/lib/searchScope";
import { groupHits, type StudyFile } from "@/lib/studyFiles";

/**
 * Search inside files by meaning (study-search). `query` is null until the search is sent.
 * `scope` is the files to look through, or null for every file: the function ranks only
 * theirs (073), so a narrow scope gets its own best passages. A scope past MAX_SCOPE_KEYS
 * searches every file and keeps the scope's.
 */
export function useStudySearch(query: string | null, files: StudyFile[], scope: StudyFile[] | null) {
  const pin = usePin();
  const keys = useMemo(() => (scope ? scopeKeys(scope) : null), [scope]);
  const sent = keys && keys.length <= MAX_SCOPE_KEYS ? keys : undefined;
  const hits = useQuery({
    queryKey: ["study-search", pin, query, sent ?? null],
    queryFn: () => searchStudyFiles(pin, query!, sent),
    enabled: query !== null,
    staleTime: 10 * 60_000,
    retry: 0,
  });
  const grouped = useMemo(() => (query !== null && hits.data ? groupHits(hits.data.hits, scope ?? files) : []), [query, hits.data, scope, files]);
  return { hits, grouped };
}
