import { useQuery } from "@tanstack/react-query";
import { ChevronRight, EyeOff, SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { fetchSearchIndex } from "@/api/studyFiles";
import { Sheet } from "@/components/primitives/sheet";
import { usePin } from "@/hooks/useData";
import { useStudyManifest } from "@/hooks/useStudyManifest";
import { GAP_REASONS, PART_REASON, searchCoverage, type GapReason } from "@/lib/searchCoverage";
import { baseName, prettyName, type StudyFile } from "@/lib/studyFiles";
import { viewerHref } from "@/lib/viewer";

/** Most worth knowing first: a scan with nothing readable could hold the answer. */
const ORDER: GapReason[] = ["no-text", "failed", "later", "refused", "format"];
/** Past this, a reason's list says how many more. */
const SHOWN = 40;

/** What search can read, from the last index run; null until one has written it. */
function useSearchIndex() {
  const pin = usePin();
  const { manifest } = useStudyManifest();
  return useQuery({
    queryKey: ["search-index", pin, manifest.data?.syncedAt],
    queryFn: () => fetchSearchIndex(pin),
    enabled: !!manifest.data,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** Above results whose best passage is far from the query (CLOSE_MATCH): likely no answer here. */
export function NotClose() {
  return (
    <p className="flex items-start gap-2 px-4 py-2.5 text-xs font-medium text-muted">
      <SearchX className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>Nothing here matches closely. These are the nearest passages, so check them before you rely on one.</span>
    </p>
  );
}

/**
 * The end of a search's results: how many of `files` search read, and the ones it couldn't,
 * so a missing answer isn't mistaken for one search never looked at. With `empty`, it also
 * says that nothing matched.
 */
export function SearchGaps({ files, empty }: { files: StudyFile[]; empty: boolean }) {
  const report = useSearchIndex();
  const [open, setOpen] = useState(false);
  const coverage = useMemo(() => (report.data ? searchCoverage(report.data, files) : null), [report.data, files]);
  const groups = useMemo(() => {
    const by = new Map<GapReason, StudyFile[]>();
    for (const g of coverage?.gaps ?? []) by.set(g.why, [...(by.get(g.why) ?? []), g.file]);
    const out = ORDER.filter((why) => by.has(why)).map((why) => ({ label: GAP_REASONS[why], files: by.get(why)! }));
    return coverage?.part.length ? [...out, { label: PART_REASON, files: coverage.part }] : out;
  }, [coverage]);

  const total = coverage ? coverage.searched + coverage.gaps.length : 0;
  return (
    <>
      {empty && (
        <p className="px-4 py-6 text-center text-sm font-medium text-muted">
          {coverage ? `Nothing in the ${coverage.searched} files search reads matches that.` : "Nothing inside your files matches that."}
        </p>
      )}
      {coverage && groups.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-semibold text-muted hover:bg-surface-2/60"
        >
          <EyeOff className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            Searched {coverage.searched} of {total} files
            {coverage.gaps.length > 0 && ` · ${coverage.gaps.length} it can't read`}
            {coverage.part.length > 0 && ` · ${coverage.part.length} in part`}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
        </button>
      )}
      {coverage && (
        <Sheet
          open={open}
          onOpenChange={setOpen}
          title="Files search can't read"
          description="An answer in these may not show up in search. Open them to look yourself."
        >
          <div className="space-y-4">
            {groups.map(({ label, files: listed }) => (
              <section key={label} aria-label={label}>
                <h3 className="px-1 pb-1 text-[11px] font-bold uppercase tracking-widest text-muted">
                  {label} · {listed.length}
                </h3>
                <ul className="divide-y rounded-2xl bg-surface-2/50">
                  {listed.slice(0, SHOWN).map((file) => (
                    <li key={file.key}>
                      <Link to={viewerHref(file.path)} onClick={() => setOpen(false)} className="block px-3 py-2.5">
                        <span className="block truncate text-sm font-semibold">{baseName(file.path)}</span>
                        <span className="block truncate text-xs font-medium text-muted">{prettyName(file.path.split("/").slice(0, -1).join(" / "))}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {listed.length > SHOWN && <p className="px-1 pt-1 text-xs font-medium text-muted">and {listed.length - SHOWN} more</p>}
              </section>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
