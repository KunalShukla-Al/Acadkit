import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Laptop } from "lucide-react";
import { fetchMacJobs } from "@/api/studyFiles";
import { Line } from "@/components/primitives/line";
import { Sheet } from "@/components/primitives/sheet";
import { usePin } from "@/hooks/useData";
import { ago, JOBS, macLine, skipWhy } from "@/lib/macJobs";
import { cn } from "@/lib/utils";

/**
 * Study's last line: how the Mac's jobs are going, in one line (a failure,
 * a Mac that's gone quiet, a partial sync, or that it's keeping up). Tapped,
 * when each job last ran and what it said, with any files the sync left out.
 */
export function MacLine() {
  const pin = usePin();
  const [open, setOpen] = useState(false);
  const { data, dataUpdatedAt } = useQuery({ queryKey: ["mac-jobs", pin], queryFn: () => fetchMacJobs(pin), staleTime: 5 * 60_000, retry: 1 });
  // "4 min ago" as of the fetch, which refreshes with the query.
  const now = dataUpdatedAt;
  const line = macLine(data, now);
  if (!line || !data) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="block w-full rounded-xl px-1 text-left hover:bg-surface-2/60">
        <Line icon={Laptop} value={line.value} tone={line.tone}>
          {line.text}
        </Line>
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="Your Mac" description="When each job last ran.">
        <ul className="divide-y">
          {JOBS.filter(({ name, optional }) => !optional || data.jobs[name]).map(({ name, label }) => {
            const job = data.jobs[name];
            return (
              <li key={name} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold">{label}</span>
                  {job?.note && <span className={cn("block text-xs", job.ok ? "text-muted" : "text-bad-deep")}>{job.note}</span>}
                  {job?.skipped && job.skipped.count > 0 && (
                    <ul aria-label="Files left out" className="mt-2 space-y-1.5">
                      {job.skipped.files.map((f) => (
                        <li key={f.path} className="text-xs" title={f.path}>
                          <span className="block truncate font-semibold">{f.path.split("/").pop()}</span>
                          <span className="block text-warn-deep">{skipWhy(f)}</span>
                        </li>
                      ))}
                      {job.skipped.count > job.skipped.files.length && (
                        <li className="text-xs text-muted">and {job.skipped.count - job.skipped.files.length} more, in the Mac's sync log</li>
                      )}
                    </ul>
                  )}
                </span>
                <span className={cn("tabular shrink-0", job && !job.ok ? "text-bad-deep" : "text-muted")}>
                  {job ? `${job.ok ? "" : "failed "}${ago(now - job.at)}` : "not yet"}
                </span>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}
