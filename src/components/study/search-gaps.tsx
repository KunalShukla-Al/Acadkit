import { useQuery } from "@tanstack/react-query";
import { ChevronRight, EyeOff } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { fetchSearchIndex } from "@/api/studyFiles";
import { Sheet } from "@/components/primitives/sheet";
import { usePin } from "@/hooks/useData";
import { useStudyManifest } from "@/hooks/useStudyManifest";
import { GAP_REASONS, searchCoverage, type GapReason, type SearchGap } from "@/lib/searchCoverage";
import { baseName, prettyName, type StudyFile } from "@/lib/studyFiles";
import { viewerHref } from "@/lib/viewer";

/** Most worth knowing first: a scan with nothing readable could hold the answer. */
const ORDER: GapReason[] = ["no-text", "later", "refused", "format"];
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
    const by = new Map<GapReason, SearchGap[]>();
    for (const g of coverage?.gaps ?? []) by.set(g.why, [...(by.get(g.why) ?? []), g]);
    return ORDER.filter((why) => by.has(why)).map((why) => ({ why, gaps: by.get(why)! }));
  }, [coverage]);

  const total = coverage ? coverage.searched + coverage.gaps.length : 0;
  return (
    <>
      {empty && (
        <p className="px-4 py-6 text-center text-sm font-medium text-muted">
          {coverage ? `Nothing in the ${coverage.searched} files search reads matches that.` : "Nothing inside your files matches that."}
        </p>
      )}
      {coverage && coverage.gaps.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-semibold text-muted hover:bg-surface-2/60"
        >
          <EyeOff className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            Searched {coverage.searched} of {total} files · {coverage.gaps.length} it can't read
          </span>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
        </button>
      )}
      {coverage && (
        <Sheet
          open={open}
          onOpenChange={setOpen}
          title="Files search can't read"
          description={`An answer in these won't show up in search. Open them to look yourself.`}
        >
          <div className="space-y-4">
            {groups.map(({ why, gaps }) => (
              <section key={why} aria-label={GAP_REASONS[why]}>
                <h3 className="px-1 pb-1 text-[11px] font-bold uppercase tracking-widest text-muted">
                  {GAP_REASONS[why]} · {gaps.length}
                </h3>
                <ul className="divide-y rounded-2xl bg-surface-2/50">
                  {gaps.slice(0, SHOWN).map(({ file }) => (
                    <li key={file.key}>
                      <Link to={viewerHref(file.path)} onClick={() => setOpen(false)} className="block px-3 py-2.5">
                        <span className="block truncate text-sm font-semibold">{baseName(file.path)}</span>
                        <span className="block truncate text-xs font-medium text-muted">{prettyName(file.path.split("/").slice(0, -1).join(" / "))}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {gaps.length > SHOWN && <p className="px-1 pt-1 text-xs font-medium text-muted">and {gaps.length - SHOWN} more</p>}
              </section>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
