import { formatTime, istParts, relativeDay } from "@acadkit/core/dates";
import { TONE } from "@/components/portal-tone";
import { usePortalCheck, useSettings } from "@/hooks/useData";
import { examsHeadline, examsLines } from "@/lib/portalCheck";
import { cn } from "@/lib/utils";

/**
 * Deadlines' portal card (scripts/portal-check.mjs reads the Exam Time Table once a day):
 * every end-sem the portal lists for my subjects, whether my deadlines match, and each
 * hall and seat once assigned. Shown once the Mac has read the timetable, while Settings
 * has the check on or in shadow.
 */
export default function PortalExamsCard() {
  const mode = useSettings().data?.portal_check ?? "off";
  const { data: report } = usePortalCheck();
  const exams = report?.exams;
  const head = examsHeadline(exams);
  if (mode === "off" || !exams || !head) return null;

  const Icon = TONE[head.tone].icon;
  const lines = examsLines(exams);
  const read = istParts(exams.at);

  return (
    <section className="card space-y-3 p-4" aria-label="Exam timetable">
      <p className="eyebrow text-muted">Exam timetable{mode === "shadow" && " · shadow week"}</p>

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
        {exams.outcome === "failed" ? "Tried" : "Read"} {relativeDay(read.date)}, {formatTime(read.time)} · once a day
      </p>
    </section>
  );
}
