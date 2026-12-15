import { formatTime, istParts, relativeDay } from "@acadkit/core/dates";
import { TONE } from "@/components/portal-tone";
import { usePortalCheck, useSettings } from "@/hooks/useData";
import { marksHeadline, marksWorthSaying } from "@/lib/portalCheck";
import { cn } from "@/lib/utils";

/**
 * Marks' portal card (scripts/portal-check.mjs reads Internal Mark Details once a day):
 * whether my marks match the portal's, each that differs, and each the portal has that
 * AcadKit doesn't. Shown once the Mac has read the marks, while Settings has the check
 * on or in shadow.
 */
export default function PortalMarksCard() {
  const mode = useSettings().data?.portal_check ?? "off";
  const { data: report } = usePortalCheck();
  const marks = report?.marks;
  const head = marksHeadline(marks);
  if (mode === "off" || !marks || !head) return null;

  const Icon = TONE[head.tone].icon;
  const lines = marksWorthSaying(marks);
  const read = istParts(marks.at);

  return (
    <section className="card space-y-3 p-4" aria-label="Portal marks">
      <p className="eyebrow text-muted">Portal marks{mode === "shadow" && " · shadow week"}</p>

      <p className={cn("flex items-start gap-2 text-sm font-bold", TONE[head.tone].text)}>
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        {head.text}
      </p>

      {lines.length > 0 && (
        <ul className="space-y-2.5">
          {lines.map((l) => (
            <li key={l.key} className="text-sm">
              <span className={cn("block font-semibold", l.differs ? "text-ink" : "text-muted")}>{l.title}</span>
              <span className="block text-xs text-muted">{l.body}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] font-medium text-muted">
        {marks.outcome === "failed" ? "Tried" : "Read"} {relativeDay(read.date)}, {formatTime(read.time)} · once a day
      </p>
    </section>
  );
}
