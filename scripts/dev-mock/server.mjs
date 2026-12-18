/** Offline preview backend. */
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { subjectIndex, tagFile } from "../lib/tags.mjs";
import { RENDITION } from "../lib/renditions.mjs";
import { checkProjects } from "../lib/weekly.mjs";
import { checkRunup, splitRunup } from "../lib/runup.mjs";
import { checkDesk, splitDesk } from "../lib/desk.mjs";
import { STORAGE_LIMIT, UPLOAD_CAP } from "../lib/storage.mjs";
import { extractable } from "../study-index/text.mjs";

const PORT = 54321;
const PIN = "1234";
const SEM_START = "2026-07-21";
const SEM_END = "2026-11-18";

const uid = (p, n) => `${p}-${String(n).padStart(4, "0")}`;

// The day the seeded history counts back from: today, or MOCK_TODAY if set. The e2e specs
// freeze the browser's clock on one day (TODAY in e2e/fixtures.ts) and set MOCK_TODAY to the
// same day; counted back from the real date, hand-marked history could land on that frozen day
// and show up in its sheet as extra classes.
const SEED_DAY = process.env.MOCK_TODAY ?? new Date().toLocaleDateString("en-CA");
const daysBack = (n) => {
  const d = new Date(`${SEED_DAY}T12:00:00`);
  d.setDate(d.getDate() - n);
  return d;
};

const SUBJECTS = [
  ["21CSC201J", "Data Structures & Algorithms", 4, "theory", "#7c6af7"],
  ["21CSC202J", "Operating Systems", 4, "theory", "#f97316"],
  ["21DCS201P", "Design Thinking & Methodology", 3, "theory", "#22d3ee"],
  ["21MAB201T", "Transforms & Boundary Value Problems", 4, "theory", "#4ade80"],
  ["21CSS202T", "Fundamentals of Data Science", 5, "theory", "#f472b6"],
  ["21LEM201T", "Professional Ethics", 0, "theory", "#fb7185"],
].map(([code, name, credits, type, color_hex], i) => ({
  id: uid("sub", i),
  device_id: PIN,
  code,
  name,
  credits,
  type,
  faculty: "Dr. Placeholder",
  color_hex,
  internal_only: false,
  created_at: new Date().toISOString(),
}));

const TIMES = [
  ["08:00:00", "08:50:00"],
  ["08:50:00", "09:40:00"],
  ["10:00:00", "10:50:00"],
  ["11:00:00", "11:50:00"],
  ["12:00:00", "12:50:00"],
];

const TIMETABLE = [];
let slotN = 0;
for (let day = 1; day <= 5; day++) {
  for (let p = 0; p < TIMES.length; p++) {
    const s = SUBJECTS[(day + p) % SUBJECTS.length];
    TIMETABLE.push({
      id: uid("slot", slotN++),
      device_id: PIN,
      subject_id: s.id,
      day_order: day,
      start_time: TIMES[p][0],
      end_time: TIMES[p][1],
      room: `TP${300 + p}`,
      slot_type: "theory",
    });
  }
}

// Portal snapshot dated a week back, so the Attendance page shows the
// "portal totals as of …" badge and the layering path is exercised.
const AS_OF = (() => {
  const d = daysBack(7);
  return d.toLocaleDateString("en-CA");
})();

const SNAPSHOTS = [
  ["21CSC201J", 45, 5],
  ["21CSC202J", 42, 11],
  ["21DCS201P", 30, 2],
  ["21MAB201T", 40, 12],
].map(([subject_code, conducted, absent], i) => ({
  id: uid("snap", i),
  device_id: PIN,
  subject_code,
  conducted,
  absent,
  percentage: Number((((conducted - absent) / conducted) * 100).toFixed(2)),
  as_of: AS_OF,
  synced_at: new Date().toISOString(),
}));

// Sync history (migration 029): three earlier syncs a week apart, then the current snapshot. 21MAB201T's latest sync reports fewer classes held than the one before - deliberately, so the Attendance page's portal check has something to show in the preview.
const SNAPSHOT_HISTORY = SNAPSHOTS.flatMap((snap, i) => {
  const rows = [3, 2, 1].map((weeksBack) => {
    const d = daysBack(7 + weeksBack * 7);
    const day = d.toLocaleDateString("en-CA");
    const conducted = snap.conducted - weeksBack * 5 + (snap.subject_code === "21MAB201T" && weeksBack === 1 ? 7 : 0);
    const absent = Math.max(0, snap.absent - weeksBack);
    return {
      id: uid("hist", i * 10 + weeksBack),
      device_id: PIN,
      subject_code: snap.subject_code,
      conducted,
      absent,
      percentage: Number((((conducted - absent) / conducted) * 100).toFixed(2)),
      as_of: day,
      synced_at: `${day}T12:00:00.000Z`,
      source: "bookmarklet",
    };
  });
  return [...rows, { ...snap, id: uid("hist", i * 10), source: "bookmarklet" }];
});

// A few classes marked by hand since the snapshot, plus history for the
// two subjects the portal doesn't cover.
const ATTENDANCE = [];
let attN = 0;
for (let back = 6; back >= 1; back--) {
  const d = daysBack(back);
  const date = d.toLocaleDateString("en-CA");
  if ([0, 6].includes(d.getDay())) continue;
  SUBJECTS.slice(0, 4).forEach((s, i) => {
    ATTENDANCE.push({
      id: uid("att", attN++),
      device_id: PIN,
      subject_id: s.id,
      date,
      start_time: TIMES[i][0],
      end_time: TIMES[i][1],
      status: (back + i) % 5 === 0 ? "absent" : "present",
    });
  });
}
for (let back = 40; back >= 1; back--) {
  const d = daysBack(back);
  if ([0, 6].includes(d.getDay())) continue;
  const date = d.toLocaleDateString("en-CA");
  SUBJECTS.slice(4).forEach((s, i) => {
    ATTENDANCE.push({
      id: uid("att", attN++),
      device_id: PIN,
      subject_id: s.id,
      date,
      start_time: TIMES[i][0],
      end_time: TIMES[i][1],
      status: back % 7 === 0 ? "absent" : "present",
    });
  });
}

const MARKS = [];
let markN = 0;
SUBJECTS.forEach((s, i) => {
  if (s.credits === 0) return;
  MARKS.push({
    id: uid("mark", markN++),
    device_id: PIN,
    subject_id: s.id,
    component_type: "CT",
    label: "CT1",
    marks_obtained: 34 + ((i * 3) % 14),
    max_marks: 50,
    is_external: false,
    source: i % 2 === 0 ? "portal" : "manual",
    added_at: new Date().toISOString(),
  });
  MARKS.push({
    id: uid("mark", markN++),
    device_id: PIN,
    subject_id: s.id,
    component_type: "Assignment",
    label: "Assignment 1",
    marks_obtained: 8 + (i % 3),
    max_marks: 10,
    is_external: false,
    source: "manual",
    added_at: new Date().toISOString(),
  });
});

const DEVICE_OWNERS = [
  {
    device_id: PIN,
    user_id: "00000000-0000-4000-8000-000000000000",
    claimed_at: new Date().toISOString(),
  },
];

const STUDY_DIR = (process.env.STUDY_DIR || "~/Documents/SRM_Sem3").replace(/^~(?=$|\/)/, homedir());

/** The seeded semester. Each caller works on its own copy (stateOf). */
const SEED = {
  device_owners: DEVICE_OWNERS,
  settings: [
    {
      id: uid("set", 0),
      device_id: PIN,
      name: "Kunal",
      semester: 3,
      target_sgpa: 8.5,
      min_attendance: 75,
      sem_start: SEM_START,
      sem_end: SEM_END,
      declared_holidays: [],
      current_day_order: 1,
      // Migration 018. Null is the interesting case: it means this
      // account has never picked a theme, so the app publishes whatever
      // the device is already using rather than being reset by a default.
      theme: null,
      theme_mode: null,
      // Migration 075: the Mac's portal check, off until Settings turns it on.
      portal_check: "off",
      // Migration 076: the college's calendar, once the Mac reads it.
      calendar: null,
    },
  ],
  subjects: SUBJECTS,
  timetable_slots: TIMETABLE,
  attendance: ATTENDANCE,
  marks: MARKS,
  deadlines: [
    {
      id: uid("dl", 0),
      device_id: PIN,
      subject_id: SUBJECTS[0].id,
      title: "DSA Lab Record",
      type: "lab",
      due_date: new Date(Date.now() + 3 * 864e5).toISOString(),
      status: "pending",
      priority: "high",
    },
    {
      id: uid("dl", 1),
      device_id: PIN,
      subject_id: SUBJECTS[3].id,
      title: "Unit Test 2",
      type: "exam",
      due_date: new Date(Date.now() + 9 * 864e5).toISOString(),
      status: "pending",
      priority: "medium",
    },
  ],
  portal_snapshots: SNAPSHOTS,
  // Migration 026, seeded from the scan's real findings when they exist,
  // so Today's "Found in your files" card previews with real rows.
  suggestions: (() => {
    const file = path.join(STUDY_DIR, "_src", "acadkit_suggestions.json");
    if (!existsSync(file)) return [];
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const plans = (raw.plans ?? []).map((p, i) => ({
      id: uid("plan", i),
      device_id: PIN,
      key: `mock-plan-${i}`,
      kind: "plan",
      payload: { subject_code: p.subject_code, internal: p.internal, components: p.components },
      source: p.source ?? null,
      evidence: p.evidence ?? null,
      status: "pending",
      created_at: new Date().toISOString(),
    }));
    return plans.concat((raw.deadlines ?? []).map((d, i) => ({
      id: uid("sug", i),
      device_id: PIN,
      key: `mock-${i}`,
      kind: "deadline",
      payload: d,
      source: d.source ?? null,
      evidence: d.evidence ?? null,
      status: "pending",
      created_at: new Date().toISOString(),
    })));
  })(),
  semester_archives: [],
  // Rows keep whatever the app sends, vapid_public (migration 041) included.
  push_subscriptions: [],
  // Migrations 029 and 030. study_chunks stays empty: the preview has no
  // embedder, so search inside files finds nothing (mockStudySearch).
  portal_snapshot_history: SNAPSHOT_HISTORY,
  forecast_log: [],
  study_chunks: [],
  // Migration 032: files deleted in the app, for the Mac to trash.
  study_file_deletions: [],
  // Migration 033.
  study_uploads: [],
  // Migration 034.
  syllabus_progress: [],
  // Migration 039.
  active_days: [],
  // Migration 043: run-up tasks ticked as done.
  plan_ticks: [],
  // Migration 065: the Desk's picks, flags and topic status.
  desk_progress: [],
  // Migration 062: where you're reading, for Continue.
  reading_now: [],
  // Migration 074: Money.
  money_entries: [],
  money_rules: [],
  money_upcoming: [],
  money_subscriptions: [],
  money_settings: [],
  // Migrations 047 and 082: the assistant's key.
  feed_tokens: [],
  // Migration 079: Classroom's materials, read from its emails on the Mac.
  classroom_posts: [
    { id: uid("cls", 1), device_id: PIN, message_id: "<m1@classroom.google.com>", kind: "material", subject_code: "21CSC202J", class_name: "OS 21CSC202J", title: "Unit 2 slides", link: "https://classroom.google.com/c/AAA/m/BBB/details", posted_at: `${SEED_DAY}T04:30:00.000Z` },
    { id: uid("cls", 2), device_id: PIN, message_id: "<m2@classroom.google.com>", kind: "material", subject_code: "21CSC202J", class_name: "OS 21CSC202J", title: "Lab manual", link: null, posted_at: `${SEED_DAY}T03:30:00.000Z` },
  ],
};

/**
 * The data, one copy per e2e worker: each sends its number in the
 * x-mock-db header (e2e/fixtures.ts), so specs run side by side without
 * writing into each other's semester. The preview sends none and gets "".
 * `stored` holds the objects the app (or a spec) writes into storage: the
 * inbox and the switch status (scripts/lib/semester.mjs).
 */
const states = new Map();
// `asks`: each request for the Mac (pull to sync, 070; open on the Mac, 071), read back through /__asks.
// `unread`: fixture paths the search index can't read fully, set through /__search-index: `noText`
// for a scan with nothing legible, `later` for a file added since the index last ran, `part` for a
// long file read in part.
const freshState = () => ({ db: structuredClone(SEED), stored: new Map(), asks: [], searches: [], unread: { noText: [], later: [], part: [] }, factors: new Map() });
const stateKey = (req) => String(req.headers["x-mock-db"] ?? "");
function stateOf(req) {
  if (!states.has(stateKey(req))) states.set(stateKey(req), freshState());
  return states.get(stateKey(req));
}

let seq = 1000;

/** Columns the real tables fill in on insert, where the app reads them back. */
const COLUMN_DEFAULTS = {
  // Migrations 047 and 082.
  feed_tokens: () => ({ token: randomBytes(24).toString("hex"), money: false, last_used_at: null }),
  // Migration 032.
  study_file_deletions: () => ({ status: "pending", note: null, created_at: new Date().toISOString(), done_at: null }),
  // Migration 033.
  study_uploads: () => ({ status: "pending", note: null, created_at: new Date().toISOString(), done_at: null }),
  // Migration 074.
  money_entries: () => ({
    reverses: null,
    category: null,
    monthly: null,
    one_off: null,
    settles: null,
    note: null,
    logged_at: new Date().toISOString(),
  }),
  money_rules: () => ({ category: null, monthly: null, person: null }),
  money_settings: () => ({
    budget_paise: null,
    categories: ["Food out", "Groceries", "Travel", "Shopping", "Bills & subscriptions", "Smokes & drinks", "People", "Study", "Other"],
    card_in_use: false,
  }),
};

/** Apply PostgREST-style `col=eq.value` / `in.(…)` filters. */
function filter(rows, params) {
  for (const [k, v] of params) {
    if (["select", "order", "limit", "offset", "on_conflict"].includes(k)) continue;
    const eq = v.match(/^eq\.(.*)$/);
    if (eq) {
      rows = rows.filter((r) => String(r[k]) === eq[1]);
      continue;
    }
    const inn = v.match(/^in\.\((.*)\)$/);
    if (inn) {
      const set = inn[1].split(",").map((s) => s.replace(/^"|"$/g, ""));
      rows = rows.filter((r) => set.includes(String(r[k])));
      continue;
    }
    if (v === "is.null") rows = rows.filter((r) => r[k] == null);
    const cmp = v.match(/^(gte|lte)\.(.*)$/);
    if (cmp) rows = rows.filter((r) => (cmp[1] === "gte" ? String(r[k]) >= cmp[2] : String(r[k]) <= cmp[2]));
  }
  return rows;
}

/** Previews' keys → their files: a note's web version, or the copy of an Office file the sync converted (if it has). */
const previewFiles = new Map();
const RENDITIONS = path.join(homedir(), "Library", "Caches", "AcadKit", "renditions");
function previewFor(p, i) {
  const ext = path.extname(p).slice(1).toLowerCase();
  let full = null;
  if (ext === "pdf") full = path.join(STUDY_DIR, "_src", "_html", p.replace(/\.pdf$/i, ".html"));
  else if (RENDITION[ext]) {
    const sha = createHash("sha256").update(readFileSync(path.join(STUDY_DIR, p))).digest("hex");
    full = path.join(RENDITIONS, `${sha}.${RENDITION[ext]}`);
  }
  if (!full || !existsSync(full)) return null;
  const to = path.extname(full).slice(1);
  const key = `1234/blobs/${i}.preview.${to}`;
  previewFiles.set(key, full);
  return { key, ext: to };
}

/**
 * The study folder, listed the way scripts/sync-study-folder.mjs would
 * (same skip rules), but keyed by index instead of content hash - the
 * preview never uploads, so there's nothing to hash for.
 */
const studyFiles = (() => {
  if (!existsSync(STUDY_DIR)) return [];
  const out = [];
  const walk = (rel) => {
    for (const e of readdirSync(path.join(STUDY_DIR, rel), { withFileTypes: true })) {
      if (/^[._]|^~\$/.test(e.name)) continue;
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(child);
      else if (e.isFile()) out.push(child);
    }
  };
  walk("");
  // Tagged the way the sync tags them (scripts/lib/tags.mjs), for the subject pages: a folder
  // named for a course's title ("Operating_Systems") gets that course's code, as the curriculum gives it.
  const titles = new Map(SUBJECTS.map((s) => [s.code, s.name]));
  const subjects = subjectIndex([...new Set(out.filter((p) => p.includes("/")).map((p) => p.split("/")[0]))], titles);
  return out.sort().map((p, i) => {
    const st = statSync(path.join(STUDY_DIR, p));
    const preview = previewFor(p, i);
    return {
      path: p,
      size: st.size,
      mtime: Math.round(st.mtimeMs),
      key: `1234/blobs/${i}${path.extname(p).toLowerCase()}`,
      ...tagFile(p, subjects),
      ...(preview ? { preview } : {}),
    };
  });
})();
const studyByKey = new Map(studyFiles.map((f) => [f.key, f]));

function mockStorage(req, res, u, state) {
  const { stored } = state;
  const json = (code, body) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
  const p = decodeURIComponent(u.pathname.replace(/^\/storage\/v1/, ""));
  if (req.method === "POST" && p === "/object/sign/study-files") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    return req.on("end", () => {
      const { paths = [] } = JSON.parse(raw || "{}");
      json(200, paths.map((k) => ({ path: k, signedURL: `/object/sign/study-files/${k}?token=mock`, error: null })));
    });
  }
  // One signed link (the viewer's Download button, Settings' Shortcuts), for an object that is there.
  if (req.method === "POST" && p.startsWith("/object/sign/study-files/")) {
    const key = p.slice("/object/sign/study-files/".length);
    if (!studyByKey.has(key) && !previewFiles.has(key) && !stored.has(key))
      return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    return json(200, { signedURL: `${p}?token=mock` });
  }
  // Listing a folder (supabase-js: POST /object/list/<bucket> { prefix }), for the inbox.
  if (req.method === "POST" && p === "/object/list/study-files") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    return req.on("end", () => {
      const prefix = `${JSON.parse(raw || "{}").prefix ?? ""}`.replace(/\/?$/, "/");
      const names = [...stored.keys()].filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"));
      json(200, names.map((k) => ({ name: k.slice(prefix.length), id: k, metadata: { size: stored.get(k).length } })));
    });
  }
  // Removing (supabase-js: DELETE /object/<bucket> { prefixes }).
  if (req.method === "DELETE" && p === "/object/study-files") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    return req.on("end", () => {
      const gone = (JSON.parse(raw || "{}").prefixes ?? []).filter((k) => stored.delete(k));
      json(200, gone.map((name) => ({ name })));
    });
  }
  const m = p.match(/^\/object\/(?:sign\/|authenticated\/)?study-files\/(.+)$/);
  if (!m) return json(404, { statusCode: "404", error: "not_found", message: "Object not found" });
  // Writing (supabase-js upload: POST, or PUT to replace).
  if (req.method === "POST" || req.method === "PUT") {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    return req.on("end", () => {
      stored.set(m[1], Buffer.concat(chunks).toString());
      json(200, { Key: `study-files/${m[1]}`, Id: m[1] });
    });
  }
  if (stored.has(m[1])) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(stored.get(m[1]));
  }
  if (m[1] === "1234/prep.json") {
    const file = path.join(STUDY_DIR, "_src", "acadkit_prep.json");
    if (!existsSync(file)) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    return json(200, { ...JSON.parse(readFileSync(file, "utf8")), generatedAt: Date.now() });
  }
  // The Study page's Projects card, checked as the real sync checks it.
  if (m[1] === "1234/projects.json") {
    const file = path.join(STUDY_DIR, "_src", "acadkit_projects.json");
    if (!existsSync(file)) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    return json(200, checkProjects(JSON.parse(readFileSync(file, "utf8"))).body);
  }
  // The Run-up page's plan, checked and split as the real sync checks and splits it.
  if (m[1] === "1234/runup.json" || m[1].startsWith("1234/runup/")) {
    const file = path.join(STUDY_DIR, "_src", "acadkit_runup.json");
    const checked = existsSync(file) && checkRunup(JSON.parse(readFileSync(file, "utf8")), new Set(studyFiles.map((f) => f.path)));
    if (!checked?.body) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    const { index, parts } = splitRunup(checked.body);
    if (m[1] === "1234/runup.json") return json(200, index);
    const part = parts.find((p) => `1234/${p.name}` === m[1]);
    if (!part) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(part.json);
  }
  // The Desk: an index and a part per course, checked and split as the real sync does (scripts/lib/desk.mjs).
  if (m[1] === "1234/desk.json" || m[1].startsWith("1234/desk/")) {
    const file = path.join(STUDY_DIR, "_src", "acadkit_desk.json");
    if (!existsSync(file)) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    const { index, parts } = splitDesk(checkDesk(JSON.parse(readFileSync(file, "utf8")), new Set(studyFiles.map((f) => f.path))).body);
    if (m[1] === "1234/desk.json") return json(200, index);
    const part = parts.find((p) => `1234/${p.name}` === m[1]);
    if (!part) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(part.json);
  }
  // What the sync measures of the bucket (scripts/lib/storage.mjs): the folder's bytes, against the free plan.
  if (m[1] === "1234/storage.json") {
    const used = studyFiles.reduce((n, f) => n + f.size, 0);
    return json(200, { version: 1, used, limit: STORAGE_LIMIT, cap: UPLOAD_CAP, refused: [], at: Date.now() });
  }
  if (m[1] === "1234/search-index.json") return json(200, searchIndex(state));
  if (m[1] === "1234/units.json") {
    // The syllabi as units. Notes are matched by the unit tag alone (the
    // real sync matches by meaning), so the "no notes" gaps still show.
    const file = path.join(STUDY_DIR, "_src", "acadkit_syllabi.json");
    if (!existsSync(file)) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    const { courses } = JSON.parse(readFileSync(file, "utf8"));
    const out = {};
    for (const [code, c] of Object.entries(courses)) {
      const own = studyFiles.filter((f) => f.subject_code === code && f.kind !== "syllabus" && f.kind !== "pyq");
      out[code] = {
        ...c,
        hasFiles: own.length > 0,
        units: c.units.map((u) => ({ ...u, refs: [], files: own.filter((f) => f.unit === u.n).length })),
      };
    }
    return json(200, { version: 1, generatedAt: Date.now(), courses: out });
  }
  if (m[1] === "1234/curriculum.json") {
    const file = path.join(STUDY_DIR, "_src", "acadkit_curriculum.json");
    if (!existsSync(file)) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    return json(200, JSON.parse(readFileSync(file, "utf8")));
  }
  if (m[1] === "1234/manifest.json") {
    if (!studyFiles.length) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    return json(200, { version: 1, root: path.basename(STUDY_DIR), syncedAt: Date.now(), files: studyFiles });
  }
  const f = studyByKey.get(m[1]);
  const shown = f ? path.join(STUDY_DIR, f.path) : previewFiles.get(m[1]);
  if (!shown) return json(400, { statusCode: "404", error: "not_found", message: "Object not found" });
  res.writeHead(200, { "content-type": "application/octet-stream" });
  return res.end(readFileSync(shown));
}

const server = createServer((req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  // Named, as Supabase names them: a "*" doesn't cover Authorization, and browsers say so.
  res.setHeader("access-control-allow-headers", req.headers["access-control-request-headers"] ?? "authorization, apikey, content-type, x-client-info, x-mock-db");
  res.setHeader("access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("access-control-expose-headers", "content-range");
  if (req.method === "OPTIONS") return res.writeHead(204).end();

  const u = new URL(req.url, "http://x");

  // ---- test reset ---- e2e/fixtures.ts calls this before every spec, so each one starts from the seeded semester whatever an earlier spec (or a retry) wrote.
  if (req.method === "POST" && u.pathname === "/__reset") {
    states.set(stateKey(req), freshState());
    return res.writeHead(204).end();
  }
  const state = stateOf(req);

  // ---- auth ---- The app gates on a Supabase session now, so the mock has to hand one out or the preview never gets past the sign-in screen.
  if (u.pathname.startsWith("/auth/v1/")) {
    let raw = "";
    req.on("data", (c) => (raw += c));
    return req.on("end", () => authReply(req, res, u, raw, state));
  }

  // ---- storage (study files) ---- Serves the real study folder from this Mac, so /files previews with real names and sizes.
  if (u.pathname.startsWith("/storage/v1/")) return mockStorage(req, res, u, state);

  // ---- requests for the Mac ---- The Mac isn't here: each is only recorded, for the specs.
  const ask = /^\/rest\/v1\/rpc\/ask_mac_to_(sync|open)$/.exec(u.pathname);
  if (req.method === "POST" && ask) {
    let raw = "";
    req.on("data", (c) => (raw += c));
    return req.on("end", () => {
      const { pin = null, path } = JSON.parse(raw || "{}");
      state.asks.push({ kind: ask[1], pin, ...(path ? { path } : {}) });
      res.writeHead(204).end();
    });
  }
  if (req.method === "GET" && u.pathname === "/__searches") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(state.searches));
  }
  if (req.method === "GET" && u.pathname === "/__asks") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(state.asks));
  }
  if (req.method === "POST" && u.pathname === "/__search-index") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    return req.on("end", () => {
      state.unread = { noText: [], later: [], part: [], ...JSON.parse(raw || "{}") };
      res.writeHead(204).end();
    });
  }

  // ---- study search ---- Without its model: word overlap stands in for meaning.
  if (u.pathname === "/functions/v1/study-search") return mockStudySearch(req, res, state);

  handleRest(req, res, u, state);
});

/**
 * The search index over the fixture (scripts/study-index/coverage.mjs): every file search can
 * read is indexed, but for the ones a spec has marked unread.
 */
function searchIndex(state) {
  const unread = new Set([...state.unread.noText, ...state.unread.later]);
  const indexed = [];
  const gaps = [];
  for (const f of studyFiles) {
    if (!extractable(f.path.split(".").pop().toLowerCase())) gaps.push({ key: f.key, why: "format" });
    else if (state.unread.noText.includes(f.path)) gaps.push({ key: f.key, why: "no-text" });
    else if (!unread.has(f.path)) indexed.push(f.key);
  }
  const part = studyFiles.filter((f) => state.unread.part.includes(f.path) && indexed.includes(f.key)).map((f) => f.key);
  return { version: 1, at: Date.now(), indexed, gaps, part };
}

/** Study search without gte-small: an indexed file whose name shares a word with the query, as one passage on page 1. */
function mockStudySearch(req, res, state) {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = JSON.parse(raw || "{}");
    const words = String(body.query ?? "").toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
    const indexed = new Set(searchIndex(state).indexed);
    const scope = Array.isArray(body.keys) ? new Set(body.keys) : null;
    state.searches.push({ query: body.query, ...(scope ? { keys: body.keys } : {}) });
    const results = studyFiles
      .filter((f) => indexed.has(f.key) && (!scope || scope.has(f.key)) && words.some((w) => f.path.toLowerCase().includes(w)))
      // Closer the more of the query's words the name holds: every word, 0.9; one of three, below CLOSE_MATCH.
      .map((f) => {
        const held = words.filter((w) => f.path.toLowerCase().includes(w)).length;
        return { file_key: f.key, chunk_index: 0, page: 1, content: `From ${path.basename(f.path)}: ${words.join(" ")}.`, similarity: 0.8 + (0.1 * held) / words.length };
      })
      .sort((a, b) => b.similarity - a.similarity);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ results }));
  });
}

/** The seeded account, and the one an email starting with "new" signs in to: no PIN yet, so the app shows onboarding. */
const SEEDED_USER = "00000000-0000-4000-8000-000000000000";
const NEW_USER = "11111111-1111-4111-8111-111111111111";

/** Which account a request comes from: the access token names it. */
function userOf(req) {
  return (req.headers.authorization || "").match(/mock-access-token\.(?:[A-Za-z0-9_-]+\.)?([0-9a-f-]{36})/)?.[1] ?? SEEDED_USER;
}

/** "aal2" once the session gave an authenticator's code: the token carries it the way a real one does, in its middle part. */
function levelOf(req) {
  const middle = (req.headers.authorization || "").match(/mock-access-token\.([A-Za-z0-9_-]+)\.[0-9a-f-]{36}/)?.[1];
  try {
    return JSON.parse(Buffer.from(middle ?? "", "base64url").toString()).aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

/** The code the mock refuses, so a spec can type a wrong one; any other six digits pass. */
const WRONG_CODE = "000000";

function sessionOf(uid, email, aal, state) {
  const factors = state.factors.get(uid) ?? [];
  const claims = Buffer.from(JSON.stringify({ sub: uid, role: "authenticated", aal })).toString("base64url");
  return {
    access_token: aal === "aal2" ? `mock-access-token.${claims}.${uid}` : `mock-access-token.${uid}`,
    refresh_token: `mock-refresh-token.${uid}${aal === "aal2" ? ".aal2" : ""}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: {
      id: uid,
      aud: "authenticated",
      role: "authenticated",
      email,
      app_metadata: {},
      user_metadata: {},
      factors,
      created_at: new Date().toISOString(),
    },
  };
}

/** Two-step sign-in's endpoints: enrol, challenge, verify, remove. */
function factorReply(req, res, u, raw, state) {
  const uid = userOf(req);
  const factors = state.factors.get(uid) ?? [];
  state.factors.set(uid, factors);
  const json = (code, body) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
  const [, id, step] = u.pathname.match(/^\/auth\/v1\/factors(?:\/([^/]+))?(?:\/(challenge|verify))?$/) ?? [];
  const now = new Date().toISOString();
  if (req.method === "POST" && !id) {
    const factor = { id: crypto.randomUUID(), friendly_name: JSON.parse(raw || "{}").friendly_name ?? "", factor_type: "totp", status: "unverified", created_at: now, updated_at: now };
    factors.push(factor);
    const secret = "JBSWY3DPEHPK3PXP";
    return json(200, {
      id: factor.id,
      type: "totp",
      friendly_name: factor.friendly_name,
      totp: {
        qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#fff"/><rect x="2" y="2" width="4" height="4" fill="#000"/></svg>',
        secret,
        uri: `otpauth://totp/AcadKit:you@localhost.mock?secret=${secret}&issuer=AcadKit`,
      },
    });
  }
  const factor = factors.find((f) => f.id === id);
  if (!factor) return json(404, { code: 404, error_code: "mfa_factor_not_found", msg: "Factor not found" });
  if (req.method === "POST" && step === "challenge") return json(200, { id: crypto.randomUUID(), type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
  if (req.method === "POST" && step === "verify") {
    if (JSON.parse(raw || "{}").code === WRONG_CODE) return json(422, { code: 422, error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" });
    factor.status = "verified";
    return json(200, sessionOf(uid, "you@localhost.mock", "aal2", state));
  }
  if (req.method === "DELETE") {
    state.factors.set(uid, factors.filter((f) => f.id !== id));
    return json(200, { id });
  }
  json(405, { code: 405, msg: "Method not allowed" });
}

function authReply(req, res, u, raw, state) {
  if (u.pathname.startsWith("/auth/v1/factors")) return factorReply(req, res, u, raw, state);
  let uid = userOf(req);
  let aal = levelOf(req);
  let email = "you@localhost.mock";
  if (u.pathname.endsWith("/token") && raw) {
    try {
      const body = JSON.parse(raw);
      if (body.email) {
        email = body.email;
        uid = /^new/i.test(email) ? NEW_USER : SEEDED_USER;
        aal = "aal1";
      } else {
        // A refresh: the e2e tests pin the clock past this token's expiry,
        // so the app swaps it straight away. Same account and level as before.
        const token = String(body.refresh_token ?? "");
        uid = token.match(/mock-refresh-token\.([0-9a-f-]{36})/)?.[1] ?? uid;
        aal = token.endsWith(".aal2") ? "aal2" : "aal1";
      }
    } catch {
      /* not JSON: keep the account from the access token */
    }
  }
  const session = sessionOf(uid, email, aal, state);
  res.writeHead(200, { "content-type": "application/json" });
  // A reset request answers with nothing, whatever the address (the real one doesn't say either).
  if (u.pathname.endsWith("/recover")) return res.end("{}");
  // A password change answers with the account.
  if (u.pathname.endsWith("/user") && req.method === "PUT") return res.end(JSON.stringify(session.user));
  // /logout returns no body; everything else (/token, /verify, /user) gets the session.
  res.end(u.pathname.includes("logout") ? "" : JSON.stringify(session));
}

function handleRest(req, res, u, { db }) {
  const table = u.pathname.replace(/^\/rest\/v1\//, "");
  if (!(table in db)) {
    res.writeHead(404, { "content-type": "application/json" });
    // PostgREST's own code for a table it doesn't know, which the app checks for (isMissingTable).
    return res.end(JSON.stringify({ code: "PGRST205", message: `relation "${table}" does not exist` }));
  }

  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const json = body ? JSON.parse(body) : null;
    // maybeSingle()/single() ask for one object rather than an array.
    const single = (req.headers.accept || "").includes("pgrst.object");
    const reply = (code, data, headers = {}) => {
      res.writeHead(code, { "content-type": "application/json", ...headers });
      res.end(data === undefined || req.method === "HEAD" ? "" : JSON.stringify(data));
    };

    if (req.method === "GET" || req.method === "HEAD") {
      let rows = filter(db[table], u.searchParams);
      // Row-level security, for the one table where it decides what the app does: each account sees only its own PIN claims.
      if (table === "device_owners") rows = rows.filter((r) => r.user_id === userOf(req));
      const order = u.searchParams.get("order");
      if (order) {
        const [col, dir] = order.split(".");
        rows = [...rows].sort((a, b) =>
          String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0
        );
        if (dir === "desc") rows.reverse();
      }
      // select(..., { count: "exact", head: true }) reads the count from here.
      const count = (req.headers.prefer || "").includes("count=exact")
        ? { "content-range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" }
        : {};
      return reply(200, single ? rows[0] ?? null : rows, count);
    }

    if (req.method === "POST") {
      const rows = Array.isArray(json) ? json : [json];
      // A PIN has one owner: claiming a taken one fails the way the primary key makes it fail.
      if (table === "device_owners" && rows.some((r) => db.device_owners.some((o) => o.device_id === r.device_id)))
        return reply(409, { code: "23505", message: "duplicate key value violates unique constraint" });
      // One row per account per day (the primary key): a plain insert of a day already recorded fails.
      if (
        table === "active_days" &&
        !u.searchParams.get("on_conflict") &&
        rows.some((r) => db.active_days.some((d) => d.device_id === r.device_id && d.day === r.day))
      )
        return reply(409, { code: "23505", message: "duplicate key value violates unique constraint \"active_days_pkey\"" });
      const conflict = (u.searchParams.get("on_conflict") || "").split(",").filter(Boolean);
      const out = [];
      for (const row of rows) {
        const hit = conflict.length
          ? db[table].find((r) => conflict.every((c) => r[c] === row[c]))
          : null;
        if (hit) Object.assign(hit, row), out.push(hit);
        else {
          const fresh = { id: uid(table.slice(0, 3), ++seq), ...COLUMN_DEFAULTS[table]?.(), ...row };
          db[table].push(fresh);
          out.push(fresh);
        }
      }
      return reply(201, single ? out[0] ?? null : out);
    }

    if (req.method === "PATCH") {
      const rows = filter(db[table], u.searchParams);
      rows.forEach((r) => Object.assign(r, json));
      return reply(200, single ? rows[0] ?? null : rows);
    }

    if (req.method === "DELETE") {
      const doomed = new Set(filter(db[table], u.searchParams));
      db[table] = db[table].filter((r) => !doomed.has(r));
      return reply(200, []);
    }
    reply(405, { message: "not implemented in the mock" });
  });
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n  mock Supabase  →  http://127.0.0.1:${PORT}`);
  console.log(`  seeded PIN     →  ${PIN}  (any email and password signs in to it)`);
  console.log(`  portal snapshot as of ${AS_OF} on 4 of 6 subjects\n`);
  // MOCK_NO_VITE: only the backend, for a production build served elsewhere (scripts/lighthouse-screens.mjs).
  if (process.env.MOCK_NO_VITE) return;

  const vite = spawn("npx", ["vite"], {
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_SUPABASE_URL: `http://127.0.0.1:${PORT}`,
      VITE_SUPABASE_ANON_KEY: "mock-anon-key",
    },
  });
  const bye = () => {
    vite.kill();
    server.close();
    process.exit(0);
  };
  process.on("SIGINT", bye);
  process.on("SIGTERM", bye);
  vite.on("exit", bye);
});
