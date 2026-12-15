/** The whole account at once: clearing, deleting, exporting and importing it. */

import { labelMatchKey } from "@acadkit/core/componentLabel";
import type {
  AttendanceRecord,
  AttendanceStatus,
  Deadline,
  DeadlinePriority,
  DeadlineStatus,
  DeadlineType,
  ForecastLogRow,
  Mark,
  MarkComponentType,
  PortalSnapshot,
  PortalSnapshotHistory,
  SemesterArchive,
  Settings,
  Subject,
  SubjectType,
  TimetableSlot,
} from "@acadkit/core/types";
import type { Direction, Frequency, Kind } from "@acadkit/core/icici";
import { readGoals } from "@acadkit/core/goals";
import type { MoneyAccount, MoneySource } from "@acadkit/core/money";
import type { Insert } from "@/lib/database";
import type { DeskProgress, DeskResult, DeskStatus } from "@/lib/desk";
import type { Tick } from "@/lib/units";
import { supabase } from "@/lib/supabase";
import { fetchAttendance } from "@/api/attendance";
import { deleteIds, isMissingTable, replaceRows, throwIf } from "@/api/db";
import { fetchDeadlines } from "@/api/deadlines";
import { fetchArchives, fetchForecasts, logForecasts } from "@/api/history";
import { fetchMarks } from "@/api/marks";
import {
  appendSnapshotHistory,
  clearPortalSnapshots,
  fetchPortalSnapshots,
  fetchSnapshotHistory,
} from "@/api/portal";
import { fetchDeskProgress } from "@/api/desk";
import { fetchMoneyBackup, type MoneyEntry, type MoneyRule, type MoneySettings, type MoneySubscription, type MoneyUpcoming } from "@/api/money";
import { fetchPlanTicks, type PlanTick } from "@/api/runup";
import { fetchSettings, updateSettings } from "@/api/settings";
import { fetchSubjects } from "@/api/subjects";
import { fetchTimetable } from "@/api/timetable";
import { fetchTicks } from "@/api/units";

/**
 * Wipe the active semester's academic data (keeps settings + archives). The
 * portal and forecast history the app can't delete go when the Mac moves to
 * the next folder (scripts/lib/semester.mjs).
 */
export async function clearAcademicData(pin: string): Promise<void> {
  // subjects cascade to timetable_slots, attendance, marks
  for (const table of ["deadlines", "subjects", "timetable_slots", "attendance", "marks"] as const) {
    const { error } = await supabase.from(table).delete().eq("device_id", pin);
    throwIf(error);
  }
  // may not exist until migration 012 is run
  await clearPortalSnapshots(pin);
}

/**
 * Reset this account: every row its PIN owns, in one transaction (reset_account, migration 068),
 * including the two histories the app itself may not delete. The sign-in, this phone's
 * notifications and the study files from the Mac stay (docs/account.md).
 */
export async function deleteAllData(pin: string): Promise<void> {
  const { error } = await supabase.rpc("reset_account", { pin });
  if (error?.code !== "PGRST202") return throwIf(error);
  // A database without migration 068 yet: what the app can delete, table by table.
  for (const table of ["deadlines", "subjects", "timetable_slots", "attendance", "marks", "settings"] as const) {
    const { error: e } = await supabase.from(table).delete().eq("device_id", pin);
    throwIf(e);
  }
  const { error: archives } = await supabase.from("semester_archives").delete().eq("device_id", pin);
  if (!isMissingTable(archives)) throwIf(archives);
  await clearPortalSnapshots(pin);
  const { error: tokenError } = await supabase.from("feed_tokens").delete().eq("device_id", pin);
  if (!isMissingTable(tokenError)) throwIf(tokenError);
}

/**
 * The account's data as one file: everything the app keeps for this PIN that it can read. Not in
 * it: the study files (they live in the Mac's study folder), and the record of active days, which
 * the app may write but not read (docs/account.md).
 */
export async function exportAllData(pin: string) {
  const [
    settings,
    subjects,
    timetable,
    attendance,
    marks,
    deadlines,
    archives,
    portalSnapshots,
    snapshotHistory,
    forecasts,
    planTicks,
    deskProgress,
    syllabusTicks,
    money,
  ] = await Promise.all([
    fetchSettings(pin),
    fetchSubjects(pin),
    fetchTimetable(pin),
    fetchAttendance(pin),
    fetchMarks(pin),
    fetchDeadlines(pin),
    fetchArchives(pin),
    fetchPortalSnapshots(pin),
    fetchSnapshotHistory(pin),
    fetchForecasts(pin),
    fetchPlanTicks(pin),
    fetchDeskProgress(pin),
    fetchTicks(pin),
    fetchMoneyBackup(pin),
  ]);
  return {
    acadkit_export: 3,
    exported_at: new Date().toISOString(),
    settings,
    subjects,
    timetable,
    attendance,
    marks,
    deadlines,
    archives,
    portal_snapshots: portalSnapshots,
    // The two histories (migration 029) - what the analysis notebook reads.
    snapshot_history: snapshotHistory,
    forecasts,
    // Progress (export version 2): the day plan's ticks, the Desk's and the syllabus ticks.
    plan_ticks: planTicks,
    desk_progress: deskProgress,
    syllabus_ticks: syllabusTicks,
    // Money (export version 3): entries, rules, upcoming payments, subscriptions, settings.
    ...money,
  };
}

export interface AcadkitExport {
  acadkit_export?: number;
  subjects?: Subject[];
  timetable?: TimetableSlot[];
  attendance?: AttendanceRecord[];
  marks?: Mark[];
  deadlines?: Deadline[];
  settings?: Partial<Settings> | null;
  archives?: SemesterArchive[];
  portal_snapshots?: PortalSnapshot[];
  snapshot_history?: PortalSnapshotHistory[];
  forecasts?: ForecastLogRow[];
  plan_ticks?: PlanTick[];
  desk_progress?: DeskProgress[];
  syllabus_ticks?: Tick[];
  money_entries?: MoneyEntry[];
  money_rules?: MoneyRule[];
  money_upcoming?: MoneyUpcoming[];
  money_subscriptions?: MoneySubscription[];
  money_settings?: MoneySettings | null;
}

export interface ImportOptions {
  subjects: boolean; // subjects + timetable
  history: boolean; // attendance, marks and portal totals
  deadlines: boolean;
  holidays: boolean; // declared holidays + sem dates
  archives: boolean; // past semesters
  progress: boolean; // day-plan, Desk and syllabus progress
  money: boolean; // payments, rules, upcoming payments, subscriptions, settings
}

export interface ImportResult {
  subjects: number;
  /** Subjects this account had, given the details only the file's copy set. */
  filled: number;
  slots: number;
  attendance: number;
  marks: number;
  deadlines: number;
  archives: number;
  progress: number;
  money: number;
}

const codeKey = (code: string) => code.trim().toUpperCase();

// What the database's check constraints accept. A backup can be edited by hand, and one row the
// database would reject must stop the import before anything is written. Records keyed by the
// core types, so a new value in a type shows up here as a type error.
const SUBJECT_TYPES: Record<SubjectType, true> = { theory: true, lab: true };
const ATTENDANCE: Record<AttendanceStatus, true> = { present: true, absent: true, holiday: true, od: true };
const COMPONENTS: Record<MarkComponentType, true> = { CT: true, Lab: true, Assignment: true, Project: true, External: true };
const DEADLINE_TYPES: Record<DeadlineType, true> = { exam: true, assignment: true, lab: true, other: true };
const DEADLINE_STATUSES: Record<DeadlineStatus, true> = { pending: true, done: true };
const PRIORITIES: Record<DeadlinePriority, true> = { low: true, medium: true, high: true };
const DESK_STATUSES: Record<DeskStatus, true> = { new: true, learning: true, done: true, revise: true };
const DESK_RESULTS: Record<DeskResult, true> = { correct: true, wrong: true, unreviewed: true };
const MONEY_ACCOUNTS: Record<MoneyAccount, true> = { savings: true, credit: true, cash: true };
const DIRECTIONS: Record<Direction, true> = { out: true, in: true };
const KINDS: Record<Kind, true> = {
  upi: true, card: true, autopay: true, standing: true, bill: true, emi: true, transfer: true, cash: true, deposit: true, interest: true, charge: true, refund: true,
};
const MONEY_SOURCES: Record<MoneySource, true> = { text: true, email: true, statement: true, manual: true };
const FREQUENCIES: Record<Frequency, true> = { monthly: true, yearly: true, "as presented": true, other: true };
/** A text column's length check, for one that may be null and one that may not. */
const sized = (value: unknown, max: number) => typeof value === "string" && value.length >= 1 && value.length <= max;
const sizedOrNull = (value: unknown, max: number) => value === null || sized(value, max);
const day = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const paise = (value: unknown) => Number.isInteger(value) && (value as number) > 0;
const allowed = (set: Record<string, true>, value: unknown) => typeof value === "string" && Object.prototype.hasOwnProperty.call(set, value);

/** Values in groups of a hundred: every one rides in the URL of a delete. */
const chunks = <T,>(values: T[]): T[][] =>
  Array.from({ length: Math.ceil(values.length / 100) }, (_, i) => values.slice(i * 100, i * 100 + 100));

/** One step that takes back a write; a failed import runs them newest first. */
type Undo = () => Promise<void>;

/** Run every undo step newest first; true when all of them worked. */
async function rollBack(undo: Undo[]): Promise<boolean> {
  let ok = true;
  for (const step of [...undo].reverse()) {
    try {
      await step();
    } catch {
      ok = false; // keep taking back the rest
    }
  }
  return ok;
}

/**
 * Import a previously exported file, all or nothing. Every write is planned and checked against
 * the database's rules before the first one is made; if a write still fails (the connection, a
 * rule the check missed), the ones already made are taken back in reverse, so the account is left
 * as it was. Release blocker 9 (docs/v2.md).
 */
export async function importData(
  pin: string,
  data: AcadkitExport,
  opts: ImportOptions
): Promise<ImportResult> {
  const result: ImportResult = { subjects: 0, filled: 0, slots: 0, attendance: 0, marks: 0, deadlines: 0, archives: 0, progress: 0, money: 0 };
  const current = await fetchSubjects(pin);
  const codeToId = new Map(current.map((s) => [codeKey(s.code), s.id]));
  const importedIdToCode = new Map((data.subjects ?? []).map((s) => [s.id, codeKey(s.code)]));
  /** This account's id for a subject id from the file. */
  const localId = (importedId: string | null | undefined): string | undefined => {
    const code = importedId ? importedIdToCode.get(importedId) : undefined;
    return code ? codeToId.get(code) : undefined;
  };

  // ---- 1. Plan every write, from the file and what this account already has ----

  // A subject this account already has keeps its name, colour and credits, and takes from the file
  // only what its own copy hasn't set. An account whose subjects came from the portal or the preset
  // would otherwise lose the backup's marks plans and targets.
  const filled = (opts.subjects ? (data.subjects ?? []) : [])
    .map((s) => {
      const had = current.find((c) => codeKey(c.code) === codeKey(s.code));
      if (!had) return null;
      const patch: Partial<Subject> = {
        ...(had.assessment == null && s.assessment ? { assessment: s.assessment } : {}),
        ...(had.target_grade == null && s.target_grade ? { target_grade: s.target_grade } : {}),
        ...(!had.medical_leave && s.medical_leave ? { medical_leave: true } : {}),
        ...(!had.internal_only && s.internal_only ? { internal_only: true } : {}),
        ...(!had.short_name && s.short_name ? { short_name: s.short_name } : {}),
        ...(!had.faculty && s.faculty ? { faculty: s.faculty } : {}),
      };
      const keys = Object.keys(patch) as (keyof Subject)[];
      const was = Object.fromEntries(keys.map((k) => [k, had[k] ?? null])) as Partial<Subject>;
      return keys.length ? { id: had.id, patch, was } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const subjects = (opts.subjects ? (data.subjects ?? []) : [])
    .filter((s) => !codeToId.has(codeKey(s.code)))
    .map((s) => {
      const id = crypto.randomUUID();
      codeToId.set(codeKey(s.code), id);
      return {
        id,
        device_id: pin,
        code: s.code,
        name: s.name,
        credits: s.credits ?? 0,
        type: s.type ?? "theory",
        faculty: s.faculty ?? null,
        color_hex: s.color_hex ?? "#7c6af7",
        short_name: s.short_name ?? null,
        internal_only: s.internal_only ?? false,
        assessment: s.assessment ?? null,
        target_grade: s.target_grade ?? null,
        medical_leave: s.medical_leave ?? null,
      };
    });

  const slots = (opts.subjects ? (data.timetable ?? []) : [])
    .map((sl) => {
      const sid = localId(sl.subject_id);
      if (!sid) return null;
      return {
        id: crypto.randomUUID(),
        device_id: pin,
        subject_id: sid,
        day_order: sl.day_order,
        start_time: sl.start_time,
        end_time: sl.end_time,
        room: sl.room ?? null,
        slot_type: sl.slot_type ?? "theory",
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const attendance = (opts.history ? (data.attendance ?? []) : [])
    .map((r) => {
      const sid = localId(r.subject_id);
      if (!sid) return null;
      return {
        device_id: pin,
        subject_id: sid,
        date: r.date,
        start_time: r.start_time,
        end_time: r.end_time,
        status: r.status,
        auto_marked: r.auto_marked ?? false,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // A component this account already has - same subject, same label by match key, same side of
  // the split - is left alone rather than doubled.
  const marks: (Insert<"marks"> & { id: string })[] = [];
  if (opts.history) {
    const markKey = (subjectId: string, m: Pick<Mark, "label" | "is_external">) =>
      `${subjectId}|${labelMatchKey(m.label)}|${m.is_external ? "x" : "i"}`;
    const have = new Set((await fetchMarks(pin)).map((m) => markKey(m.subject_id, m)));
    for (const m of data.marks ?? []) {
      const sid = localId(m.subject_id);
      if (!sid || have.has(markKey(sid, m))) continue;
      have.add(markKey(sid, m));
      marks.push({
        id: crypto.randomUUID(),
        device_id: pin,
        subject_id: sid,
        component_type: m.component_type,
        label: m.label,
        marks_obtained: m.marks_obtained,
        max_marks: m.max_marks,
        is_external: m.is_external,
        source: m.source ?? "manual",
        // when the mark came in: marks list in that order, and an archived semester records it
        ...(m.added_at ? { added_at: m.added_at } : {}),
      });
    }
  }

  // Portal totals are the attendance baseline; a file's only wins where it is newer than what this
  // account already has.
  const before = opts.history && data.portal_snapshots?.length ? await fetchPortalSnapshots(pin) : [];
  const here = new Map(before.map((s) => [codeKey(s.subject_code), s]));
  const snapshots = (opts.history ? (data.portal_snapshots ?? []) : [])
    .filter((s) => {
      const had = here.get(codeKey(s.subject_code));
      return !had || s.as_of > had.as_of;
    })
    .map((s) => ({
      device_id: pin,
      subject_code: s.subject_code,
      conducted: s.conducted,
      absent: s.absent,
      percentage: s.percentage,
      as_of: s.as_of,
      synced_at: s.synced_at ?? new Date().toISOString(),
    }));

  // The histories are appended: a sync this account already has (same subject, same moment) is not
  // recorded twice. Forecasts name subjects by id; the ones that map here carry over.
  const seen = new Set(
    (opts.history && data.snapshot_history?.length ? await fetchSnapshotHistory(pin) : []).map(
      (h) => `${codeKey(h.subject_code)}|${h.synced_at}`
    )
  );
  const history = (opts.history ? (data.snapshot_history ?? []) : [])
    .filter((h) => !seen.has(`${codeKey(h.subject_code)}|${h.synced_at}`))
    .map((h) => ({
      device_id: pin,
      subject_code: h.subject_code,
      conducted: h.conducted,
      absent: h.absent,
      percentage: h.percentage,
      as_of: h.as_of,
      synced_at: h.synced_at,
    }));
  const forecasts = (opts.history ? (data.forecasts ?? []) : [])
    .map((f) => ({
      device_id: pin,
      week_start: f.week_start,
      scope: f.scope === "sgpa" ? "sgpa" : (localId(f.scope) ?? ""),
      target: f.target,
      p_target: f.p_target,
      p_pass: f.p_pass,
      median: f.median,
      p10: f.p10,
      p90: f.p90,
      distribution: f.distribution,
      evidence: f.evidence,
      model: f.model,
    }))
    .filter((f) => f.scope !== "");

  const deadlines = (opts.deadlines ? (data.deadlines ?? []) : []).map((d) => ({
    id: crypto.randomUUID(),
    device_id: pin,
    subject_id: localId(d.subject_id) ?? null,
    title: d.title,
    type: d.type,
    due_date: d.due_date,
    status: d.status ?? "pending",
    priority: d.priority ?? "medium",
    max_marks: d.max_marks ?? null,
    source: d.source ?? null, // the file it was read from, which its sheet names
  }));

  const labels = new Set(
    (opts.archives && data.archives?.length ? await fetchArchives(pin) : []).map((a) => a.label.trim().toLowerCase())
  );
  const archives = (opts.archives ? (data.archives ?? []) : [])
    .filter((a) => !labels.has(a.label.trim().toLowerCase()))
    .map((a) => ({
      id: crypto.randomUUID(),
      device_id: pin,
      label: a.label,
      sgpa: a.sgpa,
      credits: a.credits,
      summary: a.summary ?? [],
      sem_start: a.sem_start,
      sem_end: a.sem_end,
      ...(a.archived_at ? { archived_at: a.archived_at } : {}),
    }));

  // Progress (export version 2), merged: a tick or Desk answer already here keeps its own.
  const planTicks = (opts.progress ? (data.plan_ticks ?? []) : []).map((t) => ({
    device_id: pin,
    task_id: t.task_id,
    ...(t.done_at ? { done_at: t.done_at } : {}),
  }));
  const desk = (opts.progress ? (data.desk_progress ?? []) : []).map((r) => ({
    device_id: pin,
    item_key: r.item_key,
    status: r.status ?? null,
    flag: r.flag ?? false,
    pick: r.pick ?? null,
    attempted_at: r.attempted_at ?? null,
    result: r.result ?? null,
    note: r.note ?? null,
    ...(r.updated_at ? { updated_at: r.updated_at } : {}),
  }));
  const syllabus = (opts.progress ? (data.syllabus_ticks ?? []) : []).map((t) => ({
    device_id: pin,
    course_code: t.course_code,
    unit: t.unit,
    topic: t.topic,
  }));

  // Money (export version 3), merged: an entry, rule, upcoming payment or subscription already here
  // keeps its own. Entries get ids here, and a credit that settles a payment points at the payment's
  // id here, whether the payment came in with it or was here already.
  const held = new Map<string, string>();
  if (opts.money && data.money_entries?.length) {
    const { data: rows, error } = await supabase.from("money_entries").select("id, key").eq("device_id", pin);
    throwIf(error);
    for (const r of rows ?? []) held.set(r.key, r.id);
  }
  const idHere = new Map<string, string>();
  const newEntries = (opts.money ? (data.money_entries ?? []) : []).filter((e) => {
    const here = held.get(e.key);
    idHere.set(e.id, here ?? crypto.randomUUID());
    return !here;
  });
  const moneyEntries = newEntries.map((e) => ({
    id: idHere.get(e.id)!,
    device_id: pin,
    key: e.key,
    account: e.account,
    direction: e.direction,
    kind: e.kind,
    date: e.date,
    amount_paise: e.amount_paise,
    party: e.party,
    reverses: e.reverses ?? null,
    source: e.source,
    category: e.category ?? null,
    monthly: e.monthly ?? null,
    one_off: e.one_off ?? null,
    settles: e.settles ? (idHere.get(e.settles) ?? null) : null,
    note: e.note ?? null,
    ...(e.logged_at ? { logged_at: e.logged_at } : {}),
  }));
  const moneyRules = (opts.money ? (data.money_rules ?? []) : []).map((r) => ({
    device_id: pin,
    party_key: r.party_key,
    category: r.category ?? null,
    monthly: r.monthly ?? null,
    person: r.person ?? null,
  }));
  const moneyUpcoming = (opts.money ? (data.money_upcoming ?? []) : []).map((u) => ({
    device_id: pin,
    key: u.key,
    due: u.due,
    amount_paise: u.amount_paise,
    party: u.party,
  }));
  const moneySubscriptions = (opts.money ? (data.money_subscriptions ?? []) : []).map((m) => ({
    device_id: pin,
    ref: m.ref,
    party: m.party,
    currency: m.currency,
    max_amount: m.max_amount ?? null,
    frequency: m.frequency,
    starts: m.starts ?? null,
    ends: m.ends ?? null,
    ended_on: m.ended_on ?? null,
  }));
  const moneySettings =
    opts.money && data.money_settings
      ? {
          device_id: pin,
          budget_paise: data.money_settings.budget_paise ?? null,
          categories: data.money_settings.categories,
          card_in_use: data.money_settings.card_in_use ?? false,
          goals: readGoals(data.money_settings.goals),
        }
      : null;

  const holidays: Partial<Settings> | null =
    opts.holidays && data.settings
      ? {
          declared_holidays: data.settings.declared_holidays ?? [],
          ...(data.settings.sem_start ? { sem_start: data.settings.sem_start } : {}),
          ...(data.settings.sem_end ? { sem_end: data.settings.sem_end } : {}),
        }
      : null;

  // ---- 2. Refuse a file the database would reject, before writing anything ----

  const problems = [
    ...subjects.filter((s) => !allowed(SUBJECT_TYPES, s.type)).map((s) => `subject ${s.code} has type "${s.type}"`),
    ...slots
      .filter((sl) => !allowed(SUBJECT_TYPES, sl.slot_type) || !(sl.day_order >= 1 && sl.day_order <= 5))
      .map((sl) => `a class slot on day order ${sl.day_order} (${sl.slot_type})`),
    ...attendance.filter((r) => !allowed(ATTENDANCE, r.status)).map((r) => `attendance on ${r.date} is "${r.status}"`),
    ...marks.filter((m) => !allowed(COMPONENTS, m.component_type)).map((m) => `mark "${m.label}" is a "${m.component_type}"`),
    ...deadlines
      .filter((d) => !allowed(DEADLINE_TYPES, d.type) || !allowed(DEADLINE_STATUSES, d.status) || !allowed(PRIORITIES, d.priority))
      .map((d) => `deadline "${d.title}"`),
    ...desk
      .filter(
        (r) =>
          typeof r.item_key !== "string" ||
          r.item_key.length < 1 ||
          r.item_key.length > 160 ||
          (r.status !== null && !allowed(DESK_STATUSES, r.status)) ||
          (r.result !== null && !allowed(DESK_RESULTS, r.result)) ||
          (r.pick !== null && !/^[A-F]$/.test(r.pick)) ||
          (r.note?.length ?? 0) > 2000
      )
      .map((r) => `Desk progress for "${r.item_key}"`),
    ...moneyEntries
      .filter(
        (e) =>
          !sized(e.key, 200) ||
          !allowed(MONEY_ACCOUNTS, e.account) ||
          !allowed(DIRECTIONS, e.direction) ||
          !allowed(KINDS, e.kind) ||
          !allowed(MONEY_SOURCES, e.source) ||
          !day(e.date) ||
          !paise(e.amount_paise) ||
          !sized(e.party, 120) ||
          !sizedOrNull(e.reverses, 200) ||
          !sizedOrNull(e.category, 40) ||
          (e.note?.length ?? 0) > 280
      )
      .map((e) => `the payment "${e.key}"`),
    ...moneyRules
      .filter((r) => !sized(r.party_key, 120) || !sizedOrNull(r.category, 40) || !sizedOrNull(r.person, 80))
      .map((r) => `the rule for "${r.party_key}"`),
    ...moneyUpcoming
      .filter((u) => !sized(u.key, 200) || !day(u.due) || !paise(u.amount_paise) || !sized(u.party, 120))
      .map((u) => `the upcoming payment "${u.key}"`),
    ...moneySubscriptions
      .filter(
        (m) =>
          !sized(m.ref, 200) ||
          !sized(m.party, 120) ||
          !/^[A-Z]{3}$/.test(m.currency) ||
          !(m.max_amount === null || paise(m.max_amount)) ||
          !allowed(FREQUENCIES, m.frequency)
      )
      .map((m) => `the subscription "${m.ref}"`),
    ...(moneySettings &&
    !(
      Array.isArray(moneySettings.categories) &&
      moneySettings.categories.length >= 1 &&
      moneySettings.categories.length <= 30 &&
      (moneySettings.budget_paise === null || paise(moneySettings.budget_paise))
    )
      ? ["Money's settings"]
      : []),
  ];
  if (problems.length) {
    const more = problems.length > 3 ? `, and ${problems.length - 3} more` : "";
    throw new Error(`Nothing was changed. This backup has rows the app can't store: ${problems.slice(0, 3).join("; ")}${more}.`);
  }

  // ---- 3. Write, keeping how to take each write back ----

  const undo: Undo[] = [];
  try {
    if (subjects.length) {
      const { error } = await supabase.from("subjects").insert(subjects);
      throwIf(error);
      undo.push(() => deleteIds("subjects", subjects.map((s) => s.id)));
    }
    result.subjects = subjects.length;

    for (const f of filled) {
      const { error } = await supabase.from("subjects").update(f.patch).eq("id", f.id);
      throwIf(error);
      undo.push(async () => throwIf((await supabase.from("subjects").update(f.was).eq("id", f.id)).error));
    }
    result.filled = filled.length;

    if (slots.length) {
      undo.push(await replaceRows("timetable_slots", pin, slots.map((sl) => sl.id), () => supabase.from("timetable_slots").insert(slots)));
    }
    result.slots = slots.length;

    if (attendance.length) {
      // ignoreDuplicates: a class already marked here keeps its answer.
      // select() returns only the rows actually written.
      const { data: written, error } = await supabase
        .from("attendance")
        .upsert(attendance, { onConflict: "device_id,subject_id,date,start_time", ignoreDuplicates: true })
        .select("id");
      throwIf(error);
      const ids = (written ?? []).map((r) => r.id as string);
      undo.push(() => deleteIds("attendance", ids));
      result.attendance = ids.length;
    }

    if (marks.length) {
      const { error } = await supabase.from("marks").insert(marks);
      throwIf(error);
      undo.push(() => deleteIds("marks", marks.map((m) => m.id)));
    }
    result.marks = marks.length;

    if (snapshots.length) {
      const { error } = await supabase.from("portal_snapshots").upsert(snapshots, { onConflict: "device_id,subject_code" });
      throwIf(error);
      undo.push(async () => {
        const replaced = before.filter((s) => snapshots.some((n) => codeKey(n.subject_code) === codeKey(s.subject_code)));
        const added = snapshots.filter((n) => !here.has(codeKey(n.subject_code))).map((n) => n.subject_code);
        if (replaced.length) throwIf((await supabase.from("portal_snapshots").upsert(replaced, { onConflict: "device_id,subject_code" })).error);
        if (added.length) throwIf((await supabase.from("portal_snapshots").delete().eq("device_id", pin).in("subject_code", added)).error);
      });
    }

    if (deadlines.length) {
      undo.push(await replaceRows("deadlines", pin, deadlines.map((d) => d.id), () => supabase.from("deadlines").insert(deadlines)));
    }
    result.deadlines = deadlines.length;

    if (archives.length) {
      const { error } = await supabase.from("semester_archives").insert(archives);
      throwIf(error);
      undo.push(() => deleteIds("semester_archives", archives.map((a) => a.id)));
    }
    result.archives = archives.length;

    if (holidays) {
      const was = await fetchSettings(pin);
      await updateSettings(pin, holidays);
      undo.push(() =>
        updateSettings(pin, {
          declared_holidays: was?.declared_holidays ?? [],
          ...("sem_start" in holidays ? { sem_start: was?.sem_start ?? null } : {}),
          ...("sem_end" in holidays ? { sem_end: was?.sem_end ?? null } : {}),
        })
      );
    }

    // ignoreDuplicates and select(), as for attendance: only the rows written are counted and taken back.
    if (planTicks.length) {
      const { data: written, error } = await supabase
        .from("plan_ticks")
        .upsert(planTicks, { onConflict: "device_id,task_id", ignoreDuplicates: true })
        .select("task_id");
      throwIf(error);
      const ids = (written ?? []).map((r) => r.task_id);
      undo.push(async () => {
        for (const part of chunks(ids)) throwIf((await supabase.from("plan_ticks").delete().eq("device_id", pin).in("task_id", part)).error);
      });
      result.progress += ids.length;
    }

    if (desk.length) {
      const { data: written, error } = await supabase
        .from("desk_progress")
        .upsert(desk, { onConflict: "device_id,item_key", ignoreDuplicates: true })
        .select("item_key");
      throwIf(error);
      const keys = (written ?? []).map((r) => r.item_key);
      undo.push(async () => {
        for (const part of chunks(keys)) throwIf((await supabase.from("desk_progress").delete().eq("device_id", pin).in("item_key", part)).error);
      });
      result.progress += keys.length;
    }

    if (syllabus.length) {
      const { data: written, error } = await supabase
        .from("syllabus_progress")
        .upsert(syllabus, { onConflict: "device_id,course_code,unit,topic", ignoreDuplicates: true })
        .select("course_code, unit, topic");
      throwIf(error);
      const rows = written ?? [];
      undo.push(async () => {
        for (const r of rows)
          throwIf(
            (await supabase.from("syllabus_progress").delete().eq("device_id", pin).eq("course_code", r.course_code).eq("unit", r.unit).eq("topic", r.topic))
              .error
          );
      });
      result.progress += rows.length;
    }

    if (moneyEntries.length) {
      const { data: written, error } = await supabase
        .from("money_entries")
        .upsert(moneyEntries, { onConflict: "device_id,key", ignoreDuplicates: true })
        .select("id");
      throwIf(error);
      const ids = (written ?? []).map((r) => r.id);
      undo.push(() => deleteIds("money_entries", ids));
      result.money += ids.length;
    }

    if (moneyRules.length) {
      const { data: written, error } = await supabase
        .from("money_rules")
        .upsert(moneyRules, { onConflict: "device_id,party_key", ignoreDuplicates: true })
        .select("party_key");
      throwIf(error);
      const keys = (written ?? []).map((r) => r.party_key);
      undo.push(async () => {
        for (const part of chunks(keys)) throwIf((await supabase.from("money_rules").delete().eq("device_id", pin).in("party_key", part)).error);
      });
      result.money += keys.length;
    }

    if (moneyUpcoming.length) {
      const { data: written, error } = await supabase
        .from("money_upcoming")
        .upsert(moneyUpcoming, { onConflict: "device_id,key", ignoreDuplicates: true })
        .select("key");
      throwIf(error);
      const keys = (written ?? []).map((r) => r.key);
      undo.push(async () => {
        for (const part of chunks(keys)) throwIf((await supabase.from("money_upcoming").delete().eq("device_id", pin).in("key", part)).error);
      });
      result.money += keys.length;
    }

    if (moneySubscriptions.length) {
      const { data: written, error } = await supabase
        .from("money_subscriptions")
        .upsert(moneySubscriptions, { onConflict: "device_id,ref", ignoreDuplicates: true })
        .select("ref");
      throwIf(error);
      const refs = (written ?? []).map((r) => r.ref);
      undo.push(async () => {
        for (const part of chunks(refs)) throwIf((await supabase.from("money_subscriptions").delete().eq("device_id", pin).in("ref", part)).error);
      });
      result.money += refs.length;
    }

    // Settings already here stay as they are.
    if (moneySettings) {
      const { data: written, error } = await supabase
        .from("money_settings")
        .upsert(moneySettings, { onConflict: "device_id", ignoreDuplicates: true })
        .select("device_id");
      throwIf(error);
      if (written?.length) {
        undo.push(async () => throwIf((await supabase.from("money_settings").delete().eq("device_id", pin)).error));
        result.money += 1;
      }
    }

    // The two histories can't be deleted under row-level security, so they're written last, once
    // everything that can be taken back has succeeded.
    await appendSnapshotHistory(history, "restore");
    await logForecasts(forecasts);
  } catch (err) {
    const undone = await rollBack(undo);
    // the same error, so its code and stack survive, with what happened to the account in front
    if (err instanceof Error)
      err.message = undone ? `Nothing was changed: ${err.message}` : `The import stopped partway and not all of it could be taken back: ${err.message}`;
    throw err;
  }

  return result;
}
