import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AcadkitExport, ImportOptions, ImportResult } from "@/api/account";

/**
 * Backup and restore, rehearsed on a second account (docs/account.md). Account A fills every section
 * the export writes and downloads its backup. Account B signs up, gets its subjects as onboarding
 * gives them, and restores the file with every import option on. The two exports are then compared
 * section by section.
 *
 * It runs against the local Supabase (npm run db:rehearse), so row-level security, the check
 * constraints and the conflict keys all take part. The ordinary test run skips it.
 */

const API = process.env.REHEARSAL_API_URL;
const KEY = process.env.REHEARSAL_ANON_KEY;

vi.mock("@/lib/supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.REHEARSAL_API_URL ?? "http://127.0.0.1:54321";
  return { supabase: createClient(url, process.env.REHEARSAL_ANON_KEY ?? "none", { auth: { persistSession: false, autoRefreshToken: false } }) };
});

const { supabase } = await import("@/lib/supabase");
const { exportAllData, importData } = await import("@/api/account");
const { setupAccount, updateSettings } = await import("@/api/settings");

type Export = Awaited<ReturnType<typeof exportAllData>>;
type Row = Record<string, unknown>;

const run = Date.now().toString(36);
const PIN_A = `rh-${run}-a`;
const PIN_B = `rh-${run}-b`;
const ALL: ImportOptions = { subjects: true, history: true, deadlines: true, holidays: true, archives: true, progress: true, money: true };

const DBMS = crypto.randomUUID();
const DAA = crypto.randomUUID();
const DIP = crypto.randomUUID();
const LENT = crypto.randomUUID();

async function signUp(who: string, pin: string) {
  await supabase.auth.signOut();
  const { data, error } = await supabase.auth.signUp({ email: `${who}-${run}@rehearsal.test`, password: "rehearsal-password" });
  if (error || !data.user) throw error ?? new Error("no user");
  const { error: claim } = await supabase.from("device_owners").insert({ device_id: pin, user_id: data.user.id });
  if (claim) throw claim;
}

async function insert(table: string, rows: Row[]) {
  // A column a row leaves out takes its default, not null.
  const { error } = await supabase.from(table as "subjects").insert(rows as never, { defaultToNull: false });
  if (error) throw new Error(`${table}: ${error.message}`);
}

/** Account A as months of use leave it: one row or more in every section the export writes. */
async function fillAccountA() {
  await signUp("a", PIN_A);
  await setupAccount(PIN_A, { name: "A", semester: 4, min_attendance: 75, target_sgpa: 9.2, subjects: [] });
  await updateSettings(PIN_A, {
    sem_start: "2027-01-07",
    sem_end: "2027-05-08",
    declared_holidays: [{ date: "2027-01-26", name: "Republic Day" }],
    theme: "oled",
  });
  await insert("subjects", [
    {
      id: DBMS,
      device_id: PIN_A,
      code: "21CSC205P",
      name: "Database Management Systems",
      credits: 4,
      type: "theory",
      color_hex: "#7c6af7",
      faculty: "Dr. Rao",
      short_name: "DBMS",
      target_grade: "O",
      assessment: { internal: 60, complete: true, components: [{ key: "ft1", label: "FT-1", type: "CT", max: 15 }] },
    },
    { id: DAA, device_id: PIN_A, code: "21CSC204J", name: "Design and Analysis of Algorithms", credits: 4, type: "theory", color_hex: "#f97316", medical_leave: true, target_grade: "A+" },
    { id: DIP, device_id: PIN_A, code: "21CSE251T", name: "Digital Image Processing", credits: 3, type: "theory", color_hex: "#22d3ee", internal_only: true },
  ]);
  await insert("timetable_slots", [
    { device_id: PIN_A, subject_id: DBMS, day_order: 1, start_time: "08:00:00", end_time: "08:50:00", room: "TP-401", slot_type: "theory" },
    { device_id: PIN_A, subject_id: DAA, day_order: 2, start_time: "09:45:00", end_time: "11:30:00", room: null, slot_type: "lab" },
  ]);
  await insert("attendance", [
    { device_id: PIN_A, subject_id: DBMS, date: "2027-01-11", start_time: "08:00:00", end_time: "08:50:00", status: "present" },
    { device_id: PIN_A, subject_id: DBMS, date: "2027-01-18", start_time: "08:00:00", end_time: "08:50:00", status: "absent" },
    { device_id: PIN_A, subject_id: DAA, date: "2027-01-12", start_time: "09:45:00", end_time: "11:30:00", status: "od", auto_marked: true },
  ]);
  await insert("marks", [
    { device_id: PIN_A, subject_id: DBMS, component_type: "CT", label: "FT-1", marks_obtained: 12, max_marks: 15, is_external: false },
    { device_id: PIN_A, subject_id: DAA, component_type: "Assignment", label: "Assignment 1", marks_obtained: 9, max_marks: 10, is_external: false },
  ]);
  await insert("deadlines", [
    { device_id: PIN_A, subject_id: DBMS, title: "FT-1", type: "exam", due_date: "2027-01-25T03:30:00Z", status: "done", priority: "high", max_marks: 50 },
    { device_id: PIN_A, subject_id: null, title: "Hostel form", type: "other", due_date: "2027-01-15T12:00:00Z", status: "pending", priority: "low", source: "Notices/hostel-form.pdf" },
  ]);
  await insert("semester_archives", [{ device_id: PIN_A, label: "Semester 3", sgpa: 8.1, credits: 23, summary: [], sem_start: "2026-07-15", sem_end: "2026-11-20" }]);
  await insert("portal_snapshots", [
    { device_id: PIN_A, subject_code: "21CSC205P", conducted: 12, absent: 1, percentage: 91.67, as_of: "2027-01-20", synced_at: "2027-01-20T02:00:00Z" },
  ]);
  await insert("portal_snapshot_history", [
    { device_id: PIN_A, subject_code: "21CSC205P", conducted: 10, absent: 1, percentage: 90, as_of: "2027-01-18", synced_at: "2027-01-18T02:00:00Z", source: "mac" },
    { device_id: PIN_A, subject_code: "21CSC205P", conducted: 12, absent: 1, percentage: 91.67, as_of: "2027-01-20", synced_at: "2027-01-20T02:00:00Z", source: "mac" },
  ]);
  await insert("forecast_log", [
    { device_id: PIN_A, week_start: "2027-01-18", scope: DBMS, target: "O", p_target: 0.4, p_pass: 0.99, median: 88, p10: 80, p90: 93, distribution: { O: 0.4 }, evidence: 1, model: "v3" },
    { device_id: PIN_A, week_start: "2027-01-18", scope: "sgpa", target: "9.2", p_target: 0.3, p_pass: null, median: 8.9, p10: 8.4, p90: 9.3, distribution: null, evidence: 2, model: "v3" },
  ]);
  await insert("plan_ticks", [
    { device_id: PIN_A, task_id: "s4:dbms01", done_at: "2026-12-01T14:00:00Z" },
    { device_id: PIN_A, task_id: "m:sql:1", done_at: "2026-12-02T16:30:00Z" },
  ]);
  await insert("desk_progress", [
    { device_id: PIN_A, item_key: "DBMS/es-2024-q3", status: "done", flag: false, pick: "B", attempted_at: "2026-12-02T10:00:00Z", result: "correct", note: null, updated_at: "2026-12-02T10:00:00Z" },
    { device_id: PIN_A, item_key: "topic:DAA:1.2", status: "revise", flag: true, pick: null, attempted_at: null, result: null, note: "redo the recurrence", updated_at: "2026-12-02T11:00:00Z" },
  ]);
  await insert("syllabus_progress", [
    { device_id: PIN_A, course_code: "21CSC205P", unit: 1, topic: "ER model" },
    { device_id: PIN_A, course_code: "21CSC204J", unit: 1, topic: "Asymptotic notation" },
  ]);
  await insert("money_entries", [
    { id: LENT, device_id: PIN_A, key: "rrn:111111111111", account: "savings", direction: "out", kind: "upi", date: "2026-12-01", amount_paise: 50_000, party: "A FRIEND", source: "text", logged_at: "2026-12-01T10:00:00Z" },
    { device_id: PIN_A, key: "rrn:222222222222", account: "savings", direction: "in", kind: "upi", date: "2026-12-03", amount_paise: 50_000, party: "A FRIEND", source: "email", settles: LENT, logged_at: "2026-12-03T09:00:00Z" },
    { device_id: PIN_A, key: "manual:cash-1", account: "cash", direction: "out", kind: "cash", date: "2026-12-02", amount_paise: 4_000, party: "Cash", source: "manual", category: "Food out", note: "chai", logged_at: "2026-12-02T16:00:00Z" },
  ]);
  await insert("money_rules", [
    { device_id: PIN_A, party_key: "A CAFE", category: "Food out" },
    { device_id: PIN_A, party_key: "A FRIEND", category: "People", person: "Friend" },
  ]);
  await insert("money_upcoming", [{ device_id: PIN_A, key: "2026-12-20|19900|AN APP", due: "2026-12-20", amount_paise: 19_900, party: "AN APP" }]);
  await insert("money_subscriptions", [{ device_id: PIN_A, ref: "si:1", party: "AN APP", currency: "INR", max_amount: 19_900, frequency: "monthly" }]);
  await insert("money_settings", [{ device_id: PIN_A, budget_paise: 1_500_000 }]);
  // The app writes active days but can't read them, so they can't be in a backup.
  await insert("active_days", [{ device_id: PIN_A, day: "2026-12-03", installed: true, release: null }]);
}

/**
 * An export with what is meant to differ taken out: row ids, the PIN, when a row was written here,
 * and subject ids, which become subject codes. Rows sort, so order doesn't matter.
 */
function comparable(e: Export) {
  const codes = new Map(e.subjects.map((s) => [s.id, s.code]));
  // a credit names the payment it settles by id, which differs between accounts: compare by key
  const keys = new Map(e.money_entries.map((m) => [m.id, m.key]));
  const plain = (rows: object[], subjectKey?: string, ignore: string[] = []) =>
    rows
      .map((r) => {
        const rest = Object.entries(r as Row).filter(([k]) => !["id", "device_id", "created_at", ...ignore].includes(k));
        const row = Object.fromEntries(rest.sort(([x], [y]) => x.localeCompare(y)));
        if (subjectKey) row[subjectKey] = codes.get(row[subjectKey] as string) ?? row[subjectKey];
        return JSON.stringify(row);
      })
      .sort();
  return {
    timetable: plain(e.timetable, "subject_id"),
    attendance: plain(e.attendance, "subject_id"),
    marks: plain(e.marks, "subject_id"),
    deadlines: plain(e.deadlines, "subject_id"),
    archives: plain(e.archives),
    portal_snapshots: plain(e.portal_snapshots),
    snapshot_history: plain(e.snapshot_history, undefined, ["source"]),
    forecasts: plain(e.forecasts, "scope"),
    plan_ticks: plain(e.plan_ticks),
    desk_progress: plain(e.desk_progress),
    syllabus_ticks: plain(e.syllabus_ticks),
    money_entries: plain(e.money_entries.map((m) => ({ ...m, settles: m.settles ? (keys.get(m.settles) ?? m.settles) : null }))),
    money_rules: plain(e.money_rules),
    money_upcoming: plain(e.money_upcoming),
    money_subscriptions: plain(e.money_subscriptions),
  };
}

const local = Boolean(API && KEY);
let backup: AcadkitExport;
let a: Export;
let b: Export;
let restored: ImportResult;

describe.skipIf(!local)("a backup restored on a second account (npm run db:rehearse)", () => {
  beforeAll(async () => {
    await fillAccountA();
    a = await exportAllData(PIN_A);
    // What Settings → Data downloads, and what the import sheet reads back.
    backup = JSON.parse(JSON.stringify(a)) as AcadkitExport;

    await signUp("b", PIN_B);
    // Onboarding from the portal: the same codes, none of the details A added later.
    await setupAccount(PIN_B, {
      name: "B",
      semester: 4,
      min_attendance: 75,
      target_sgpa: null,
      subjects: [
        { code: "21CSC205P", name: "DATABASE MANAGEMENT SYSTEMS", credits: 4, type: "theory", faculty: null, color_hex: "#38bdf8" },
        { code: "21CSC204J", name: "DESIGN AND ANALYSIS OF ALGORITHMS", credits: 4, type: "theory", faculty: null, color_hex: "#34d399" },
      ],
    });
    restored = await importData(PIN_B, backup, ALL);
    b = await exportAllData(PIN_B);
  }, 60_000);

  it("starts from a backup with rows in every section, so no comparison passes empty", () => {
    const counts = Object.fromEntries(Object.entries(comparable(a)).map(([k, rows]) => [k, rows.length]));
    expect(counts).toEqual({
      timetable: 2,
      attendance: 3,
      marks: 2,
      deadlines: 2,
      archives: 1,
      portal_snapshots: 1,
      snapshot_history: 2,
      forecasts: 2,
      plan_ticks: 2,
      desk_progress: 2,
      syllabus_ticks: 2,
      money_entries: 3,
      money_rules: 2,
      money_upcoming: 1,
      money_subscriptions: 1,
    });
    expect(a.subjects).toHaveLength(3);
    expect(a.settings?.declared_holidays).toHaveLength(1);
  });

  it("brings back every subject: new ones whole, ones B had with A's marks plan, target and leave", () => {
    expect(restored).toMatchObject({ subjects: 1, filled: 2 });
    const byCode = new Map(b.subjects.map((s) => [s.code, s]));
    for (const s of a.subjects) {
      expect(byCode.get(s.code)).toMatchObject({
        assessment: s.assessment ?? null,
        target_grade: s.target_grade ?? null,
        medical_leave: s.medical_leave ?? null,
        internal_only: s.internal_only ?? false,
        short_name: s.short_name ?? null,
        faculty: s.faculty ?? null,
      });
    }
    // B's own copy keeps the name and colour B chose.
    expect(byCode.get("21CSC205P")).toMatchObject({ name: "DATABASE MANAGEMENT SYSTEMS", color_hex: "#38bdf8" });
    expect(byCode.get("21CSE251T")).toMatchObject({ name: "Digital Image Processing", color_hex: "#22d3ee" });
  });

  it("brings back the timetable, attendance, marks and deadlines whole", () => {
    const [was, now] = [comparable(a), comparable(b)];
    expect(now.timetable).toEqual(was.timetable);
    expect(now.attendance).toEqual(was.attendance);
    expect(now.marks).toEqual(was.marks);
    expect(now.deadlines).toEqual(was.deadlines);
  });

  it("brings back past semesters, portal totals and forecasts", () => {
    const [was, now] = [comparable(a), comparable(b)];
    expect(now.archives).toEqual(was.archives);
    expect(now.portal_snapshots).toEqual(was.portal_snapshots);
    expect(now.forecasts).toEqual(was.forecasts);
  });

  it("brings back the portal history, each row marked as restored", () => {
    expect(comparable(b).snapshot_history).toEqual(comparable(a).snapshot_history);
    expect(b.snapshot_history.map((h) => h.source)).toEqual(["restore", "restore"]);
  });

  it("brings back day-plan, Desk and syllabus progress", () => {
    const [was, now] = [comparable(a), comparable(b)];
    expect(now.plan_ticks).toEqual(was.plan_ticks);
    expect(now.desk_progress).toEqual(was.desk_progress);
    expect(now.syllabus_ticks).toEqual(was.syllabus_ticks);
    expect(restored.progress).toBe(6);
  });

  it("brings back Money: payments with what they settle, rules, upcoming payments, subscriptions and settings", () => {
    const [was, now] = [comparable(a), comparable(b)];
    expect(now.money_entries).toEqual(was.money_entries);
    expect(now.money_rules).toEqual(was.money_rules);
    expect(now.money_upcoming).toEqual(was.money_upcoming);
    expect(now.money_subscriptions).toEqual(was.money_subscriptions);
    expect(b.money_settings).toEqual(a.money_settings);
    expect(restored.money).toBe(8);
  });

  it("brings back holidays and semester dates; the rest of settings stays B's", () => {
    expect(b.settings).toMatchObject({
      declared_holidays: a.settings?.declared_holidays,
      sem_start: a.settings?.sem_start,
      sem_end: a.settings?.sem_end,
      name: "B",
      theme: null,
    });
  });

  it("carries no study files: the second account's folder stays empty until the Mac syncs to it", async () => {
    const { data, error } = await supabase.storage.from("study-files").list(PIN_B);
    expect(error).toBeNull();
    expect(data).toEqual([]);
    expect(Object.keys(backup)).not.toContain("files");
  });

  it("changes nothing when the same backup is restored again", async () => {
    const again = await importData(PIN_B, backup, ALL);
    expect(again).toMatchObject({ subjects: 0, filled: 0, attendance: 0, marks: 0, archives: 0, progress: 0, money: 0 });
    expect(comparable(await exportAllData(PIN_B))).toEqual(comparable(b));
  });
});
