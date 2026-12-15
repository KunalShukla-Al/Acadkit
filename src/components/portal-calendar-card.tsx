import { formatTime, istParts, relativeDay } from "@acadkit/core/dates";
import { TONE } from "@/components/portal-tone";
import { usePortalCheck, useSettings } from "@/hooks/useData";
import { calendarHeadline, calendarLines } from "@/lib/portalCheck";
import { cn } from "@/lib/utils";

/**
 * Calendar's portal card (scripts/portal-check.mjs reads the Academic Calendar every check):
 * whether my day orders match the college's, each day ahead that doesn't, and the declared
 * days it now carries. Shown once the Mac has read the calendar, while Settings has the
 * check on or in shadow.
 */
export default function PortalCalendarCard() {
  const mode = useSettings().data?.portal_check ?? "off";
  const { data: report } = usePortalCheck();
  const calendar = report?.calendar;
  const head = calendarHeadline(calendar);
  if (mode === "off" || !calendar || !head) return null;

  const Icon = TONE[head.tone].icon;
  const lines = calendarLines(calendar);
  const read = istParts(calendar.at);

  return (
    <section className="card space-y-3 p-4" aria-label="College calendar">
      <p className="eyebrow text-muted">College calendar{mode === "shadow" && " · shadow week"}</p>

      <p className={cn("flex items-start gap-2 text-sm font-bold", TONE[head.tone].text)}>
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        {head.text}
      </p>

      {lines.length > 0 && (
        <ul className="space-y-1.5">
          {lines.map((l) => (
            <li key={l} className="text-sm text-muted">
              {l}
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] font-medium text-muted">
        {calendar.outcome === "failed" ? "Tried" : "Read"} {relativeDay(read.date)}, {formatTime(read.time)}
        {calendar.template && ` · ${calendar.template.replace(/\s*template$/i, "")} calendar`}
      </p>
    </section>
  );
}
