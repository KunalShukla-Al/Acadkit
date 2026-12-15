import { AlertTriangle, CheckCircle2, LogIn } from "lucide-react";
import { istParts, formatTime, relativeDay } from "@acadkit/core/dates";
import { usePortalCheck, useSettings } from "@/hooks/useData";
import { headline, marksHeadline, marksWorthSaying, portalPercentage, worthSaying } from "@/lib/portalCheck";
import { cn } from "@/lib/utils";

const TONE = {
  good: { icon: CheckCircle2, text: "text-good-deep" },
  warn: { icon: AlertTriangle, text: "text-warn-deep" },
  bad: { icon: AlertTriangle, text: "text-bad-deep" },
};

/**
 * Attendance's portal check card (scripts/portal-check.mjs): whether my marks match the
 * portal, and for a subject that differs, which classes. Shown while Settings has the
 * check on or in shadow. `mine` is each subject's percentage as AcadKit shows it, set
 * beside the portal's when the check is on.
 */
export function PortalCheckCard({ mine }: { mine: Map<string, number | null> }) {
  const mode = useSettings().data?.portal_check ?? "off";
  const { data: report, isLoading, dataUpdatedAt } = usePortalCheck();
  if (mode === "off" || isLoading) return null;

  // "Over a day" as of the fetch, which refreshes with the query.
  const head = headline(report ?? null, dataUpdatedAt);
  const Icon = report?.outcome === "signed_out" ? LogIn : TONE[head.tone].icon;
  const said = worthSaying(report ?? null);
  const apart =
    mode === "on" && report?.outcome === "ok"
      ? report.subjects.filter((s) => {
          const portal = portalPercentage(s);
          const own = mine.get(s.id);
          return portal != null && own != null && Math.abs(portal - own) >= 0.5;
        })
      : [];
  const checked = report ? istParts(report.at) : null;

  return (
    <section className="card space-y-3 p-4" aria-label="Portal check">
      <p className="eyebrow text-muted">Portal check{mode === "shadow" && " · shadow week"}</p>

      <p className={cn("flex items-start gap-2 text-sm font-bold", TONE[head.tone].text)}>
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        {head.text}
      </p>

      {said.length > 0 && (
        <ul className="space-y-2.5">
          {said.map((s) => (
            <li key={s.code} className="text-sm">
              <span className={cn("block font-semibold", s.check?.state === "mismatch" ? "text-ink" : "text-muted")}>{s.said!.title}</span>
              <span className="block text-xs text-muted">{s.said!.body}</span>
            </li>
          ))}
        </ul>
      )}

      {apart.length > 0 && (
        <ul className="space-y-1 text-xs text-muted">
          {apart.map((s) => (
            <li key={s.code} className="tabular">
              {s.label}: yours {Math.round(mine.get(s.id)!)}% · portal {Math.round(portalPercentage(s)!)}%
            </li>
          ))}
        </ul>
      )}

      {checked && (
        <p className="text-[11px] font-medium text-muted">
          {report?.outcome === "ok" || report?.outcome === "other_semester" ? "Checked" : "Tried"} {relativeDay(checked.date)}, {formatTime(checked.time)}
        </p>
      )}
    </section>
  );
}

/**
 * Marks' portal card (scripts/portal-check.mjs reads Internal Mark Details once a day):
 * whether my marks match the portal's, each that differs, and each the portal has that
 * AcadKit doesn't. Shown once the Mac has read the marks, while Settings has the check
 * on or in shadow.
 */
export function PortalMarksCard() {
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
