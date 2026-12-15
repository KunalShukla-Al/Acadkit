import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { type MutationEnvelope, type MutationName } from "@/api/mutations";
import { broadcastInvalidate } from "@/lib/broadcast";
import { useAppStore } from "@/store/app";
import type { PendingMark } from "@/lib/autoMark";
import type { Suggestion, SuggestionStatus } from "@/lib/suggestions";
import type {
  AttendanceRecord,
  Deadline,
  Mark,
  SemesterArchive,
  Settings,
  Subject,
  TimetableSlot,
} from "@acadkit/core/types";
import { fetchSettings } from "@/api/settings";
import { fetchSubjects } from "@/api/subjects";
import { fetchTimetable } from "@/api/timetable";
import { deleteAutoMarks, fetchAttendance, insertAutoMarks } from "@/api/attendance";
import { fetchDeadlines } from "@/api/deadlines";
import { fetchArchives } from "@/api/history";
import { fetchMarks } from "@/api/marks";
import { fetchPortalCheck, fetchPortalSnapshots } from "@/api/portal";
import { baselines } from "@/lib/portalBaselines";
import { PlanTick, fetchPlanTicks } from "@/api/runup";
import { fetchDeskProgress } from "@/api/desk";
import { blankProgress, type DeskProgress } from "@/lib/desk";
import { fetchSuggestionHistory, fetchSuggestions } from "@/api/suggestions";

// Falls back to the last known PIN so components kept alive briefly
// during teardown (exit animations, PIN reset) don't crash the tree.
let lastPin = useAppStore.getState().pin ?? "";
useAppStore.subscribe((s) => {
  if (s.pin) lastPin = s.pin;
});

export function usePin(): string {
  const pin = useAppStore((s) => s.pin);
  return pin ?? lastPin;
}

/**
 * For rows the client shows but never addresses by id - an attendance
 * row is keyed by (subject, date, start_time), so its optimistic id only
 * has to be unique on screen.
 */
const tempId = () => `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** A row to insert. Its id is generated here (see `withId`); the server fills the rest. */
type NewRow<T> = Omit<T, "id" | "device_id" | "created_at" | "added_at"> & { id?: string };

/** Inserts carry an id generated on the client, so the row the UI shows before the write lands is the row the server stores. */
function withId<T extends { id?: string }>(row: T): T & { id: string } {
  return { ...row, id: row.id ?? crypto.randomUUID() };
}

function invalidate(qc: QueryClient, pin: string, roots: string[]) {
  for (const root of roots) void qc.invalidateQueries({ queryKey: [root, pin] });
  broadcastInvalidate(roots);
}

/** Generic optimistic mutation over a single list/object query. */
export function useOptimistic<TVars, TData>(opts: {
  pin: string;
  name: MutationName;
  root: string;
  extraRoots?: string[];
  updater: (old: TData | undefined, vars: TVars) => TData | undefined;
  errorMessage?: string;
  /** Runs once per call, before the optimistic update and the write see the variables. */
  prepare?: (vars: TVars) => TVars;
}) {
  const qc = useQueryClient();
  const key = [opts.root, opts.pin];
  const m = useMutation({
    // No mutationFn: it comes from the defaults registered against this
    // key, so a rehydrated copy of this mutation resolves the same one.
    mutationKey: [opts.name],
    onMutate: async ({ vars }: MutationEnvelope<TVars>) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<TData>(key);
      qc.setQueryData<TData>(key, (old) => opts.updater(old, vars));
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      if (ctx) qc.setQueryData(key, ctx.prev);
      toast.error(opts.errorMessage ?? "Couldn't save - check your connection", {
        description: err instanceof Error ? err.message : undefined,
      });
    },
    onSettled: () => invalidate(qc, opts.pin, [opts.root, ...(opts.extraRoots ?? [])]),
  });

  const pin = opts.pin;
  const prepare = opts.prepare ?? ((vars: TVars) => vars);
  return {
    ...m,
    mutate: (vars: TVars) => m.mutate({ pin, vars: prepare(vars) }),
    mutateAsync: (vars: TVars) => m.mutateAsync({ pin, vars: prepare(vars) }),
  };
}

// ---------- settings ----------

export function useSettings() {
  const pin = usePin();
  return useQuery({
    queryKey: ["settings", pin],
    queryFn: () => fetchSettings(pin),
  });
}

export function useUpdateSettings() {
  const pin = usePin();
  return useOptimistic<Partial<Settings>, Settings | null>({
    pin,
    root: "settings",
    name: "settings.update",
    updater: (old, patch) => (old ? { ...old, ...patch } : old),
  });
}

// ---------- subjects ----------

export function useSubjects() {
  const pin = usePin();
  return useQuery({
    queryKey: ["subjects", pin],
    queryFn: () => fetchSubjects(pin),
  });
}

export function useAddSubject() {
  const pin = usePin();
  return useOptimistic<NewRow<Subject>, Subject[]>({
    pin,
    root: "subjects",
    name: "subjects.add",
    prepare: withId,
    updater: (old, s) => [...(old ?? []), { ...s, id: s.id!, device_id: pin }],
  });
}

export function useUpdateSubject() {
  const pin = usePin();
  return useOptimistic<{ id: string; patch: Partial<Subject> }, Subject[]>({
    pin,
    root: "subjects",
    name: "subjects.update",
    updater: (old, { id, patch }) =>
      old?.map((s) => (s.id === id ? { ...s, ...patch } : s)),
  });
}

export function useDeleteSubject() {
  const pin = usePin();
  return useOptimistic<string, Subject[]>({
    pin,
    root: "subjects",
    extraRoots: ["timetable", "attendance", "marks"],
    name: "subjects.delete",
    updater: (old, id) => old?.filter((s) => s.id !== id),
  });
}

// ---------- timetable ----------

export function useTimetable() {
  const pin = usePin();
  return useQuery({
    queryKey: ["timetable", pin],
    queryFn: () => fetchTimetable(pin),
  });
}

export function useAddSlot() {
  const pin = usePin();
  return useOptimistic<NewRow<TimetableSlot>, TimetableSlot[]>({
    pin,
    root: "timetable",
    name: "timetable.add",
    prepare: withId,
    updater: (old, slot) => [...(old ?? []), { ...slot, id: slot.id!, device_id: pin }],
  });
}

export function useUpdateSlot() {
  const pin = usePin();
  return useOptimistic<{ id: string; patch: Partial<TimetableSlot> }, TimetableSlot[]>({
    pin,
    root: "timetable",
    name: "timetable.update",
    updater: (old, { id, patch }) =>
      old?.map((s) => (s.id === id ? { ...s, ...patch } : s)),
  });
}

export function useDeleteSlot() {
  const pin = usePin();
  return useOptimistic<string, TimetableSlot[]>({
    pin,
    root: "timetable",
    name: "timetable.delete",
    updater: (old, id) => old?.filter((s) => s.id !== id),
  });
}

// ---------- attendance ----------

export function useAttendance() {
  const pin = usePin();
  return useQuery({
    queryKey: ["attendance", pin],
    queryFn: () => fetchAttendance(pin),
  });
}

export type AttendanceUpsert = Omit<AttendanceRecord, "id" | "device_id">;

export function useMarkAttendance() {
  const pin = usePin();
  return useOptimistic<AttendanceUpsert, AttendanceRecord[]>({
    pin,
    root: "attendance",
    name: "attendance.mark",
    updater: (old, record) => {
      const rest = (old ?? []).filter(
        (r) =>
          !(
            r.subject_id === record.subject_id &&
            r.date === record.date &&
            r.start_time === record.start_time
          )
      );
      return [{ ...record, id: tempId(), device_id: pin }, ...rest];
    },
    errorMessage: "Couldn't mark attendance",
  });
}

export function useUnmarkAttendance() {
  const pin = usePin();
  return useOptimistic<
    { subject_id: string; date: string; start_time: string },
    AttendanceRecord[]
  >({
    pin,
    root: "attendance",
    name: "attendance.unmark",
    updater: (old, key) =>
      old?.filter(
        (r) =>
          !(
            r.subject_id === key.subject_id &&
            r.date === key.date &&
            r.start_time === key.start_time
          )
      ),
  });
}

// ---------- marks ----------

/**
 * Fill in every past unmarked class as present. Not optimistic: the row
 * count matters to the user, and a bulk write that quietly rolled back
 * would leave the attendance page lying.
 */
export function useAutoMark() {
  const pin = usePin();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rows: PendingMark[]) => insertAutoMarks(pin, rows),
    onSuccess: (count) => {
      void qc.invalidateQueries({ queryKey: ["attendance", pin] });
      broadcastInvalidate(["attendance"]);
      toast.success(
        count ? `Marked ${count} past class${count > 1 ? "es" : ""} present` : "Already up to date"
      );
    },
    onError: () => toast.error("Couldn't auto-mark attendance"),
  });
}

/** Undo: delete only the rows auto-marking created. */
export function useClearAutoMarks() {
  const pin = usePin();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteAutoMarks(pin),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["attendance", pin] });
      broadcastInvalidate(["attendance"]);
      toast.success("Removed auto-marked classes");
    },
    onError: () => toast.error("Couldn't remove auto-marked classes"),
  });
}

export function useMarks() {
  const pin = usePin();
  return useQuery({
    queryKey: ["marks", pin],
    queryFn: () => fetchMarks(pin),
  });
}

/**
 * The portal counts attendance builds on: snapshots from a pasted page or the Mac's
 * check. With the portal check on, none, so every number is my own marks
 * (src/lib/portalCheck.ts). Empty until migration 012 runs.
 */
export function usePortalSnapshots() {
  const pin = usePin();
  const mode = useSettings().data?.portal_check;
  return useQuery({
    queryKey: ["portal_snapshots", pin],
    queryFn: () => fetchPortalSnapshots(pin),
    select: (rows) => baselines(mode, rows),
  });
}

/** The portal's snapshots as stored, whatever the check's mode: when it last reported, for sync health. */
export function usePortalReadings() {
  const pin = usePin();
  return useQuery({
    queryKey: ["portal_snapshots", pin],
    queryFn: () => fetchPortalSnapshots(pin),
  });
}

/** The Mac's last portal check, while Settings has it on or in shadow. */
export function usePortalCheck() {
  const pin = usePin();
  const mode = useSettings().data?.portal_check ?? "off";
  return useQuery({
    queryKey: ["portal_check", pin],
    queryFn: () => fetchPortalCheck(pin),
    enabled: mode !== "off",
    staleTime: 5 * 60_000,
  });
}

export function useAddMark() {
  const pin = usePin();
  return useOptimistic<NewRow<Mark>, Mark[]>({
    pin,
    root: "marks",
    name: "marks.add",
    prepare: withId,
    updater: (old, mark) => [...(old ?? []), { ...mark, id: mark.id!, device_id: pin }],
  });
}

export function useUpdateMark() {
  const pin = usePin();
  return useOptimistic<{ id: string; patch: Partial<Mark> }, Mark[]>({
    pin,
    root: "marks",
    name: "marks.update",
    updater: (old, { id, patch }) =>
      old?.map((m) => (m.id === id ? { ...m, ...patch } : m)),
  });
}

export function useDeleteMark() {
  const pin = usePin();
  return useOptimistic<string, Mark[]>({
    pin,
    root: "marks",
    name: "marks.delete",
    updater: (old, id) => old?.filter((m) => m.id !== id),
  });
}

// ---------- deadlines ----------

export function useDeadlines() {
  const pin = usePin();
  return useQuery({
    queryKey: ["deadlines", pin],
    queryFn: () => fetchDeadlines(pin),
  });
}

// ---------- semester archives ----------

export function useArchives() {
  const pin = usePin();
  return useQuery({
    queryKey: ["archives", pin],
    queryFn: () => fetchArchives(pin),
  });
}

export function useDeleteArchive() {
  const pin = usePin();
  return useOptimistic<string, SemesterArchive[]>({
    pin,
    root: "archives",
    name: "archives.delete",
    updater: (old, id) => old?.filter((a) => a.id !== id),
  });
}

export function useAddDeadline() {
  const pin = usePin();
  return useOptimistic<NewRow<Deadline>, Deadline[]>({
    pin,
    root: "deadlines",
    name: "deadlines.add",
    prepare: withId,
    updater: (old, d) => [...(old ?? []), { ...d, id: d.id!, device_id: pin }],
  });
}

export function useUpdateDeadline() {
  const pin = usePin();
  return useOptimistic<{ id: string; patch: Partial<Deadline> }, Deadline[]>({
    pin,
    root: "deadlines",
    name: "deadlines.update",
    updater: (old, { id, patch }) =>
      old?.map((d) => (d.id === id ? { ...d, ...patch } : d)),
  });
}

export function useDeleteDeadline() {
  const pin = usePin();
  return useOptimistic<string, Deadline[]>({
    pin,
    root: "deadlines",
    name: "deadlines.delete",
    updater: (old, id) => old?.filter((d) => d.id !== id),
  });
}

// ---------- suggestions (from the study folder) ----------

export function useSuggestions() {
  const pin = usePin();
  return useQuery({
    queryKey: ["suggestions", pin],
    queryFn: () => fetchSuggestions(pin),
  });
}

/** Your past Add/Dismiss decisions, which the suggestion ranker learns from. */
export function useSuggestionHistory() {
  const pin = usePin();
  return useQuery({
    queryKey: ["suggestion_history", pin],
    queryFn: () => fetchSuggestionHistory(pin),
    staleTime: 5 * 60_000,
  });
}

/** Add or Dismiss. Either way the suggestion leaves the list at once. */
export function useDecideSuggestion() {
  const pin = usePin();
  return useOptimistic<{ id: string; status: SuggestionStatus; decided_at?: string }, Suggestion[]>({
    pin,
    root: "suggestions",
    extraRoots: ["suggestion_history"],
    name: "suggestions.status",
    // The moment you tapped, carried in the queued write.
    prepare: (v) => ({ ...v, decided_at: v.decided_at ?? new Date().toISOString() }),
    updater: (old, { id }) => old?.filter((s) => s.id !== id),
  });
}

// ---------- run-up ticks ----------

export function usePlanTicks() {
  const pin = usePin();
  return useQuery({
    queryKey: ["plan-ticks", pin],
    queryFn: () => fetchPlanTicks(pin),
  });
}

/**
 * Tick or untick a run-up task. A named write, so a tick made offline
 * survives closing the app and lands when the network is back.
 */
export function useSetPlanTick() {
  const pin = usePin();
  return useOptimistic<{ task_id: string; done: boolean }, PlanTick[]>({
    pin,
    root: "plan-ticks",
    name: "runup.tick",
    updater: (old, v) => {
      const rest = (old ?? []).filter((t) => t.task_id !== v.task_id);
      return v.done ? [...rest, { task_id: v.task_id, done_at: new Date().toISOString() }] : rest;
    },
    errorMessage: "Couldn't save that tick",
  });
}

/** The Desk's picks, flags and topic status (migration 065). */
export function useDeskProgress() {
  const pin = usePin();
  return useQuery({
    queryKey: ["desk-progress", pin],
    queryFn: () => fetchDeskProgress(pin),
  });
}

/**
 * Change one Desk item. The change is merged into the row already held, so
 * the queued write carries the whole row and a later change never loses an
 * earlier one, even offline.
 */
export function useSetDeskProgress() {
  const pin = usePin();
  const qc = useQueryClient();
  return useOptimistic<Partial<DeskProgress> & { item_key: string }, DeskProgress[]>({
    pin,
    root: "desk-progress",
    name: "desk.progress",
    prepare: (v) => {
      const held = qc.getQueryData<DeskProgress[]>(["desk-progress", pin])?.find((r) => r.item_key === v.item_key);
      return { ...(held ?? blankProgress(v.item_key)), ...v, updated_at: new Date().toISOString() };
    },
    updater: (old, v) => [...(old ?? []).filter((r) => r.item_key !== v.item_key), v as DeskProgress],
    errorMessage: "Couldn't save that",
  });
}
