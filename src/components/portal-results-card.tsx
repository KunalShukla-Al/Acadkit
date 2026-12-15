import { formatTime, istParts, relativeDay } from "@acadkit/core/dates";
import { TONE } from "@/components/portal-tone";
import { usePortalCheck, useSettings } from "@/hooks/useData";
import { resultsHeadline, resultsLines } from "@/lib/portalCheck";
import { cn } from "@/lib/utils";

/**
 * History's portal card (scripts/portal-check.mjs reads Grade / Mark & Credit daily in
 * January, June and July): each semester whose official grades are new to AcadKit, and the
 * portal's CGPA and credits. Shown once the Mac has read the results, while Settings has the
 * check on or in shadow.
 */
export default function PortalResultsCard() {
  const mode = useSettings().data?.portal_check ?? "off";
  const { data: report } = usePortalCheck();
  const results = report?.results;
  const head = resultsHeadline(results);
  if (mode === "off" || !results || !head) return null;

  const Icon = TONE[head.tone].icon;
  const lines = resultsLines(results);
  const read = istParts(results.at);

  return (
    <section className="card space-y-3 p-4" aria-label="Results">
      <p className="eyebrow text-muted">Results{mode === "shadow" && " · shadow week"}</p>

      <p className={cn("flex items-start gap-2 text-sm font-bold", TONE[head.tone].text)}>
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        {head.text}
      </p>

      {lines.length > 0 && (
        <ul className="space-y-2.5">
          {lines.map((l) => (
            <li key={l.key} className="text-sm">
              <span className="block font-semibold text-ink">{l.title}</span>
              {l.body && <span className="block text-xs text-muted">{l.body}</span>}
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] font-medium text-muted">
        {results.outcome === "failed" ? "Tried" : "Read"} {relativeDay(read.date)}, {formatTime(read.time)} · daily in January, June and July
      </p>
    </section>
  );
}
