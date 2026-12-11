import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { searchStudyFiles } from "@/api/studyFiles";
import { usePin } from "@/hooks/useData";
import { requestKeys } from "@/lib/searchScope";
import { closeMatch, groupHits, type StudyFile } from "@/lib/studyFiles";

/**
 * Search inside files by meaning (study-search). `query` is null until the search is sent.
 * `scope` is the files to look through, or null for every file: the function ranks only
 * theirs (073), so a narrow scope gets its own best passages. `close` is false when even the
 * best passage is far from the query: likely no answer in these files.
 */
export function useStudySearch(query: string | null, files: StudyFile[], scope: StudyFile[] | null) {
  const pin = usePin();
  const keys = useMemo(() => requestKeys(scope), [scope]);
  const hits = useQuery({
    queryKey: ["study-search", pin, query, keys ?? null],
    queryFn: () => searchStudyFiles(pin, query!, keys),
    enabled: query !== null,
    staleTime: 10 * 60_000,
    retry: 0,
  });
  const grouped = useMemo(() => (query !== null && hits.data ? groupHits(hits.data.hits, scope ?? files) : []), [query, hits.data, scope, files]);
  const close = hits.data ? closeMatch(hits.data.hits) : true;
  return { hits, grouped, close };
}

/** What a failed search inside files says, by the function's answer. */
export function searchError(err: unknown): string {
  const status = (err as { context?: { status?: number } } | null)?.context?.status;
  if (status === 401 || status === 403) return "Search reads only your own files. Sign in to the account that owns this PIN.";
  if (status === 400 || status === 413) return "That search is too long. Shorten it and try again.";
  if (status === 404) return "Search inside files isn't set up yet. On your Mac, run npm run sync:files to build the index.";
  return "Couldn't search inside your files. Check your connection and try again.";
}
