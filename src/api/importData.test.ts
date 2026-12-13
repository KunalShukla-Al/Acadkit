import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Assessment, Subject } from "@acadkit/core/types";
import type { AcadkitExport } from "@/api/account";
import { IMPORT_PARTIAL_FAILURE } from "./fixtures/import-partial-failure";

/** The account's whole-data calls (src/api/account.ts): import, where a backup either restores you or costs you data, plus export and reset. They run here against an in-memory stand-in for the Supabase client that understands just the calls they make. */

type Row = Record<string, unknown>;
let db: Record<string, Row[]> = {};
let log: string[] = [];
let seq = 0;
/** One call ("op:table") the database rejects, as a constraint would. */
let failAt: string | null = null;
let failError: { code?: string; message: string } | null = null;
/** What the reset function answers ("rpc:reset_account" in the log); null = it ran. */
let rpcError: { code?: string; message: string } | null = null;
let rpcArgs: unknown = null;

function query(table: string) {
  let op: "select" | "insert" | "upsert" | "delete" | "update" = "select";
  let payload: Row[] = [];
  let upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  let returnRows = false;
  let single = false;
  const filters: Array<(r: Row) => boolean> = [];

  function run() {
    const rows = (db[table] ??= []);
    log.push(`${op}:${table}`);
    if (failAt === `${op}:${table}`) return { data: null, error: failError };
    const match = (r: Row) => filters.every((f) => f(r));
    if (op === "select") {
      const data = rows.filter(match);
      return { data: single ? (data[0] ?? null) : data, error: null, count: data.length };
    }
    if (op === "insert") {
      const added = payload.map((r) => ({ id: r.id ?? `gen-${++seq}`, ...r }));
      rows.push(...added);
      return { data: returnRows ? added : null, error: null };
    }
    if (op === "upsert") {
      const cols = (upsertOpts.onConflict ?? "id").split(",");
      const written: Row[] = [];
      for (const r of payload) {
        const hit = rows.find((x) => cols.every((c) => x[c] === r[c]));
        if (hit && upsertOpts.ignoreDuplicates) continue;
        if (hit) Object.assign(hit, r);
        else rows.push({ id: r.id ?? `gen-${++seq}`, ...r });
        written.push(hit ?? rows[rows.length - 1]);
      }
      return { data: returnRows ? written : null, error: null };
    }
    if (op === "delete") {
      db[table] = rows.filter((r) => !match(r));
      return { data: null, error: null };
    }
    rows.filter(match).forEach((r) => Object.assign(r, payload[0]));
    return { data: null, error: null };
  }

  const builder = {
    select() {
      if (op !== "select") returnRows = true;
      return builder;
    },
    eq(col: string, val: unknown) {
      filters.push((r) => r[col] === val);
      return builder;
    },
    in(col: string, vals: unknown[]) {
      filters.push((r) => vals.includes(r[col]));
      return builder;
    },
    order() {
      return builder;
    },
    maybeSingle() {
      single = true;
      return builder;
    },
    insert(rows: Row | Row[]) {
      op = "insert";
      payload = ([] as Row[]).concat(rows);
      return builder;
    },
    upsert(rows: Row | Row[], opts?: typeof upsertOpts) {
      op = "upsert";
      payload = ([] as Row[]).concat(rows);
      upsertOpts = opts ?? {};
      return builder;
    },
    delete() {
      op = "delete";
      return builder;
    },
    update(patch: Row) {
      op = "update";
      payload = [patch];
      return builder;
    },
    then(resolve: (v: unknown) => void, reject: (e: unknown) => void) {
      try {
        resolve(run());
      } catch (err) {
        reject(err);
      }
    },
  };
  return builder;
}

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (t: string) => query(t),
    rpc: (name: string, args: unknown) => {
      log.push(`rpc:${name}`);
      rpcArgs = args;
      return Promise.resolve({ data: null, error: rpcError });
    },
  },
}));

const { deleteAllData, exportAllData, importData } = await import("@/api/account");

const PIN = "0404";
const NONE = { subjects: false, history: false, deadlines: false, holidays: false, archives: false, progress: false, money: false };

const subject = (id: string, code: string, extra: Partial<Subject> = {}): Subject => ({
  id,
  device_id: PIN,
  code,
  name: code,
  credits: 4,
  type: "theory",
  faculty: null,
  color_hex: "#000",
  ...extra,
});

beforeEach(() => {
  seq = 0;
  log = [];
  failAt = null;
  failError = null;
  rpcError = null;
  rpcArgs = null;
  db = {
    subjects: [{ ...subject("here-dsa", "21CSC201J") }],
    timetable_slots: [
      { id: "slot-a", device_id: PIN, subject_id: "here-dsa", day_order: 1, start_time: "08:00:00", end_time: "08:50:00" },
      { id: "slot-b", device_id: PIN, subject_id: "here-dsa", day_order: 2, start_time: "08:00:00", end_time: "08:50:00" },
    ],
    deadlines: [{ id: "dl-1", device_id: PIN, subject_id: "here-dsa", title: "FT-2", type: "exam", due_date: "2026-10-10T09:00:00Z" }],
    attendance: [
      { id: "att-1", device_id: PIN, subject_id: "here-dsa", date: "2026-09-01", start_time: "08:00:00", end_time: "08:50:00", status: "absent" },
    ],
    marks: [
      { id: "m-1", device_id: PIN, subject_id: "here-dsa", component_type: "CT", label: "FT-1", marks_obtained: 4, max_marks: 5, is_external: false },
    ],
    portal_snapshots: [],
    semester_archives: [{ id: "ar-1", device_id: PIN, label: "Semester 2", sgpa: 8.4, credits: 22, summary: [] }],
    settings: [],
  };
});

describe("importData never loses what the file doesn't have", () => {
  it("leaves the timetable alone when the file has none", async () => {
    await importData(PIN, { subjects: [subject("file-dsa", "21CSC201J")], timetable: [] }, { ...NONE, subjects: true });
    expect(db.timetable_slots.map((s) => s.id)).toEqual(["slot-a", "slot-b"]);
  });

  it("replaces the timetable when the file has one, inserting before deleting", async () => {
    await importData(
      PIN,
      {
        subjects: [subject("file-dsa", "21CSC201J")],
        timetable: [{ id: "x", device_id: "9999", subject_id: "file-dsa", day_order: 3, start_time: "10:00:00", end_time: "10:50:00", room: null }],
      },
      { ...NONE, subjects: true }
    );
    expect(db.timetable_slots).toHaveLength(1);
    expect(db.timetable_slots[0]).toMatchObject({ subject_id: "here-dsa", day_order: 3, device_id: PIN });
    expect(log.indexOf("insert:timetable_slots")).toBeLessThan(log.indexOf("delete:timetable_slots"));
  });

  it("leaves deadlines alone when the file has none", async () => {
    await importData(PIN, { deadlines: [] }, { ...NONE, deadlines: true });
    expect(db.deadlines.map((d) => d.id)).toEqual(["dl-1"]);
  });

  it("creates missing subjects with their marks plan, target and medical leave", async () => {
    const assessment: Assessment = {
      internal: 60,
      complete: true,
      components: [{ key: "k", label: "FT-1", type: "CT", max: 15 }],
    };
    await importData(
      PIN,
      { subjects: [subject("file-ds", "21CSS202T", { assessment, target_grade: "A", medical_leave: true })] },
      { ...NONE, subjects: true }
    );
    const created = db.subjects.find((s) => s.code === "21CSS202T");
    expect(created).toMatchObject({ assessment, target_grade: "A", medical_leave: true, device_id: PIN });
  });
});

describe("importData restores attendance, marks and archives by merging", () => {
  const file = {
    subjects: [subject("file-dsa", "21CSC201J")],
    attendance: [
      // Same class as the absent row already here - must not overwrite it.
      { id: "f1", device_id: "9999", subject_id: "file-dsa", date: "2026-09-01", start_time: "08:00:00", end_time: "08:50:00", status: "present" as const },
      { id: "f2", device_id: "9999", subject_id: "file-dsa", date: "2026-09-02", start_time: "08:00:00", end_time: "08:50:00", status: "present" as const },
    ],
    marks: [
      // "FT-I" is the FT-1 already here, by match key - must not double it.
      { id: "fm1", device_id: "9999", subject_id: "file-dsa", component_type: "CT" as const, label: "FT-I", marks_obtained: 5, max_marks: 5, is_external: false },
      { id: "fm2", device_id: "9999", subject_id: "file-dsa", component_type: "CT" as const, label: "FT-2", marks_obtained: 12, max_marks: 15, is_external: false },
    ],
    portal_snapshots: [
      { id: "ps", device_id: "9999", subject_code: "21CSC201J", conducted: 40, absent: 6, percentage: 85, as_of: "2026-09-20" },
    ],
  };

  it("keeps classes already marked here and adds the rest", async () => {
    const res = await importData(PIN, file, { ...NONE, history: true });
    const byDate = Object.fromEntries(db.attendance.map((r) => [r.date, r.status]));
    expect(byDate).toEqual({ "2026-09-01": "absent", "2026-09-02": "present" });
    expect(res.attendance).toBe(1);
  });

  it("adds components this account doesn't have, and only those", async () => {
    const res = await importData(PIN, file, { ...NONE, history: true });
    expect(db.marks.map((m) => m.label).sort()).toEqual(["FT-1", "FT-2"]);
    expect(res.marks).toBe(1);
  });

  it("restores portal totals only where the file's are newer", async () => {
    db.portal_snapshots = [
      { id: "old", device_id: PIN, subject_code: "21CSC201J", conducted: 30, absent: 5, percentage: 83, as_of: "2026-09-10" },
    ];
    await importData(PIN, file, { ...NONE, history: true });
    expect(db.portal_snapshots).toHaveLength(1);
    expect(db.portal_snapshots[0]).toMatchObject({ conducted: 40, as_of: "2026-09-20" });

    db.portal_snapshots[0].as_of = "2026-09-25"; // this account is ahead now
    db.portal_snapshots[0].conducted = 45;
    await importData(PIN, file, { ...NONE, history: true });
    expect(db.portal_snapshots[0]).toMatchObject({ conducted: 45 });
  });

  it("skips archives with a name this account already has", async () => {
    const res = await importData(
      PIN,
      {
        archives: [
          { id: "a", device_id: "9999", label: "semester 2", sgpa: 9, credits: 22, summary: [], sem_start: null, sem_end: null },
          { id: "b", device_id: "9999", label: "Semester 1", sgpa: 8.1, credits: 21, summary: [], sem_start: null, sem_end: null },
        ],
      },
      { ...NONE, archives: true }
    );
    expect(res.archives).toBe(1);
    expect(db.semester_archives.map((a) => a.label).sort()).toEqual(["Semester 1", "Semester 2"]);
  });
});

describe("importData fills in subjects and merges progress", () => {
  const assessment: Assessment = { internal: 60, complete: true, components: [{ key: "k", label: "FT-1", type: "CT", max: 15 }] };
  /** The backup's copy of the subject this account already has, with what it was given later. */
  const theirs = subject("file-dsa", "21CSC201J", { name: "Other name", color_hex: "#222", assessment, target_grade: "O", medical_leave: true, short_name: "DSA" });
  const progress = {
    plan_ticks: [{ task_id: "t1", done_at: "2026-12-01T10:00:00Z" }],
    desk_progress: [
      { item_key: "OS/q1", status: "done" as const, flag: false, pick: "B", attempted_at: null, result: "correct" as const, note: null, updated_at: "2026-12-01T10:00:00Z" },
      { item_key: "OS/q2", status: "revise" as const, flag: true, pick: null, attempted_at: null, result: null, note: "again", updated_at: "2026-12-01T11:00:00Z" },
    ],
    syllabus_ticks: [{ course_code: "21CSC201J", unit: 1, topic: "Arrays" }],
  };

  beforeEach(() => {
    db.subjects = [{ ...subject("here-dsa", "21CSC201J", { target_grade: "A", assessment: null, medical_leave: null, short_name: null }) }];
    db.plan_ticks = [];
    db.desk_progress = [{ device_id: PIN, item_key: "OS/q1", status: "learning", flag: false, pick: null, attempted_at: null, result: null, note: null }];
    db.syllabus_progress = [];
  });

  it("gives a subject this account has what only the file's copy set, and keeps the rest its own", async () => {
    const res = await importData(PIN, { subjects: [theirs] }, { ...NONE, subjects: true });
    expect(res).toMatchObject({ subjects: 0, filled: 1 });
    expect(db.subjects).toHaveLength(1);
    expect(db.subjects[0]).toMatchObject({ assessment, medical_leave: true, short_name: "DSA", target_grade: "A", name: "21CSC201J", color_hex: "#000" });
  });

  it("adds progress this account doesn't have and keeps what it has", async () => {
    const res = await importData(PIN, progress, { ...NONE, progress: true });
    expect(res.progress).toBe(3);
    expect(db.plan_ticks).toEqual([expect.objectContaining({ device_id: PIN, task_id: "t1", done_at: "2026-12-01T10:00:00Z" })]);
    expect(db.desk_progress.map((r) => [r.item_key, r.status])).toEqual([
      ["OS/q1", "learning"],
      ["OS/q2", "revise"],
    ]);
    expect(db.syllabus_progress).toEqual([expect.objectContaining({ device_id: PIN, course_code: "21CSC201J", unit: 1, topic: "Arrays" })]);
  });

  it("leaves progress alone unless it is chosen", async () => {
    await importData(PIN, progress, { ...NONE, subjects: true });
    expect(db.plan_ticks).toEqual([]);
    expect(db.desk_progress).toHaveLength(1);
  });

  it("refuses Desk progress the database would reject, before writing anything", async () => {
    const bad = { desk_progress: [{ ...progress.desk_progress[1], pick: "Z" }] };
    await expect(importData(PIN, bad, { ...NONE, progress: true })).rejects.toThrow('Desk progress for "OS/q2"');
    expect(log.filter((l) => !l.startsWith("select:"))).toEqual([]);
  });

  it("takes back the filled-in subject and the progress when a later write fails", async () => {
    failAt = "upsert:syllabus_progress";
    failError = { message: "connection reset" };
    const before = structuredClone(db);
    await expect(importData(PIN, { subjects: [theirs], ...progress }, { ...NONE, subjects: true, progress: true })).rejects.toThrow(/Nothing was changed/);
    expect(db).toEqual(before);
  });
});

describe("importData merges Money (export version 3)", () => {
  const entry = (id: string, key: string, extra: Row = {}) => ({
    id,
    key,
    account: "savings",
    direction: "out",
    kind: "upi",
    date: "2026-10-01",
    amount_paise: 50_000,
    party: "A FRIEND",
    reverses: null,
    source: "text",
    category: null,
    monthly: null,
    one_off: null,
    settles: null,
    note: null,
    logged_at: "2026-10-01T10:00:00Z",
    ...extra,
  });
  const backup = {
    money_entries: [
      entry("file-pay", "rrn:111111111111"),
      entry("file-back", "rrn:222222222222", { direction: "in", settles: "file-pay" }),
      entry("file-cafe", "rrn:333333333333", { party: "A CAFE" }),
      entry("file-tea", "rrn:444444444444", { party: "A CAFE", settles: "file-cafe" }),
    ],
    money_rules: [
      { party_key: "A CAFE", category: "Food out", monthly: null, person: null },
      { party_key: "A FRIEND", category: "People", monthly: null, person: "Friend" },
    ],
    money_upcoming: [{ key: "2026-10-20|19900|AN APP", due: "2026-10-20", amount_paise: 19_900, party: "AN APP" }],
    money_subscriptions: [
      { ref: "si:1", party: "AN APP", currency: "INR", max_amount: 19_900, frequency: "monthly", starts: null, ends: null, ended_on: null },
    ],
    money_settings: { budget_paise: 1_500_000, categories: ["Food out", "Other"], card_in_use: false },
  } as unknown as AcadkitExport;
  const MONEY = { ...NONE, money: true };

  beforeEach(() => {
    db.money_entries = [{ ...entry("here-cafe", "rrn:333333333333", { party: "A CAFE", category: "Study" }), device_id: PIN }];
    db.money_rules = [{ device_id: PIN, party_key: "A CAFE", category: "Groceries", monthly: null, person: null }];
    db.money_upcoming = [];
    db.money_subscriptions = [];
    db.money_settings = [];
  });

  it("adds the payments this account doesn't have, under ids of its own, and keeps the ones it has", async () => {
    const res = await importData(PIN, backup, MONEY);
    const keys = db.money_entries.map((e) => e.key).sort();
    expect(keys).toEqual(["rrn:111111111111", "rrn:222222222222", "rrn:333333333333", "rrn:444444444444"]);
    expect(db.money_entries.find((e) => e.key === "rrn:333333333333")).toMatchObject({ id: "here-cafe", category: "Study" });
    expect(db.money_entries.every((e) => e.device_id === PIN && !String(e.id).startsWith("file-"))).toBe(true);
    // 3 entries, 1 rule, 1 upcoming payment, 1 subscription and the settings
    expect(res.money).toBe(7);
  });

  it("points a credit at the payment it settles, whether that came in with it or was here", async () => {
    await importData(PIN, backup, MONEY);
    const byKey = (key: string) => db.money_entries.find((e) => e.key === key)!;
    expect(byKey("rrn:222222222222").settles).toBe(byKey("rrn:111111111111").id);
    expect(byKey("rrn:444444444444").settles).toBe("here-cafe");
  });

  it("keeps a rule already here and adds the rest, with the person", async () => {
    await importData(PIN, backup, MONEY);
    expect(db.money_rules).toEqual([
      expect.objectContaining({ party_key: "A CAFE", category: "Groceries" }),
      expect.objectContaining({ party_key: "A FRIEND", category: "People", person: "Friend" }),
    ]);
  });

  it("leaves Money alone unless it is chosen", async () => {
    await importData(PIN, backup, { ...NONE, subjects: true });
    expect(log.filter((l) => l.includes("money"))).toEqual([]);
  });

  it("refuses a payment the database would reject, before writing anything", async () => {
    const bad = { ...backup, money_entries: [entry("file-x", "rrn:555555555555", { kind: "crypto" })] } as unknown as AcadkitExport;
    await expect(importData(PIN, bad, MONEY)).rejects.toThrow(/Nothing was changed.*the payment "rrn:555555555555"/);
    expect(log.filter((l) => !l.startsWith("select:"))).toEqual([]);
  });

  it("takes back every Money row when the last write fails", async () => {
    const before = structuredClone(db);
    failAt = "upsert:money_settings";
    failError = { message: "connection lost" };
    await expect(importData(PIN, backup, MONEY)).rejects.toThrow(/Nothing was changed/);
    expect(db).toEqual(before);
  });
});

describe("an import that fails partway (release blocker 9)", () => {
  const c = IMPORT_PARTIAL_FAILURE;
  /** The same backup without the hand-edited "Quiz" mark, so only the database can fail it. */
  const valid = { ...c.backup, marks: c.backup.marks?.map((m) => ({ ...m, component_type: m.component_type === ("Quiz" as never) ? "Assignment" : m.component_type })) };

  beforeEach(() => {
    db = structuredClone(c.account);
    failAt = c.failsAt;
    failError = c.error;
  });

  it("tells you the import failed and that nothing changed", async () => {
    await expect(importData(c.pin, c.backup, c.options)).rejects.toThrow(/Nothing was changed/);
  });

  it("refuses a row the database would reject before writing anything", async () => {
    await importData(c.pin, c.backup, c.options).catch(() => undefined);
    expect(log.filter((l) => !l.startsWith("select:"))).toEqual([]);
  });

  it("leaves the account as it was", async () => {
    const before = structuredClone(db);
    await importData(c.pin, c.backup, c.options).catch(() => undefined);
    expect(db).toEqual(before);
  });

  it.each(["insert:marks", "insert:deadlines"])("takes back what it wrote when %s fails", async (step) => {
    failAt = step;
    const before = structuredClone(db);
    await expect(importData(c.pin, valid, c.options)).rejects.toThrow(/Nothing was changed/);
    expect(db).toEqual(before);
  });

  it("imports the valid backup when nothing fails", async () => {
    failAt = null;
    const res = await importData(c.pin, valid, c.options);
    expect(res.subjects).toBe(1);
    expect(res.marks).toBeGreaterThan(0);
  });
});

describe("exportAllData", () => {
  it("includes past semesters and portal totals", async () => {
    db.portal_snapshots = [{ id: "p", device_id: PIN, subject_code: "21CSC201J", conducted: 40, absent: 6, percentage: 85, as_of: "2026-09-20" }];
    const out = await exportAllData(PIN);
    expect(out.archives).toHaveLength(1);
    expect(out.portal_snapshots).toHaveLength(1);
    expect(out.attendance).toHaveLength(1);
  });

  it("includes the day plan's, the Desk's and the syllabus progress (version 2)", async () => {
    db.plan_ticks = [{ device_id: PIN, task_id: "t1", done_at: "2026-11-30T10:00:00Z" }];
    db.desk_progress = [{ device_id: PIN, item_key: "OS/q1", status: "done" }];
    db.syllabus_progress = [{ device_id: PIN, course_code: "21CSC201J", unit: 1, topic: 2 }];
    const out = await exportAllData(PIN);
    expect(out.plan_ticks).toHaveLength(1);
    expect(out.desk_progress).toHaveLength(1);
    expect(out.syllabus_ticks).toHaveLength(1);
  });

  it("includes Money's entries, rules, upcoming payments, subscriptions and settings (version 3)", async () => {
    db.money_entries = [{ id: "e1", device_id: PIN, key: "rrn:111111111111", party: "A CAFE" }];
    db.money_rules = [{ device_id: PIN, party_key: "A CAFE", category: "Food out" }];
    db.money_upcoming = [{ device_id: PIN, key: "2026-10-20|19900|AN APP", due: "2026-10-20" }];
    db.money_subscriptions = [{ device_id: PIN, ref: "si:1", party: "AN APP" }];
    db.money_settings = [];
    const out = await exportAllData(PIN);
    expect(out.acadkit_export).toBe(3);
    expect([out.money_entries, out.money_rules, out.money_upcoming, out.money_subscriptions].map((rows) => rows.length)).toEqual([1, 1, 1, 1]);
    // no settings row yet: the export says so, rather than inventing the defaults
    expect(out.money_settings).toBeNull();
  });
});

describe("deleteAllData (Reset this account)", () => {
  it("resets through the database's one transaction, for this PIN only", async () => {
    await deleteAllData(PIN);
    expect(log).toEqual(["rpc:reset_account"]);
    expect(rpcArgs).toEqual({ pin: PIN });
  });

  it("says so when the database refuses", async () => {
    rpcError = { code: "42501", message: "not your account" };
    await expect(deleteAllData(PIN)).rejects.toThrow("not your account");
    expect(log).toEqual(["rpc:reset_account"]);
  });

  it("deletes table by table on a database without the reset function yet", async () => {
    rpcError = { code: "PGRST202", message: "Could not find the function public.reset_account(pin)" };
    await deleteAllData(PIN);
    expect(log).toContain("delete:subjects");
    expect(db.subjects).toEqual([]);
    expect(db.deadlines).toEqual([]);
  });
});
