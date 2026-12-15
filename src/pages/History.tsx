import { cgpaLadder, completedRecord } from "@acadkit/core/cgpa";
import { lazy, Suspense, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Archive, ChevronDown, GraduationCap, Loader2, Plus, Target, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useDialog } from "@/hooks/useDialog";
import { Button } from "@/components/ui/button";
import { Dot, EmptyState, Skeleton } from "@/components/ui/misc";
import { GradeBadge } from "@/components/viz/grade-badge";
import { AnimatedNumber } from "@/components/viz/animated-number";
import {
  useArchives,
  useAttendance,
  usePortalSnapshots,
  useDeleteArchive,
  useMarks,
  useSettings,
  useSubjects,
  useTimetable,
  useUpdateSettings,
} from "@/hooks/useData";
import { PastSemesterSheet } from "@/components/sheets/past-semester-sheet";
import { ATTENDANCE_BANDS } from "@/lib/pastRecord";
import { DegreePlan } from "@/components/insights/degree-plan";
import { buildEffectiveMap, semesterWindow } from "@acadkit/core/calendar";
import { attendanceLine, attendancePattern, marksPattern } from "@/lib/archivePattern";
import { useNavigate } from "react-router-dom";
import { COPY } from "@/lib/copy";
import { say, VOICE } from "@/lib/voice";
import { useTone } from "@/hooks/useTone";
import { computeOverallAttendance } from "@acadkit/core/attendance";
import { groupMarksBySubject, type Grade } from "@acadkit/core/grades";
import { computeSgpa } from "@acadkit/core/plan";
import { useAppStore } from "@/store/app";
import { formatDate } from "@acadkit/core/dates";
import { cn } from "@/lib/utils";
import type { SemesterArchive, SubjectArchiveRow } from "@acadkit/core/types";
import { fetchForecasts, insertArchive } from "@/api/history";
import { fetchSnapshotHistory } from "@/api/portal";

const PortalResultsCard = lazy(() => import("@/components/portal-results-card"));

function SemesterCard({
  archive,
  onDelete,
}: {
  archive: SemesterArchive;
  onDelete: (a: SemesterArchive) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <motion.section
     
      className="card overflow-hidden"
    >
      <button className="flex w-full items-center gap-4 p-5 text-left" onClick={() => setOpen((v) => !v)}>
        <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-accent/10">
          <span className="text-xl font-extrabold tabular accent-gradient-text">
            {archive.sgpa === null ? "—" : archive.sgpa.toFixed(2)}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{archive.label}</p>
          <p className="text-xs font-medium text-muted">
            {archive.credits ?? 0} credits · {archive.summary.length} subjects
            {archive.summary.length > 0 && archive.summary.every((r) => r.total === null)
              ? " · from transcript"
              : archive.archived_at
                ? ` · archived ${formatDate(archive.archived_at.slice(0, 10))}`
                : ""}
          </p>
        </div>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} className="border-t">
          <div className="space-y-1.5 p-4">
            {archive.summary.map((r: SubjectArchiveRow) => (
              <div key={r.code} className="flex items-center gap-3 rounded-xl bg-surface-2/40 px-3 py-2">
                <Dot color={r.color_hex} className="h-2 w-2" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{r.name}</span>
                  {(attendanceLine(r.attendance) || (r.marks?.items.length ?? 0) > 0) && (
                    <span className="block truncate text-[11px] font-medium text-muted">
                      {[
                        attendanceLine(r.attendance),
                        r.marks?.items.length ? r.marks.items.map((m) => `${m.label} ${m.got}/${m.max}`).join(" · ") : null,
                      ]
                        .filter(Boolean)
                        .join(" — ")}
                    </span>
                  )}
                </span>
                {r.attendancePct !== null ? (
                  <span className="text-xs font-medium tabular text-muted">{Math.round(r.attendancePct)}%</span>
                ) : (
                  r.attendanceBand && (
                    <span className="text-xs font-medium tabular text-muted" title="Attendance band from the grade card">
                      {ATTENDANCE_BANDS[r.attendanceBand]}
                    </span>
                  )
                )}
                <span className="flex items-center gap-0.5">
                  <GradeBadge grade={r.grade as Grade} />
                  {r.starred && <span className="text-sm font-extrabold text-ink">*</span>}
                </span>
              </div>
            ))}
            <Button
              variant="danger"
              size="sm"
              className="mt-2"
              onClick={() => onDelete(archive)}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete this record
            </Button>
          </div>
        </motion.div>
      )}
    </motion.section>
  );
}

export default function History() {
  const tone = useTone();
  const { confirm, promptText } = useDialog();
  const navigate = useNavigate();
  const pin = useAppStore((s) => s.pin)!;
  const qc = useQueryClient();
  const { data: archives, isLoading } = useArchives();
  const { data: subjects } = useSubjects();
  const { data: marks } = useMarks();
  const { data: attendance } = useAttendance();
  const { data: snapshots } = usePortalSnapshots();
  const { data: timetable } = useTimetable();
  const { data: settings } = useSettings();
  const deleteArchive = useDeleteArchive();
  const updateSettings = useUpdateSettings();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const current = useMemo(
    () => computeSgpa(subjects ?? [], groupMarksBySubject(marks ?? [])),
    [subjects, marks]
  );
  const currentCodes = useMemo(() => (subjects ?? []).map((s) => s.code), [subjects]);

  const { cgpa, completed, cgpaWithCurrent, ladder } = useMemo(() => {
    const record = completedRecord(archives ?? []);
    let cgpaWithCurrent: number | null = record.cgpa;
    if (current.sgpa !== null && current.totalCredits > 0) {
      const totalCr = record.credits + current.totalCredits;
      cgpaWithCurrent =
        totalCr > 0 ? (record.points + current.sgpa * current.totalCredits) / totalCr : null;
    }
    return {
      cgpa: record.cgpa,
      completed: record.semesters,
      cgpaWithCurrent,
      // What this semester has to return to land on each rung. The
      // inverse of the number above, which is the direction you can
      // actually act on in week three.
      ladder: cgpaLadder(record, current.totalCredits),
    };
  }, [archives, current]);

  async function archiveNow() {
    const overall = computeOverallAttendance(subjects ?? [], attendance ?? [], snapshots ?? []);
    const attBySubject = new Map(overall.subjects.map((s) => [s.subject.id, s.percentage]));
    const counted = new Map(overall.subjects.map((s) => [s.subject.id, { attended: s.attended, total: s.total }]));
    // The portal's count over the term and the weekly forecasts: kept in the patterns below,
    // since both tables are cleared when the next semester starts.
    const [portalHistory, forecasts] = await Promise.all([fetchSnapshotHistory(pin).catch(() => []), fetchForecasts(pin).catch(() => [])]);
    // Each class read against the calendar (its day order) and the timetable (lab or theory).
    const dayOrders = buildEffectiveMap(
      settings?.declared_holidays ?? [],
      semesterWindow({ sem_start: settings?.sem_start ?? null, sem_end: settings?.sem_end ?? null })
    );
    const context = { dayOrders, timetable: timetable ?? [] };
    const summary: SubjectArchiveRow[] = current.rows
      .filter((r) => r.marks.hasAnyMarks || r.subject.credits > 0)
      .map((r) => ({
        code: r.subject.code,
        name: r.subject.name,
        credits: r.subject.credits,
        grade: r.marks.grade,
        points: r.marks.points,
        total: r.marks.predictedTotal,
        attendancePct: attBySubject.get(r.subject.id) ?? null,
        color_hex: r.subject.color_hex,
        attendance: attendancePattern(r.subject, attendance ?? [], portalHistory, counted.get(r.subject.id), context),
        marks: marksPattern(r.subject, marks ?? [], forecasts),
      }));

    const defaultLabel = `Semester ${settings?.semester ?? (archives?.length ?? 0) + 1}`;
    const label = await promptText({
      title: "Name this semester",
      body: "Saved to your history with its SGPA, and each subject's grade, every class attended or missed, and every mark.",
      defaultValue: defaultLabel,
      confirmLabel: "Archive",
    });
    if (label === null) return;

    setBusy(true);
    try {
      await insertArchive(pin, {
        label: label.trim() || defaultLabel,
        sgpa: current.sgpa,
        credits: current.totalCredits,
        summary,
        sem_start: settings?.sem_start ?? null,
        sem_end: settings?.sem_end ?? null,
      });
      await qc.invalidateQueries({ queryKey: ["archives", pin] });
      toast.success(COPY.semesterArchived());
      // The recap plays now, while the term it counts is still here;
      // clearing for the new semester is its last card (Wrapped.tsx).
      navigate("/wrapped", { state: { archived: label.trim() || defaultLabel } });
    } catch (err) {
      toast.error("Couldn't archive", {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const hasArchives = (archives ?? []).length > 0;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="px-1">
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">
          {COPY.titleHistory()}
        </h1>
      </div>

      {(settings?.portal_check ?? "off") !== "off" && (
        <Suspense fallback={null}>
          <PortalResultsCard />
        </Suspense>
      )}

      {/* CGPA hero */}
      <section className="card flex items-center justify-around gap-3 p-6">
        <div className="text-center">
          <p className="eyebrow text-muted">CGPA</p>
          <p className="mt-1 text-4xl font-extrabold accent-gradient-text">
            {cgpa === null ? "—" : <AnimatedNumber value={cgpa} decimals={2} />}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {completed} completed semester{completed === 1 ? "" : "s"}
          </p>
        </div>
        {current.sgpa !== null && (
          <>
            <div className="h-12 w-px bg-line/10" />
            <div className="text-center">
              <p className="eyebrow text-muted">
                Incl. this sem
              </p>
              <p className="mt-1 text-4xl font-extrabold text-good-deep">
                {cgpaWithCurrent === null ? "—" : <AnimatedNumber value={cgpaWithCurrent} decimals={2} />}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">predicted so far</p>
            </div>
          </>
        )}
      </section>

      {/* The CGPA above is a number you read. */}
      {/* Only once something is archived. With no prior record CGPA is
          just this semester's SGPA, so every rung reads "need 8.5 for
          8.5" - true, and worth nothing. */}
      {completed > 0 && ladder.length > 0 && (
        <section className="card p-5">
          <p className="eyebrow text-muted">
            To finish this semester at
          </p>
          <ul className="mt-3 space-y-2">
            {ladder.map(({ target, verdict }) => (
              <li key={target} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-bold tabular">{target.toFixed(1)} CGPA</span>
                {verdict.kind === "secured" ? (
                  <span className="text-xs font-semibold text-good-deep">
                    already safe whatever happens
                  </span>
                ) : verdict.kind === "impossible" ? (
                  <span className="text-xs font-semibold text-muted">
                    out of reach - a perfect 10 lands {verdict.shortfall.toFixed(2)} short
                  </span>
                ) : (
                  <span className="flex items-center gap-2 text-xs font-semibold">
                    need <b className="tabular text-accent">{verdict.needed.toFixed(2)}</b> SGPA
                    {/* Aim the whole plan at it: every subject's "what you need" reads target_sgpa. */}
                    {Math.abs((settings?.target_sgpa ?? 0) - Math.ceil(verdict.needed * 100) / 100) < 0.005 ? (
                      <span className="rounded-lg bg-accent/15 px-2 py-0.5 text-[11px] font-bold text-accent-deep">your target</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const t = Math.ceil(verdict.needed * 100) / 100;
                          updateSettings.mutate({ target_sgpa: t });
                          toast.success(`SGPA target set to ${t.toFixed(2)}, for a ${target.toFixed(1)} CGPA`);
                        }}
                        className="flex items-center gap-1 rounded-lg bg-surface-2 px-2 py-0.5 text-[11px] font-bold text-ink hover:bg-surface-2/70"
                        aria-label={`Aim for ${target.toFixed(1)} CGPA`}
                      >
                        <Target className="h-3 w-3" /> aim
                      </button>
                    )}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-muted">
            Across {current.totalCredits} credits this semester
            {completed > 0 ? `, on top of ${completed} archived` : ""}. “Aim” makes it your SGPA target, which every
            subject's plan works toward.
          </p>
        </section>
      )}

      <DegreePlan
        archives={archives ?? []}
        currentCredits={current.totalCredits}
        currentCodes={currentCodes}
        targetSgpa={settings?.target_sgpa ?? 8}
        semester={settings?.semester ?? 1}
      />

      <div className="grid grid-cols-2 gap-3">
        <Button className="w-full" onClick={archiveNow} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
          Archive this semester
        </Button>
        <Button variant="secondary" className="w-full" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" /> Add past semester
        </Button>
      </div>
      <PastSemesterSheet
        open={adding}
        onClose={() => setAdding(false)}
        suggestedLabel={`Semester ${(archives?.length ?? 0) + 1}`}
      />

      {!hasArchives ? (
        <section className="card">
          <EmptyState
            icon={GraduationCap}
            title={say(VOICE.historyEmptyTitle, tone)}
            description={COPY.historyEmptyBody()}
            className="py-8"
          />
        </section>
      ) : (
        <div className="space-y-3">
          {(archives ?? []).map((a) => (
            <SemesterCard
              key={a.id}
              archive={a}
              onDelete={async (arc) => {
                const ok = await confirm({
                  title: `Delete ${arc.label}?`,
                  body: "The archived record goes for good.",
                  confirmLabel: "Delete record",
                  destructive: true,
                });
                if (ok) deleteArchive.mutate(arc.id);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
