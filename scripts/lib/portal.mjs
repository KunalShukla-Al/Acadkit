/**
 * The portal check's rules on the Mac (scripts/portal-check.mjs): which requests
 * the browser may make, reading the attendance, marks, calendar, exam and grade tables, what
 * a reading must pass before it's trusted, when a check is due, and the report AcadKit reads.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { labelMatchKey } from "@acadkit/core/componentLabel";
import { announceMarks, scoreText } from "@acadkit/core/portalMarks";
import { announceExams, readSession } from "@acadkit/core/portalExams";
import { latestAttempts, RESULT_MONTHS } from "@acadkit/core/portalResults";

export const STATE_DIR = path.join(homedir(), "Library", "Application Support", "AcadKit");
export const PROFILE = path.join(homedir(), "Library", "Application Support", "AcadKitBrowser");
export const LOGIN_URL = "https://sp.srmist.edu.in/srmiststudentportal/students/loginManager/youLogin.jsp";

/** The check times, on the Mac's clock (IST). */
export const SLOTS = ["13:00", "18:00"];
/** Marks are read once a day, in this check or the first run after it. */
export const MARKS_SLOT = "18:00";
/** Tries per check time, and the gap between them, so a failing portal is never hammered. */
export const MAX_TRIES = 3;
export const RETRY_MS = 25 * 60_000;
/** How long to stay away after the portal's firewall turns the browser away. */
export const PAUSE_MS = 24 * 3_600_000;

// ---------- what the browser may load ----------

/** The portal pages the check needs: sign-in, the dashboard, the reports it reads and a subject's marks. */
const PORTAL_PAGES = new Set([
  "/srmiststudentportal/students/loginManager/youLogin.jsp",
  "/srmiststudentportal/slogin",
  "/srmiststudentportal/students/template/HRDSystem.jsp",
  "/srmiststudentportal/students/report/studentProfile.jsp",
  "/srmiststudentportal/students/report/studentAttendanceDetails.jsp",
  "/srmiststudentportal/students/report/studentInternalMarkDetails.jsp",
  "/srmiststudentportal/students/report/studentInternalMarkDetailsInner.jsp",
  "/srmiststudentportal/students/report/AcademicCalenderDetails.jsp",
  "/srmiststudentportal/students/report/AcademicCalenderDetailsInner.jsp",
  "/srmiststudentportal/students/transaction/StudentExamTimeTable.jsp",
  "/srmiststudentportal/students/report/studentMarksCredits.jsp",
  "/srmiststudentportal/students/transaction/onlineResult.jsp",
]);
const SIGN_IN_HOSTS = new Set(["accounts.google.com", "accounts.youtube.com"]);
const ASSETS = new Set(["stylesheet", "script", "image", "font", "media"]);

/**
 * Whether the browser may make a request. Scripts, styles and pictures load
 * from anywhere. Pages and calls go only to the portal pages above and to
 * Google's sign-in, so nothing can reach Logout, Fee Payment or registration.
 */
export function allowed(url, resourceType) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return true;
  if (ASSETS.has(resourceType)) return true;
  if (u.hostname === "sp.srmist.edu.in") {
    return PORTAL_PAGES.has(u.pathname) || u.pathname.startsWith("/srmiststudentportal/resources/");
  }
  return SIGN_IN_HOSTS.has(u.hostname);
}

/** The portal's firewall page, which a blocked browser gets instead of the portal. */
export const isFirewallPage = (text) => /requested URL was rejected/i.test(text) && /support ID/i.test(text);

// ---------- reading the attendance table ----------

const number = (text) => {
  const n = Number(String(text ?? "").replace(/[,%\s]/g, ""));
  return String(text ?? "").trim() === "" || !Number.isFinite(n) ? null : n;
};

/**
 * Attendance Details' table, `{ headers, rows }` of cell text, as numbers.
 * Throws when a column it needs is gone: a changed page must stop the check,
 * not feed it wrong numbers.
 */
export function readAttendance(table) {
  const col = (re) => table.headers.findIndex((h) => re.test(String(h).trim()));
  const code = col(/^code$/i);
  const held = col(/^max/i);
  const attended = col(/^att/i);
  const absent = col(/^absent/i);
  const percentage = col(/percent/i);
  if (code < 0 || held < 0 || absent < 0) {
    throw new Error(`the attendance table's columns changed: ${table.headers.join(" | ")}`);
  }
  return table.rows
    // A course code has digits: this skips a header or total row inside the table.
    .filter((cells) => /\d/.test(String(cells[code] ?? "")))
    .map((cells) => ({
      code: String(cells[code]).trim().toUpperCase(),
      conducted: number(cells[held]),
      attended: attended < 0 ? null : number(cells[attended]),
      absent: number(cells[absent]),
      percentage: percentage < 0 ? null : number(cells[percentage]),
    }));
}

/**
 * What's wrong with a reading. Any problem holds the whole reading back, so a
 * saved reading is never a misread one. `previous` is each code's last
 * reading: hours held never go down within a semester. Absences can, when a
 * teacher fixes one.
 */
export function problemsWith(rows, previous = {}) {
  const problems = [];
  if (!rows.length) problems.push("the attendance table was empty");
  const seen = new Set();
  for (const r of rows) {
    const bad = (why) => problems.push(`${r.code}: ${why}`);
    if (seen.has(r.code)) bad("appears twice");
    seen.add(r.code);
    if (![r.conducted, r.absent].every((n) => Number.isInteger(n) && n >= 0)) {
      bad("a count didn't read as a whole number");
      continue;
    }
    if (r.absent > r.conducted) bad(`${r.absent} hours absent out of ${r.conducted} held`);
    if (r.attended != null && r.attended + r.absent !== r.conducted) bad("attended and absent don't add up to the hours held");
    if (r.percentage != null && r.conducted > 0) {
      const worked = ((r.conducted - r.absent) / r.conducted) * 100;
      if (Math.abs(worked - r.percentage) > 0.6) bad(`it prints ${r.percentage}%, the counts make ${worked.toFixed(2)}%`);
    }
    const was = previous[r.code];
    if (was && r.conducted < was.conducted) bad(`hours held went down from ${was.conducted} to ${r.conducted}`);
  }
  return problems;
}

// ---------- reading the marks ----------

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** "33.30 / 60.00" → { obtained: 33.3, max: 60 }, or null. */
function scoreOf(text) {
  const m = String(text ?? "").match(/(-?[\d.]+)\s*\/\s*([\d.]+)/);
  if (!m) return null;
  const score = { obtained: Number(m[1]), max: Number(m[2]) };
  return Number.isFinite(score.obtained) && Number.isFinite(score.max) ? score : null;
}

/** "29/Sep/2026" → "2026-09-29", or null. */
function enteredOn(text) {
  const m = String(text ?? "").trim().match(/^(\d{1,2})[/-]([A-Za-z]{3})[/-](\d{4})$/);
  const month = m && MONTHS[m[2].toLowerCase()];
  return month ? `${m[3]}-${pad(month)}-${pad(Number(m[1]))}` : null;
}

/** Internal Mark Details' table: each subject's code and total. Throws when a column it needs is gone. */
export function readMarkTotals(table) {
  const col = (re) => table.headers.findIndex((h) => re.test(String(h).trim()));
  const code = col(/^code$/i);
  const mark = col(/mark\s*\/\s*max/i);
  if (code < 0 || mark < 0) throw new Error(`the marks table's columns changed: ${table.headers.join(" | ")}`);
  return table.rows
    .filter((cells) => /\d/.test(String(cells[code] ?? "")))
    .map((cells) => ({ code: String(cells[code]).trim().toUpperCase(), total: scoreOf(cells[mark]) }));
}

/** A subject's View Details table: each component, its score and the day it was entered. No table: none yet. */
export function readMarkComponents(table) {
  if (!table) return [];
  const col = (re) => table.headers.findIndex((h) => re.test(String(h).trim()));
  const component = col(/^component$/i);
  const mark = col(/mark/i);
  const entered = col(/entered/i);
  if (component < 0 || mark < 0) throw new Error(`a subject's marks columns changed: ${table.headers.join(" | ")}`);
  return table.rows
    .filter((cells) => String(cells[component] ?? "").trim())
    .map((cells) => {
      const score = scoreOf(cells[mark]);
      return {
        label: String(cells[component]).trim(),
        obtained: score?.obtained ?? null,
        max: score?.max ?? null,
        enteredOn: entered < 0 ? null : enteredOn(cells[entered]),
      };
    });
}

/**
 * What's wrong with a marks reading; any problem holds the whole reading back. A
 * subject's components add up to its total, to the hundredth, on every page seen.
 */
export function problemsWithMarks(subjects) {
  const problems = [];
  const seen = new Set();
  for (const s of subjects) {
    const bad = (why) => problems.push(`${s.code}: ${why}`);
    if (seen.has(s.code)) bad("appears twice");
    seen.add(s.code);
    if (!s.total) {
      bad("its total didn't read as a score");
      continue;
    }
    const keys = new Set();
    let obtained = 0;
    let max = 0;
    for (const c of s.components) {
      if (c.obtained == null || c.max == null) {
        bad(`${c.label} didn't read as a score`);
        continue;
      }
      if (c.max <= 0 || c.obtained < 0 || c.obtained > c.max + 0.005) bad(`${c.label} reads ${c.obtained} / ${c.max}`);
      const key = labelMatchKey(c.label);
      if (keys.has(key)) bad(`${c.label} appears twice`);
      keys.add(key);
      obtained += c.obtained;
      max += c.max;
    }
    if (Math.abs(obtained - s.total.obtained) > 0.05 || Math.abs(max - s.total.max) > 0.05) {
      bad(`its marks add up to ${scoreText({ obtained, max })}, its total says ${scoreText(s.total)}`);
    }
  }
  return problems;
}

/** Each component's score in a reading, to tell which marks went up since the last one. */
export function marksSeen(subjects) {
  return Object.fromEntries(subjects.flatMap((s) => s.components.map((c) => [`${s.code}|${labelMatchKey(c.label)}`, scoreText(c)])));
}

// ---------- reading the calendar ----------

/** "21-07-2026" → "2026-07-21", or null. Today's row carries a badge: "15-12-2026Today". */
export function dmyDate(text) {
  const m = String(text ?? "").trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})(?!\d)/);
  return m ? `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}` : null;
}

/**
 * The Academic Calendar's table: each date, whether it's a working day, its day order and
 * its remark. Throws when a column it needs is gone.
 */
export function readCalendarTable(table) {
  const col = (re) => table.headers.findIndex((h) => re.test(String(h).trim()));
  const date = col(/^date$/i);
  const status = col(/^status$/i);
  const order = col(/^day\s*order$/i);
  const remarks = col(/^remarks?$/i);
  if (date < 0 || status < 0 || order < 0) throw new Error(`the calendar's columns changed: ${table.headers.join(" | ")}`);
  const blank = (text) => /^[\s\-–]*$/.test(String(text ?? ""));
  return table.rows
    .filter((cells) => dmyDate(cells[date]))
    .map((cells) => {
      const dayOrder = String(cells[order] ?? "").match(/^day\s*(\d+)$/i);
      return {
        date: dmyDate(cells[date]),
        working: /working/i.test(String(cells[status] ?? "")),
        dayOrder: dayOrder ? Number(dayOrder[1]) : null,
        remark: remarks < 0 || blank(cells[remarks]) ? null : String(cells[remarks]).replace(/\s+/g, " ").trim(),
      };
    });
}

// ---------- reading the exam timetable ----------

/**
 * The Exam Time Table: each exam's code, date, session, times, hall and seat. A course
 * without an end-sem lists its date as "- -" and is left out. Throws when a column it needs
 * is gone.
 */
export function readExamTable(table) {
  const col = (re) => table.headers.findIndex((h) => re.test(String(h).trim()));
  const code = col(/subject\s*code/i);
  const when = col(/date\s*&\s*session/i);
  const hall = col(/^hall/i);
  const seat = col(/^seat/i);
  if (code < 0 || when < 0) throw new Error(`the exam timetable's columns changed: ${table.headers.join(" | ")}`);
  const text = (cell) => {
    const t = String(cell ?? "").replace(/\s+/g, " ").trim();
    return /^[-–]?$/.test(t) ? null : t;
  };
  return table.rows
    // A month's heading row ("November -2026") has one cell and no course code.
    .filter((cells) => /\d/.test(String(cells[code] ?? "")) && /\w/.test(String(cells[when] ?? "")))
    .map((cells) => ({
      code: String(cells[code]).trim().toUpperCase(),
      ...(readSession(String(cells[when] ?? "")) ?? { date: null, session: null, start: null, end: null }),
      hall: hall < 0 ? null : text(cells[hall]),
      seat: seat < 0 ? null : text(cells[seat]),
      said: String(cells[when] ?? "").trim(),
    }));
}

/** What's wrong with an exam timetable read; any problem holds it back whole. */
export function problemsWithExams(exams) {
  const problems = [];
  const seen = new Set();
  for (const e of exams) {
    if (seen.has(e.code)) problems.push(`${e.code} appears twice`);
    seen.add(e.code);
    if (!e.date) problems.push(`${e.code}'s date reads "${e.said}"`);
  }
  return problems;
}

// ---------- reading the results ----------

/**
 * Grade / Mark & Credit's tables: each semester's courses (every attempt, oldest first), the
 * "SGPA" row under each and the "CGPA" row at the end, then the credits. Throws when the
 * grades table is gone.
 */
export function readGradesTables(tables) {
  const grades = tables.find((t) => {
    const h = t.headers.join("|");
    return /semester/i.test(h) && /code/i.test(h) && /grade/i.test(h) && t.rows.some((r) => r.length >= 6);
  });
  if (!grades) throw new Error("couldn't find the grades table");
  const col = (re) => grades.headers.findIndex((h) => re.test(String(h).trim()));
  const at = { semester: col(/^semester$/i), held: col(/month/i), code: col(/^code$/i), name: col(/description/i), credits: col(/^credit/i), grade: col(/^grade$/i) };
  if (Object.values(at).some((i) => i < 0)) throw new Error(`the grades table's columns changed: ${grades.headers.join(" | ")}`);

  const semesters = [];
  let cgpa = null;
  for (const cells of grades.rows) {
    const label = String(cells[0] ?? "").trim();
    if (/^sgpa$/i.test(label) && semesters.length) semesters[semesters.length - 1].sgpa = number(cells[1]);
    else if (/^cgpa$/i.test(label)) cgpa = number(cells[1]);
    else if (cells.length >= 6 && /^\d{1,2}$/.test(String(cells[at.semester]).trim())) {
      const semester = Number(cells[at.semester]);
      let s = semesters.find((x) => x.semester === semester);
      if (!s) semesters.push((s = { semester, sgpa: null, courses: [] }));
      s.courses.push({
        code: String(cells[at.code]).trim().toUpperCase(),
        name: String(cells[at.name] ?? "").replace(/\s+/g, " ").trim(),
        held: String(cells[at.held] ?? "").trim(),
        credits: number(cells[at.credits]),
        grade: String(cells[at.grade] ?? "").trim(),
      });
    }
  }
  for (const s of semesters) s.courses = latestAttempts(s.courses);

  // A table of label and value rows: "Credits Earned", "43".
  const pairs = new Map(tables.flatMap((t) => t.rows.filter((r) => r.length === 2).map((r) => [String(r[0]).trim().toLowerCase(), number(r[1])])));
  const credits = pairs.has("credits earned")
    ? { registered: pairs.get("credits registered") ?? null, earned: pairs.get("credits earned") ?? null, required: pairs.get("credits required") ?? null }
    : null;
  return { semesters, cgpa, credits };
}

/**
 * Examination Results, the provisional page: its "Exam Month & Year", blank until results
 * are out, and any course with a grade. It also lists my name and register number, which
 * are never kept.
 */
export function readProvisional(tables) {
  const pairs = new Map(tables.flatMap((t) => t.rows.filter((r) => r.length === 2).map((r) => [String(r[0]).trim().toLowerCase(), String(r[1] ?? "").trim()])));
  const held = pairs.get("exam month & year") || null;
  const graded = tables.find((t) => t.headers.some((h) => /code/i.test(h)) && t.headers.some((h) => /^grade$/i.test(String(h).trim())));
  const courses = [];
  if (graded) {
    const code = graded.headers.findIndex((h) => /code/i.test(h));
    const grade = graded.headers.findIndex((h) => /^grade$/i.test(String(h).trim()));
    for (const cells of graded.rows) {
      if (/\d/.test(String(cells[code] ?? "")) && cells[grade]) courses.push({ code: String(cells[code]).trim().toUpperCase(), grade: String(cells[grade]).trim() });
    }
  }
  return { held, courses, out: Boolean(held) || courses.length > 0 };
}

/** Whether this month is one results come out in: January, June or July. */
export const resultsMonth = (now) => RESULT_MONTHS.includes(now.getMonth() + 1);

// ---------- when a check is due ----------

const pad = (n) => String(n).padStart(2, "0");
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The check time a run at `now` serves: the latest one that has passed. "YYYY-MM-DD HH:MM". */
export function slotOf(now) {
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const passed = SLOTS.filter((s) => s <= time);
  if (passed.length) return `${localDate(now)} ${passed[passed.length - 1]}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return `${localDate(yesterday)} ${SLOTS[SLOTS.length - 1]}`;
}

/**
 * Whether to check now. Once per check time, three tries at most, 25 minutes
 * apart, and never in the day after the firewall turned the browser away.
 * The launch agent fires at 13:00, 18:00 and every half hour, so a Mac that
 * slept through a check time catches up when it wakes.
 */
export function due(state, now, { force = false } = {}) {
  const slot = slotOf(now);
  if (force) return { go: true, slot };
  const ms = now.getTime();
  if (state.pausedUntil && ms < Date.parse(state.pausedUntil)) return { go: false, why: "paused: the portal's firewall turned the browser away" };
  if (state.done === slot) return { go: false, why: "already checked" };
  const tries = state.slot === slot ? (state.tries ?? 0) : 0;
  if (tries >= MAX_TRIES) return { go: false, why: `tried ${MAX_TRIES} times for ${slot}` };
  if (state.lastTry && ms - Date.parse(state.lastTry) < RETRY_MS) return { go: false, why: "tried less than 25 minutes ago" };
  return { go: true, slot };
}

/** Whether this run reads the marks: none read since the last 18:00 passed. */
export function marksDue(state, now) {
  const [h, m] = MARKS_SLOT.split(":").map(Number);
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
  if (since > now) since.setDate(since.getDate() - 1);
  return !state.marksAt || Date.parse(state.marksAt) < since.getTime();
}

/** The state after a try at `slot`: done when it worked, one more try when it didn't, paused when blocked. */
export function afterTry(state, slot, outcome, now) {
  const tries = (state.slot === slot ? (state.tries ?? 0) : 0) + 1;
  return {
    ...state,
    slot,
    tries,
    lastTry: now.toISOString(),
    ...(outcome === "ok" ? { done: slot } : {}),
    ...(outcome === "blocked" ? { pausedUntil: new Date(now.getTime() + PAUSE_MS).toISOString() } : {}),
  };
}

// ---------- what the Mac keeps ----------

/** A JSON file kept on the Mac, or `fallback` when it's missing or cut short. */
export async function loadJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

/** Written whole or not at all: a new file renamed into place. */
export async function saveJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.new`, JSON.stringify(value));
  await rename(`${file}.new`, file);
}

/** Each code's readings with this one added. A reading the same as the last still counts: it dates the stretch. */
export function addReading(readings, rows, at) {
  const next = { ...readings };
  for (const r of rows) next[r.code] = [...(next[r.code] ?? []), { at, conducted: r.conducted, absent: r.absent }];
  return next;
}

/** Each code's most recent reading. */
export function latest(readings) {
  return Object.fromEntries(Object.entries(readings).map(([code, list]) => [code, list[list.length - 1]]));
}

// ---------- the report ----------

/**
 * The report AcadKit reads, <pin>/portal-check.json: how the run went, each
 * subject's check, the last marks read, and the pushes send-reminders makes
 * from them. A push's ref stays the same while its cause does, so each is sent once.
 */
export function buildReport({ at, mode, outcome, note = null, subjects = [], unmatched = [], marks = null, calendar = null, exams = null, results = null }) {
  const day = at.slice(0, 10);
  const alerts = [];
  if (outcome === "signed_out") {
    alerts.push({
      ref: `portal-signin|${day}`,
      title: "Sign in to the portal again",
      body: "Google wants you to sign in before AcadKit can check your attendance. On your Mac, open AcadKit Browser and sign in.",
    });
  } else if (outcome === "blocked") {
    alerts.push({
      ref: `portal-blocked|${day}`,
      title: "The portal turned AcadKit's check away",
      body: "Its firewall rejected the browser, so the check waits a day before trying again.",
    });
  } else if (outcome === "held") {
    alerts.push({
      ref: `portal-held|${day}`,
      title: "The portal's numbers didn't add up",
      body: `AcadKit kept them out until they make sense. ${note ?? ""}`.trim(),
    });
  }
  for (const s of subjects) {
    if (s.check?.state !== "mismatch" || !s.said) continue;
    alerts.push({ ref: `portal|${s.code}|${s.check.appeared?.by ?? ""}|${s.check.extra}`, title: s.said.title, body: s.said.body });
  }
  alerts.push(...marksAlerts(marks));
  alerts.push(...calendarAlerts(calendar));
  alerts.push(...examsAlerts(exams));
  alerts.push(...resultsAlerts(results));
  return { v: 1, at, mode, outcome, note, subjects, unmatched, marks, calendar, exams, results, alerts };
}

/** The results' pushes: provisional results once per exam session, and each semester whose official grades are new to AcadKit. */
function resultsAlerts(results) {
  if (results?.outcome === "held") {
    return [{ ref: `portal-results-held|${results.at.slice(0, 10)}`, title: "The portal's grades didn't read right", body: `AcadKit kept them out. ${results.note ?? ""}`.trim(), url: "/history" }];
  }
  if (results?.outcome !== "ok") return [];
  const alerts = [];
  if (results.provisional?.out) {
    const held = results.provisional.held ?? "this session";
    alerts.push({
      ref: `portal-provisional|${held}`,
      title: "Provisional results are out",
      body: `For ${held}. Open Examination Results on the portal; AcadKit reads the official grades when Grade / Mark & Credit has them.`,
      url: "/history",
    });
  }
  for (const r of results.semesters) {
    if (!r.said) continue;
    const grades = (r.state === "out" ? r.grades : r.changes).map((g) => `${g.code}=${g.grade ?? g.now}`).join(",");
    alerts.push({ ref: `portal-results|${r.semester}|${r.sgpa ?? ""}|${grades}`, ...r.said, url: "/history" });
  }
  return alerts;
}

/** The exams' pushes: a new timetable in one, then each move, each end-sem of mine on another day, and each hall and seat. */
function examsAlerts(exams) {
  if (exams?.outcome === "held") {
    return [{ ref: `portal-exams-held|${exams.at.slice(0, 10)}`, title: "The portal's exam timetable didn't read right", body: `AcadKit kept it out. ${exams.note ?? ""}`.trim(), url: "/deadlines" }];
  }
  if (exams?.outcome !== "ok") return [];
  const alerts = [];
  const fresh = exams.exams.filter((c) => c.state === "new");
  if (fresh.length) {
    const said = announceExams(fresh, fresh.every((c) => c.added));
    alerts.push({ ref: `portal-exams|${fresh.map((c) => `${c.code}=${c.portal.date}${c.portal.session ?? ""}`).join(",")}`, ...said, url: "/deadlines" });
  }
  for (const c of exams.exams) {
    if (!c.said || c.state === "new") continue;
    const ref =
      c.state === "moved"
        ? `portal-exam-moved|${c.code}|${c.portal.date}|${c.portal.start ?? c.portal.session ?? ""}`
        : c.state === "differs"
          ? `portal-exam-differs|${c.code}|${c.portal.date}|${c.mine?.due_date.slice(0, 10) ?? ""}`
          : `portal-exam-seat|${c.code}|${c.portal.hall ?? ""}|${c.portal.seat ?? ""}`;
    alerts.push({ ref, ...c.said, url: "/deadlines" });
  }
  return alerts;
}

/** The calendar's push: a new semester's calendar, or the days it changed; and a read that didn't hold together. */
function calendarAlerts(calendar) {
  if (calendar?.outcome === "held") {
    return [{ ref: `portal-calendar-held|${calendar.at.slice(0, 10)}`, title: "The portal's calendar didn't read right", body: `AcadKit kept it out. ${calendar.note ?? ""}`.trim(), url: "/calendar" }];
  }
  if (calendar?.outcome !== "ok" || !calendar.said) return [];
  const cause = calendar.first
    ? `first|${calendar.start}|${calendar.end}`
    : calendar.changes.slice(0, 12).map((c) => `${c.date}=${c.now}`).join(",");
  return [{ ref: `portal-calendar|${cause}`, ...calendar.said, url: "/calendar" }];
}

/** The marks' pushes: what went up since the last read, one per subject, and each mark that differs from mine. */
function marksAlerts(marks) {
  if (marks?.outcome === "held") {
    return [{ ref: `portal-marks-held|${marks.at.slice(0, 10)}`, title: "The portal's marks didn't add up", body: `AcadKit kept them out. ${marks.note ?? ""}`.trim(), url: "/marks" }];
  }
  if (marks?.outcome !== "ok") return [];
  const alerts = [];
  for (const s of marks.subjects) {
    const fresh = s.checks.filter((c) => c.fresh && (c.state === "new" || c.state === "changed"));
    if (fresh.length) {
      const said = announceMarks(s.label, fresh, fresh.every((c) => c.added));
      alerts.push({ ref: `portal-marks|${s.code}|${fresh.map((c) => `${c.key}=${scoreText(c.portal)}`).join(",")}`, ...said, url: "/marks" });
    }
    for (const c of s.checks) {
      if (c.state !== "differs" || !c.said) continue;
      alerts.push({ ref: `portal-mark|${s.code}|${c.key}|${scoreText(c.portal)}|${scoreText(c.mine)}`, ...c.said, url: "/marks" });
    }
  }
  return alerts;
}
