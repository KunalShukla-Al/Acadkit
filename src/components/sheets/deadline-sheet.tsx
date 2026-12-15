import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import {
  useAddDeadline,
  useDeleteDeadline,
  useSettings,
  useSubjects,
  useTimetable,
  useUpdateDeadline,
} from "@/hooks/useData";
import { useResetOn } from "@/hooks/useResetOn";
import { derivedTitle, isEndSem } from "@/lib/deadlines";
import { labelMatchKey } from "@acadkit/core/componentLabel";
import { assessmentFor } from "@acadkit/core/plan";
import { getDayInfo, semesterWindow } from "@acadkit/core/calendar";
import { DEFAULT_DUE_TIME, describeDueTime, suggestDueTime } from "@acadkit/core/dueTime";
import { EXAM_SOURCE } from "@acadkit/core/portalExams";
import { formatPrep, prepWindows } from "@/lib/prep";
import { formatDate, formatTime, todayISO } from "@acadkit/core/dates";
import type { Deadline, DeadlinePriority, DeadlineType, Subject } from "@acadkit/core/types";

/** The end-sem, offered beside the internal components of every subject that has one. */
const END_SEM = "end-sem";

/** What a deadline can be: the subject's planned components, then its end-sem, out of the external weight. */
function componentChoices(subject: Subject | undefined): { key: string; label: string; max: number }[] {
  if (!subject) return [];
  const plan = assessmentFor(subject);
  const external = subject.internal_only ? 0 : 100 - plan.internal;
  return [...plan.components, ...(external > 0 ? [{ key: END_SEM, label: "End Sem", max: external }] : [])];
}

interface DeadlineSheetProps {
  open: boolean;
  onClose: () => void;
  deadline: Deadline | null;
  /** Pre-fill the date (e.g. from the calendar page). */
  defaultDate?: string;
}

export function DeadlineSheet({ open, onClose, deadline, defaultDate }: DeadlineSheetProps) {
  const { data: subjects } = useSubjects();
  const { data: timetable } = useTimetable();
  const { data: settings } = useSettings();
  const add = useAddDeadline();
  const update = useUpdateDeadline();
  const remove = useDeleteDeadline();

  const [subjectId, setSubjectId] = useState<string>("");
  const [type, setType] = useState<DeadlineType>("assignment");
  const [priority, setPriority] = useState<DeadlinePriority>("medium");
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState(DEFAULT_DUE_TIME);
  /** Once you set a time by hand, the timetable stops suggesting one. */
  const [timeTouched, setTimeTouched] = useState(false);
  const [maxMarks, setMaxMarks] = useState("");
  /** Key of the planned component this deadline is, or "" for none. */
  const [componentKey, setComponentKey] = useState("");

  useResetOn(open ? (deadline?.id ?? `new ${defaultDate ?? ""}`) : null, () => {
    if (deadline) {
      const due = new Date(deadline.due_date);
      setSubjectId(deadline.subject_id ?? "");
      setType(deadline.type);
      setPriority(deadline.priority);
      setDate(
        `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`
      );
      setTime(
        `${String(due.getHours()).padStart(2, "0")}:${String(due.getMinutes()).padStart(2, "0")}`
      );
      setMaxMarks(deadline.max_marks != null ? String(deadline.max_marks) : "");
      // An existing deadline's time was chosen once already; re-deriving
      // it on open would quietly move a date you had settled.
      setTimeTouched(true);
      // Re-select the component this deadline names, so editing doesn't
      // silently demote it back to a free-standing test.
      const owner = (subjects ?? []).find((s) => s.id === deadline.subject_id);
      const choices = componentChoices(owner);
      const match = isEndSem(deadline, semesterWindow(settings).end)
        ? choices.find((c) => c.key === END_SEM)
        : choices.find((c) => labelMatchKey(c.label) === labelMatchKey(deadline.title));
      setComponentKey(match?.key ?? "");
    } else {
      setSubjectId("");
      setType("assignment");
      setPriority("medium");
      setDate(defaultDate ?? todayISO());
      setTime(DEFAULT_DUE_TIME);
      setTimeTouched(false);
      setMaxMarks("");
      setComponentKey("");
    }
  });

  const subject = (subjects ?? []).find((s) => s.id === subjectId);
  const components = componentChoices(subject);
  const picked = components.find((c) => c.key === componentKey);

  /** The due time the timetable implies, refreshed as you pick a subject, a type or a date. */
  const declared = settings?.declared_holidays;
  const semStart = settings?.sem_start ?? null;
  const semEnd = settings?.sem_end ?? null;
  const dayOrder = useMemo(
    () =>
      getDayInfo(date, declared ?? [], semesterWindow({ sem_start: semStart, sem_end: semEnd }))
        .dayOrder,
    [date, declared, semStart, semEnd]
  );
  const suggestion = useMemo(
    () => suggestDueTime(type, subjectId || null, dayOrder, timetable ?? []),
    [type, subjectId, dayOrder, timetable]
  );

  const dueTime = timeTouched ? time : (suggestion?.time ?? DEFAULT_DUE_TIME);

  /** The free periods between now and this deadline. */
  const prep = useMemo(() => {
    if (!date || !dueTime) return [];
    const now = new Date();
    return prepWindows({
      due: new Date(`${date}T${dueTime}:00`).toISOString(),
      timetable: timetable ?? [],
      declared: declared ?? [],
      window: semesterWindow({ sem_start: semStart, sem_end: semEnd }),
      fromMinutes: now.getHours() * 60 + now.getMinutes(),
    });
  }, [date, dueTime, timetable, declared, semStart, semEnd]);

  /** Point a deadline at a component you have already declared. */
  function pickComponent(key: string) {
    setComponentKey(key);
    const c = components.find((x) => x.key === key);
    if (c) setMaxMarks(String(c.max));
    if (key === END_SEM) setType("exam");
  }

  function save() {
    const due = new Date(`${date}T${dueTime}:00`);
    const payload = {
      // `title` is NOT NULL and appears in the JSON export, so it's derived rather than dropped now the field is gone.
      title: picked ? picked.label : derivedTitle(type, subject),
      subject_id: subjectId || null,
      type,
      priority,
      due_date: due.toISOString(),
      status: deadline?.status ?? ("pending" as const),
      // Blank means "no marks attached", not zero - a lab record has no
      // denominator and shouldn't be made to invent one.
      max_marks: maxMarks.trim() ? Number(maxMarks) : null,
    };
    if (deadline) update.mutate({ id: deadline.id, patch: payload });
    else add.mutate(payload);
    onClose();
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={deadline ? "Edit deadline" : "New deadline"}
    >
      <div className="space-y-4">
        <Field label="Subject (optional)">
          <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">No subject</option>
            {(subjects ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>

        {components.length > 0 && (
          <Field label="Which component?">
            <Select value={componentKey} onChange={(e) => pickComponent(e.target.value)}>
              <option value="">Not one of the planned components</option>
              {components.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label} · {c.max} marks
                </option>
              ))}
            </Select>
            <p className="mt-1.5 text-[11px] text-muted">
              Picking one dates a component the plan already has, instead of adding another.
              Change the marks below if this is only part of it.
            </p>
          </Field>
        )}

        <Field label="Type">
          <Segmented
            layoutId="deadline-type"
            options={[
              { value: "assignment", label: "Assignment" },
              { value: "exam", label: "Exam" },
              { value: "lab", label: "Lab" },
              { value: "other", label: "Other" },
            ]}
            value={type}
            onChange={(v) => setType(v as DeadlineType)}
          />
        </Field>

        <Field label="Priority">
          <Segmented
            layoutId="deadline-priority"
            options={[
              { value: "low", label: "Low" },
              { value: "medium", label: "Medium" },
              { value: "high", label: "High" },
            ]}
            value={priority}
            onChange={(v) => setPriority(v as DeadlinePriority)}
          />
        </Field>

        <Field label="Out of (optional)">
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            placeholder="e.g. 50 - leave blank if it carries no marks"
            value={maxMarks}
            onChange={(e) => setMaxMarks(e.target.value)}
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Due date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Time">
            <Input
              type="time"
              value={dueTime}
              onChange={(e) => {
                setTime(e.target.value);
                setTimeTouched(true);
              }}
            />
            {suggestion && !timeTouched && (
              <p className="mt-1.5 text-[11px] text-muted">{describeDueTime(suggestion)}</p>
            )}
          </Field>
        </div>

        {prep.length > 0 && (
          <div className="rounded-2xl border bg-surface-2/40 p-3">
            <p className="text-xs font-bold">
              {prep.length} free period{prep.length === 1 ? "" : "s"} before this
            </p>
            <ul className="mt-1.5 space-y-1 text-[11px] text-muted">
              {prep.slice(0, 3).map((w) => (
                <li key={`${w.date}-${w.start}`}>
                  {formatDate(w.date)} · {formatTime(w.start)}–{formatTime(w.end)} ·{" "}
                  <span className="font-semibold">{formatPrep(w.minutes)}</span> free between
                  classes
                </li>
              ))}
              {prep.length > 3 && <li>…and {prep.length - 3} more</li>}
            </ul>
          </div>
        )}

        {deadline?.source && (
          <p className="text-[11px] text-muted">
            {deadline.source.startsWith(EXAM_SOURCE) ? deadline.source : `Read from ${deadline.source.split("/").pop()}`}.
          </p>
        )}

        <div className="flex gap-2.5 pt-1">
          {deadline && (
            <Button
              variant="danger"
              size="icon"
              className="h-12 w-12 shrink-0 rounded-2xl"
              aria-label="Delete deadline"
              onClick={() => {
                remove.mutate(deadline.id);
                onClose();
              }}
            >
              <Trash2 className="h-[18px] w-[18px]" />
            </Button>
          )}
          <Button size="lg" className="h-12 flex-1" onClick={save}>
            {deadline ? "Save changes" : "Add deadline"}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
