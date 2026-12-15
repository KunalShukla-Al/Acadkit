#!/usr/bin/env node
/**
 * The portal check, started by the launch agent com.acadkit.portalcheck at 13:00, 18:00
 * and every half hour; scripts/lib/portal.mjs decides whether a run is due. It signs in
 * to the student portal in AcadKit's own Chrome profile, reads Attendance Details, the
 * Academic Calendar and, once a day, Internal Mark Details and the Exam Time Table, and in
 * January, June and July the results. It checks them against mine
 * (packages/core/src/portalCheck.ts, portalMarks.ts, portalCalendar.ts, portalExams.ts,
 * portalResults.ts) and leaves the report for the app and the pushes.
 *
 *   npm run portal:check                   a due check, as the agent runs it
 *   npm run portal:check -- --force        now, the daily pages included, whatever the schedule says
 *   npm run portal:check -- --dry-run      read and check now, save nothing, print the report
 *   npm run portal:check -- --mode shadow  as if Settings said so
 *   npm run portal:check -- --results      read the results too, whatever the month
 *
 * In shadow mode it changes nothing in AcadKit: the report is all it leaves. With the
 * check on, the portal's attendance becomes the snapshot, a mark new on the portal joins
 * mine, a mark the portal gave me follows it, the college's calendar sets the semester's
 * days, each end-sem becomes a deadline, and an archived semester takes its official grades.
 * A mark or deadline I typed is never changed.
 */
import { mkdir, readdir, readlink, rm, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { buildEffectiveMap, semesterWindow } from "@acadkit/core/calendar";
import { istParts } from "@acadkit/core/dates";
import { componentTypeOf } from "@acadkit/core/componentLabel";
import { checkSubject, describeCheck, heldHours } from "@acadkit/core/portalCheck";
import { checkMarks, describeMark, scoreText } from "@acadkit/core/portalMarks";
import { describeCalendar, planCalendar, problemsWithCalendar } from "@acadkit/core/portalCalendar";
import { checkExam, describeExam, examDue, examSource, EXAM_SOURCE } from "@acadkit/core/portalExams";
import { checkResults, describeResult, officialSummary, problemsWithGrades } from "@acadkit/core/portalResults";
import { subjectShort } from "@acadkit/core/subjectShort";
import { reportJobs } from "./lib/jobs.mjs";
import { macClient } from "./lib/mac-client.mjs";
import {
  addReading,
  afterTry,
  allowed,
  buildReport,
  due,
  isFirewallPage,
  latest,
  loadJson,
  LOGIN_URL,
  marksDue,
  marksSeen,
  problemsWith,
  problemsWithExams,
  problemsWithMarks,
  PROFILE,
  readAttendance,
  readCalendarTable,
  readExamTable,
  readGradesTables,
  readMarkComponents,
  readMarkTotals,
  readProvisional,
  resultsMonth,
  saveJson,
  STATE_DIR,
} from "./lib/portal.mjs";

const STATE_FILE = path.join(STATE_DIR, "portal-check-state.json");
const READINGS_FILE = path.join(STATE_DIR, "portal-readings.json");
const MARKS_FILE = path.join(STATE_DIR, "portal-marks.json");
const CALENDAR_FILE = path.join(STATE_DIR, "portal-calendar.json");
const EXAMS_FILE = path.join(STATE_DIR, "portal-exams.json");
const RESULTS_FILE = path.join(STATE_DIR, "portal-results.json");
const LOCK = path.join(STATE_DIR, "portal-check.lock");
const SHOTS = path.join(STATE_DIR, "portal-shots");
const RUN_MS = 3 * 60_000;
const SHOTS_KEPT_MS = 7 * 24 * 3_600_000;

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const option = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
const dryRun = flag("dry-run");

const stamp = () => new Date().toLocaleString("sv-SE").slice(0, 19);
const log = (line) => console.log(`${stamp()} Portal check: ${line}`);

const { VITE_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, STUDY_PIN: pin } = process.env;
if (!url || !key || !/^\d{4}$/.test(pin ?? "")) {
  log("needs VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and STUDY_PIN");
  process.exit(0);
}
const supabase = macClient(url, key);

// Settings → Portal check: off, shadow (report only) or on.
const settings = await rows(supabase.from("settings").select("*").eq("device_id", pin).limit(1)).then((r) => r[0] ?? null);
const mode = option("mode") ?? settings?.portal_check ?? "off";
if (mode !== "shadow" && mode !== "on") process.exit(0);

const state = await loadJson(STATE_FILE, {});
const now = new Date();
const when = due(state, now, { force: flag("force") || dryRun });
// Marks and the exam timetable: once a day. The results too, in the months they come out.
const daily = flag("force") || dryRun || marksDue(state, now);
const withResults = daily && (resultsMonth(now) || flag("results"));
if (!when.go) {
  if (flag("verbose")) log(when.why);
  process.exit(0);
}
if (await profileInUse()) {
  log("AcadKit Browser is open, so the check waits for the next half hour");
  process.exit(0);
}
if (!(await takeLock())) {
  log("another check is running");
  process.exit(0);
}

// A run that hangs is stopped whole. Playwright closes the browser as the process exits.
setTimeout(() => {
  log("took more than 3 minutes; stopped");
  process.exit(1);
}, RUN_MS).unref();

await pruneShots();
const at = now.toISOString();
let outcome = "failed";
let note = null;
let subjects = [];
let unmatched = [];
let rowsRead = [];
let readings = await loadJson(READINGS_FILE, {});
// The last marks read: what the report shows, and each score, to tell what went up since.
const marksKept = await loadJson(MARKS_FILE, {});
let marks = marksKept.section ?? null;
// The last calendar and exam reads, for the report when this run doesn't reach them.
let calendar = await loadJson(CALENDAR_FILE, null);
let exams = await loadJson(EXAMS_FILE, null);
// The last results read, and the semesters it listed: one new since is announced.
const resultsKept = await loadJson(RESULTS_FILE, {});
let results = resultsKept.section ?? null;
let read = null;
let subjectsQuery = null;

try {
  read = await readPortal(daily, withResults);
  ({ outcome } = read);
  note = read.note ?? null;
  // First, so that with the check on the attendance below counts on the college's day orders.
  if (read.calendar) calendar = await settleCalendar(read.calendar);
  if (outcome === "ok") {
    rowsRead = read.rows;
    const problems = problemsWith(rowsRead, latest(readings));
    if (problems.length) {
      outcome = "held";
      note = problems.join("; ");
    } else {
      readings = addReading(readings, rowsRead, at);
      ({ subjects, unmatched } = await checkAll(rowsRead, readings));
      if (!subjects.length) {
        outcome = "other_semester";
        note = "None of the portal's subjects are in AcadKit: it's on another semester.";
      }
    }
  }
} catch (err) {
  outcome = "failed";
  note = firstLine(err);
}
log(`${outcome}${note ? `: ${note}` : ""} (${mode})`);

const marksRead = Boolean(read?.marks);
if (marksRead) {
  try {
    marks = await checkMarksAll(read.marks, marksKept.seen ?? null);
  } catch (err) {
    marks = { at, outcome: "failed", note: firstLine(err), subjects: [], unmatched: [] };
  }
  log(`marks ${marks.outcome}${marks.note ? `: ${marks.note}` : ""}`);
  if (!dryRun && marks.outcome === "ok" && mode === "on") {
    await applyMarks(marks).catch((err) => {
      marks.note = `couldn't add them all: ${firstLine(err)}`;
      log(marks.note);
    });
  }
}

if (read?.exams) {
  try {
    exams = await checkExamsAll(read.exams);
  } catch (err) {
    exams = { at, outcome: "failed", note: firstLine(err), exams: [], unmatched: [] };
  }
  log(`exams ${exams.outcome}${exams.note ? `: ${exams.note}` : ""}`);
  if (!dryRun && exams.outcome === "ok" && mode === "on") {
    await applyExams(exams).catch((err) => {
      exams.note = `couldn't add them all: ${firstLine(err)}`;
      log(exams.note);
    });
  }
}

if (read?.results) {
  let archives = [];
  try {
    [results, archives] = await checkResultsAll(read.results, resultsKept.seen ?? null);
  } catch (err) {
    results = { at, outcome: "failed", note: firstLine(err), semesters: [] };
  }
  log(`results ${results.outcome}${results.note ? `: ${results.note}` : ""}`);
  if (!dryRun && results.outcome === "ok" && mode === "on") {
    await applyResults(results, archives, read.results.grades).catch((err) => {
      results.note = `couldn't update the archive: ${firstLine(err)}`;
      log(results.note);
    });
  }
}

const report = buildReport({ at, mode, outcome, note, subjects, unmatched, marks, calendar, exams, results });
if (dryRun) {
  console.log(JSON.stringify(report, null, 2));
  await releaseLock();
  process.exit(0);
}

const settled = outcome === "ok" || outcome === "other_semester" || outcome === "held";
try {
  if (outcome === "ok" || outcome === "other_semester") await saveJson(READINGS_FILE, readings);
  if (outcome === "ok" && mode === "on") await saveSnapshots(subjects, at);
  if (marksRead) {
    const settledMarks = marks.outcome === "ok" || marks.outcome === "other_semester";
    await saveJson(MARKS_FILE, { section: marks, seen: settledMarks ? marksSeen(read.marks.subjects) : (marksKept.seen ?? null) });
  }
  if (read?.calendar) await saveJson(CALENDAR_FILE, calendar);
  if (read?.exams) await saveJson(EXAMS_FILE, exams);
  if (read?.results) {
    const seen = results.outcome === "ok" ? read.results.grades.semesters.map((s) => s.semester) : (resultsKept.seen ?? null);
    await saveJson(RESULTS_FILE, { section: results, seen });
  }
  await upload(report);
} catch (err) {
  log(`couldn't save: ${err.message}`);
}
await reportJobs({ supabase, pin, ran: { portal: { at: Date.now(), ok: settled, ...(note ? { note: note.slice(0, 140) } : {}) } }, log });
const marksSettled = marksRead && marks.outcome !== "failed";
await saveJson(STATE_FILE, { ...afterTry(state, when.slot, settled ? "ok" : outcome, now), ...(marksSettled ? { marksAt: at } : {}) });
await releaseLock();
process.exit(0);

// ---------- the portal ----------

/**
 * Sign in if needed and read Attendance Details and the calendar, and the daily pages when
 * asked. Only the pages scripts/lib/portal.mjs allows can load.
 */
async function readPortal(daily, withResults) {
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    channel: "chrome",
    headless: false,
    viewport: { width: 1280, height: 900 },
    // Out of sight rather than headless: the portal's firewall turns headless Chrome away.
    args: ["--window-position=-3000,-3000", "--no-first-run", "--no-default-browser-check"],
    // The real Keychain, so the cookies my own sign-in saved still open.
    ignoreDefaultArgs: ["--use-mock-keychain"],
  });
  await ctx.route("**/*", (route) => {
    const request = route.request();
    if (allowed(request.url(), request.resourceType())) return route.continue();
    const { host, pathname } = new URL(request.url());
    log(`blocked ${request.method()} ${host}${pathname}`);
    return route.abort("blockedbyclient");
  });
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.goto(LOGIN_URL, { waitUntil: "networkidle", timeout: 45_000 });
    if (isFirewallPage(await page.content())) return { outcome: "blocked" };

    if (await page.locator("#g_id_onload").count()) {
      const signedIn = await signIn(ctx, page);
      if (signedIn !== true) return signedIn;
    }
    if (isFirewallPage(await page.content())) return { outcome: "blocked" };

    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/students/report/studentAttendanceDetails.jsp"), { timeout: 30_000 }),
      page.getByText("Attendance Details", { exact: true }).first().click(),
    ]);
    if (isFirewallPage(await response.text())) return { outcome: "blocked" };
    if (!response.ok()) throw new Error(`Attendance Details answered ${response.status()}`);
    await page.waitForLoadState("networkidle");

    const table = await page.evaluate(() => {
      const found = [...document.querySelectorAll("table")].find((t) => /max\.?\s*hours/i.test(t.innerText) && /absent/i.test(t.innerText));
      if (!found) return null;
      return {
        headers: [...found.querySelectorAll("th")].map((th) => th.innerText.trim()),
        rows: [...found.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((td) => td.innerText.trim())),
      };
    });
    if (!table) {
      await shot(page, "no-table");
      throw new Error("couldn't find the attendance table");
    }
    const attendance = readAttendance(table);
    // A page after attendance that fails leaves the attendance read standing.
    const calendarRead = await readCalendar(page).catch((err) => ({ error: firstLine(err) }));
    const marksRead = daily ? await readMarks(page).then((list) => ({ subjects: list }), (err) => ({ error: firstLine(err) })) : null;
    const examsRead = daily ? await readExams(page).then((list) => ({ exams: list }), (err) => ({ error: firstLine(err) })) : null;
    const resultsRead = withResults ? await readResults(page).catch((err) => ({ error: firstLine(err) })) : null;
    return { outcome: "ok", rows: attendance, marks: marksRead, calendar: calendarRead, exams: examsRead, results: resultsRead };
  } finally {
    await ctx.close();
  }
}

/**
 * The Academic Calendar, in the college's FET template (Faculty of Engineering and
 * Technology). SAID's, the School of Architecture and Interior Design's, differs on a few
 * days and runs later.
 */
async function readCalendar(page) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/students/report/AcademicCalenderDetailsInner.jsp"), { timeout: 30_000 }),
    page.getByText("Academic Calender/Planner", { exact: true }).first().click(),
  ]);
  if (isFirewallPage(await response.text())) throw new Error("the portal's firewall turned the calendar away");
  if (!response.ok()) throw new Error(`the Academic Calendar answered ${response.status()}`);
  await page.waitForLoadState("networkidle");

  const options = await page.$$eval("#selTemplate option", (list) =>
    list.map((o) => ({ value: o.value, text: o.textContent.trim(), selected: o.selected }))
  );
  const fet = options.find((o) => /\bFET\b/i.test(o.text));
  if (!fet) throw new Error(`the calendar has no FET template: ${options.map((o) => o.text).join(", ") || "none"}`);
  if (!fet.selected) {
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/students/report/AcademicCalenderDetailsInner.jsp"), { timeout: 30_000 }),
      page.selectOption("#selTemplate", fet.value),
    ]);
    await page.waitForLoadState("networkidle");
  }

  const table = await page.evaluate(() => {
    const found = [...document.querySelectorAll("table")].find((t) => /day\s*order/i.test(t.innerText) && /remarks/i.test(t.innerText));
    if (!found) return null;
    return {
      headers: [...found.querySelectorAll("th")].map((th) => th.innerText.trim()),
      rows: [...found.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((td) => td.innerText.trim())),
    };
  });
  if (!table) {
    await shot(page, "no-calendar");
    throw new Error("couldn't find the calendar table");
  }
  return { template: fet.text, days: readCalendarTable(table) };
}

/** Internal Mark Details: each subject's total, then its components from its own View Details button. */
async function readMarks(page) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/students/report/studentInternalMarkDetails.jsp"), { timeout: 30_000 }),
    page.getByText("Internal Mark Details", { exact: true }).first().click(),
  ]);
  if (isFirewallPage(await response.text())) throw new Error("the portal's firewall turned the marks page away");
  if (!response.ok()) throw new Error(`Internal Mark Details answered ${response.status()}`);
  await page.waitForLoadState("networkidle");

  const table = await page.evaluate(() => {
    const found = [...document.querySelectorAll("table")].find((t) => /mark\s*\/\s*max/i.test(t.innerText) && /code/i.test(t.innerText));
    if (!found) return null;
    return {
      headers: [...found.querySelectorAll("th")].map((th) => th.innerText.trim()),
      rows: [...found.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((td) => td.innerText.trim())),
    };
  });
  if (!table) {
    await shot(page, "no-marks-table");
    throw new Error("couldn't find the marks table");
  }
  const totals = readMarkTotals(table);
  const buttons = page.locator('button[onclick^="funViewComponentWiseMarks"]');
  const count = await buttons.count();
  if (count !== totals.length) throw new Error(`the marks table has ${totals.length} subjects and ${count} View Details buttons`);

  const subjects = [];
  for (let i = 0; i < count; i++) {
    const button = buttons.nth(i);
    // funViewComponentWiseMarks('<id>', '<code>', '<name>', <status>)
    const code = (await button.getAttribute("onclick"))?.match(/'[^']*'\s*,\s*'([^']+)'/)?.[1]?.trim().toUpperCase();
    const total = totals.find((t) => t.code === code);
    if (!total) throw new Error(`a View Details button names ${code ?? "no subject"}, which the marks table doesn't list`);
    const [inner] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/students/report/studentInternalMarkDetailsInner.jsp"), { timeout: 20_000 }),
      // The portal's own button, clicked in the page: the last subject's dialog may still cover it.
      button.evaluate((el) => el.click()),
    ]);
    const html = await inner.text();
    if (isFirewallPage(html)) throw new Error("the portal's firewall turned a subject's marks away");
    const details = await page.evaluate((text) => {
      const doc = new DOMParser().parseFromString(text, "text/html");
      const found = [...doc.querySelectorAll("table")].find((t) => /component/i.test(t.textContent));
      const cell = (el) => el.textContent.replace(/\s+/g, " ").trim();
      return found
        ? { headers: [...found.querySelectorAll("th")].map(cell), rows: [...found.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map(cell)) }
        : null;
    }, html);
    subjects.push({ ...total, components: readMarkComponents(details) });
  }
  return subjects;
}

/** The Exam Time Table: every exam the portal lists, mine or not. No table and a "no record" note: none yet. */
async function readExams(page) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/students/transaction/StudentExamTimeTable.jsp"), { timeout: 30_000 }),
    page.getByText("Exam Time Table", { exact: true }).first().click(),
  ]);
  if (isFirewallPage(await response.text())) throw new Error("the portal's firewall turned the exam timetable away");
  if (!response.ok()) throw new Error(`the Exam Time Table answered ${response.status()}`);
  await page.waitForLoadState("networkidle");

  const found = await page.evaluate(() => {
    const table = [...document.querySelectorAll("table")].find((t) => /subject\s*code/i.test(t.innerText) && /session/i.test(t.innerText));
    if (!table) return { table: null, empty: /no\s+(record|data|exam)|not\s+found/i.test(document.body.innerText) };
    return {
      table: {
        headers: [...table.querySelectorAll("th")].map((th) => th.innerText.trim()),
        rows: [...table.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((td) => td.innerText.trim())),
      },
    };
  });
  if (!found.table) {
    if (found.empty) return [];
    await shot(page, "no-exam-table");
    throw new Error("couldn't find the exam timetable");
  }
  return readExamTable(found.table);
}

/** Every table on the page, as cell text. */
function pageTables(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("table")].map((t) => ({
      headers: [...t.querySelectorAll("th")].map((th) => th.innerText.replace(/\s+/g, " ").trim()),
      rows: [...t.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((td) => td.innerText.replace(/\s+/g, " ").trim())),
    }))
  );
}

/** Opens a report from the menu and returns its tables. */
async function openReport(page, name, file) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(file), { timeout: 30_000 }),
    page.getByText(name, { exact: true }).first().click(),
  ]);
  if (isFirewallPage(await response.text())) throw new Error(`the portal's firewall turned ${name} away`);
  if (!response.ok()) throw new Error(`${name} answered ${response.status()}`);
  await page.waitForLoadState("networkidle");
  return pageTables(page);
}

/** Grade / Mark & Credit, then Examination Results, the provisional page. */
async function readResults(page) {
  const grades = readGradesTables(await openReport(page, "Grade / Mark & Credit", "/students/report/studentMarksCredits.jsp"));
  const provisional = readProvisional(await openReport(page, "Examination Results", "/students/transaction/onlineResult.jsp"));
  return { grades, provisional };
}

/**
 * Google's account chooser, my college account picked. Anything more (a password, a
 * code, "verify it's you") is mine to do, so the check stops and asks me.
 */
async function signIn(ctx, page) {
  const button = page.frameLocator('iframe[src*="gsi/button"]').locator('[role="button"]').first();
  const [popup] = await Promise.all([ctx.waitForEvent("page", { timeout: 20_000 }), button.click({ timeout: 20_000 })]);
  await popup.waitForLoadState("domcontentloaded");
  const account = popup.getByText(/@srmist\.edu\.in\b/i).first();
  const seen = await Promise.race([
    account.waitFor({ timeout: 15_000 }).then(() => "chooser"),
    popup.locator('input[type="password"], input[type="email"]').first().waitFor({ timeout: 15_000 }).then(() => "sign-in"),
  ]).catch(() => "nothing");
  if (seen !== "chooser") {
    await shot(popup, "google");
    return { outcome: "signed_out", note: "Google wants a sign-in" };
  }
  await account.click();
  const reached = await page.waitForURL(/\/students\/template\/HRDSystem\.jsp/, { timeout: 30_000 }).then(
    () => true,
    () => false
  );
  if (reached) return true;
  if (!popup.isClosed()) await shot(popup, "google-after");
  return { outcome: "signed_out", note: "Google asked for more than the account" };
}

// ---------- AcadKit ----------

/** AcadKit's subjects, fetched once a run. */
function acadkitSubjects() {
  subjectsQuery ??= rows(supabase.from("subjects").select("id,code,name,short_name").eq("device_id", pin));
  return subjectsQuery;
}

/** Each portal subject AcadKit has, checked against my marks this semester. */
async function checkAll(portalRows, allReadings) {
  const window = semesterWindow(settings);
  const [subjectRows, timetable, attendance] = await Promise.all([
    acadkitSubjects(),
    rows(supabase.from("timetable_slots").select("subject_id,day_order,start_time,end_time").eq("device_id", pin)),
    rows(
      supabase
        .from("attendance")
        .select("subject_id,date,start_time,end_time,status")
        .eq("device_id", pin)
        .gte("date", window.start)
        .limit(10_000)
    ),
  ]);
  const dayOrders = buildEffectiveMap(settings?.declared_holidays ?? [], window);
  const istNow = istParts(at);
  const byCode = new Map(subjectRows.map((s) => [String(s.code).trim().toUpperCase(), s]));
  const subjects = [];
  const unmatched = [];
  for (const r of portalRows) {
    const subject = byCode.get(r.code);
    if (!subject) {
      unmatched.push(r.code);
      continue;
    }
    const hours = heldHours({
      subjectId: subject.id,
      timetable,
      dayOrders,
      attendance,
      from: window.start,
      now: istNow,
      // As the app counts it: a held class with no mark was attended (src/lib/autoMark.ts).
      assumePresent: true,
    });
    const check = checkSubject(hours, (allReadings[r.code] ?? []).filter((x) => istParts(x.at).date >= window.start));
    const label = subjectShort(subject);
    subjects.push({
      code: r.code,
      id: subject.id,
      label,
      reading: { conducted: r.conducted, absent: r.absent, percentage: r.percentage },
      check,
      said: check ? describeCheck(label, check) : null,
    });
  }
  return { subjects, unmatched };
}

/**
 * The college's calendar against AcadKit's: what it would change, applied with the check
 * on. A calendar whose class days are all behind me is last semester's.
 */
async function settleCalendar(read) {
  if (read.error) return { at, outcome: "failed", note: read.error };
  const problems = problemsWithCalendar(read.days);
  if (problems.length) return { at, outcome: "held", note: problems.join("; "), template: read.template };
  const today = istParts(at).date;
  const window = semesterWindow(settings);
  const lastClass = read.days.filter((d) => d.working && d.dayOrder != null).at(-1).date;
  if (lastClass < today || lastClass < window.start) {
    return { at, outcome: "other_semester", note: "The portal's calendar is still last semester's.", template: read.template };
  }
  const declared = settings?.declared_holidays ?? [];
  const plan = planCalendar({
    days: read.days,
    template: read.template,
    readAt: at,
    // Semester 4 is my second year.
    year: Math.ceil((settings?.semester ?? 1) / 2),
    today,
    window,
    declared,
  });
  let applied = false;
  if (mode === "on" && !dryRun && changesAnything(plan)) {
    const update = {
      calendar: plan.calendar,
      sem_start: plan.start,
      sem_end: plan.end,
      declared_holidays: declared.filter((h) => !plan.absorbed.includes(h)),
    };
    const { error } = await supabase.from("settings").update(update).eq("device_id", pin);
    if (error) return { at, outcome: "failed", note: `couldn't save the calendar: ${error.message}`, template: read.template };
    if (settings) Object.assign(settings, update);
    applied = true;
  }
  const holidays = Object.keys(plan.calendar.holidays).filter((d) => d >= plan.start && d <= plan.end).length;
  return {
    at,
    outcome: "ok",
    note: null,
    template: plan.calendar.template,
    start: plan.start,
    end: plan.end,
    endNamed: plan.endNamed,
    holidays,
    first: plan.first,
    changes: plan.changes,
    earlier: plan.earlier,
    absorbed: plan.absorbed.map((h) => h.date),
    applied,
    said: describeCalendar(plan, applied),
  };
}

/** Whether following the plan would change what AcadKit keeps. Stored JSON comes back in its own key order. */
function changesAnything(plan) {
  const kept = settings?.calendar;
  const sorted = (o) => JSON.stringify(Object.entries(o ?? {}).sort(([a], [b]) => a.localeCompare(b)));
  const same =
    kept?.template === plan.calendar.template &&
    sorted(kept.days) === sorted(plan.calendar.days) &&
    sorted(kept.holidays) === sorted(plan.calendar.holidays);
  return !same || settings?.sem_start !== plan.start || settings?.sem_end !== plan.end || plan.absorbed.length > 0;
}

/**
 * The marks read this run against mine. `seen` is each score at the last read: a mark
 * that differs from it went up since. The first read only sets that baseline.
 */
async function checkMarksAll(read, seen) {
  if (read.error) return { at, outcome: "failed", note: read.error, subjects: [], unmatched: [] };
  const problems = problemsWithMarks(read.subjects);
  if (problems.length) return { at, outcome: "held", note: problems.join("; "), subjects: [], unmatched: [] };
  const [subjectRows, markRows] = await Promise.all([
    acadkitSubjects(),
    rows(supabase.from("marks").select("id,subject_id,label,marks_obtained,max_marks,is_external,source").eq("device_id", pin).limit(10_000)),
  ]);
  const byCode = new Map(subjectRows.map((s) => [String(s.code).trim().toUpperCase(), s]));
  const subjects = [];
  const unmatched = [];
  for (const r of read.subjects) {
    const subject = byCode.get(r.code);
    if (!subject) {
      unmatched.push(r.code);
      continue;
    }
    const label = subjectShort(subject);
    const checks = checkMarks(r.components, markRows.filter((m) => m.subject_id === subject.id)).map((c) => ({
      ...c,
      fresh: seen !== null && seen[`${r.code}|${c.key}`] !== scoreText(c.portal),
      said: describeMark(label, c),
    }));
    subjects.push({ code: r.code, id: subject.id, label, total: r.total, checks });
  }
  const elsewhere = read.subjects.length > 0 && subjects.length === 0;
  return {
    at,
    outcome: elsewhere ? "other_semester" : "ok",
    note: elsewhere ? "None of the portal's subjects are in AcadKit: it's on another semester." : null,
    subjects,
    unmatched,
  };
}

/** Each exam on the portal for a subject of mine against my deadlines. None of mine among them: another semester's. */
async function checkExamsAll(read) {
  if (read.error) return { at, outcome: "failed", note: read.error, exams: [], unmatched: [] };
  const problems = problemsWithExams(read.exams);
  if (problems.length) return { at, outcome: "held", note: problems.join("; "), exams: [], unmatched: [] };
  const [subjectRows, deadlineRows] = await Promise.all([
    acadkitSubjects(),
    rows(supabase.from("deadlines").select("id,subject_id,title,type,due_date,source").eq("device_id", pin).limit(10_000)),
  ]);
  const byCode = new Map(subjectRows.map((s) => [String(s.code).trim().toUpperCase(), s]));
  const exams = [];
  const unmatched = [];
  for (const e of read.exams) {
    const subject = byCode.get(e.code);
    if (!subject) {
      unmatched.push(e.code);
      continue;
    }
    const portal = { code: e.code, date: e.date, session: e.session, start: e.start, end: e.end, hall: e.hall, seat: e.seat };
    const c = checkExam(e.code, portal, deadlineRows.filter((d) => d.subject_id === subject.id));
    const label = subjectShort(subject);
    exams.push({ ...c, id: subject.id, label, said: describeExam(label, c) });
  }
  const elsewhere = read.exams.length > 0 && exams.length === 0;
  return {
    at,
    outcome: elsewhere ? "other_semester" : "ok",
    note: elsewhere ? "None of the portal's exams are for AcadKit's subjects: it's another semester's timetable." : null,
    exams,
    unmatched,
  };
}

/**
 * Each semester's official grades against my archive of it, and the archives read, which
 * stay out of the report. `seen`: the semesters the last read listed.
 */
async function checkResultsAll(read, seen) {
  if (read.error) return [{ at, outcome: "failed", note: read.error, semesters: [] }, []];
  const problems = problemsWithGrades(read.grades);
  if (problems.length) return [{ at, outcome: "held", note: problems.join("; "), semesters: [] }, []];
  const archives = await rows(supabase.from("semester_archives").select("id,label,sgpa,summary").eq("device_id", pin));
  const semesters = checkResults(read.grades, archives, seen).map((r) => ({ ...r, said: describeResult(r) }));
  // Never the name or register number the provisional page shows.
  const provisional = { held: read.provisional.held, out: read.provisional.out, courses: read.provisional.courses };
  return [{ at, outcome: "ok", note: null, semesters, cgpa: read.grades.cgpa, credits: read.grades.credits, provisional }, archives];
}

/** With the check on, an archived semester takes the official grades and SGPA. */
async function applyResults(section, archives, grades) {
  for (const r of section.semesters) {
    if (r.state !== "differs" || !r.archive) continue;
    const archive = archives.find((a) => a.id === r.archive.id);
    const semester = grades.semesters.find((s) => s.semester === r.semester);
    const { error } = await supabase
      .from("semester_archives")
      .update({ summary: officialSummary(archive.summary, semester), ...(r.sgpa != null ? { sgpa: r.sgpa } : {}) })
      .eq("id", r.archive.id);
    if (error) throw new Error(`Semester ${r.semester}: ${error.message}`);
    r.applied = true;
    r.said = describeResult(r, true);
  }
}

/** With the check on, each end-sem new on the portal becomes a deadline, and one the portal gave me follows it. One I typed is never changed. */
async function applyExams(section) {
  for (const c of section.exams) {
    if (c.state === "new") {
      const { error } = await supabase.from("deadlines").insert({
        device_id: pin,
        subject_id: c.id,
        title: "End Sem",
        type: "exam",
        due_date: examDue(c.portal),
        status: "pending",
        priority: "high",
        source: examSource(c.portal),
      });
      if (error) throw new Error(`${c.label}: ${error.message}`);
    } else if (c.mine?.fromPortal && (c.state === "moved" || c.seats)) {
      const { error } = await supabase
        .from("deadlines")
        .update({ due_date: examDue(c.portal), source: examSource(c.portal) })
        .eq("id", c.mine.id)
        .like("source", `${EXAM_SOURCE}%`);
      if (error) throw new Error(`${c.label}: ${error.message}`);
    } else {
      continue;
    }
    c.added = true;
    c.said = describeExam(c.label, c, true);
  }
}

/** With the check on, a mark new on the portal joins mine, and a mark the portal gave me follows it. */
async function applyMarks(section) {
  for (const s of section.subjects) {
    for (const c of s.checks) {
      if (c.state === "new") {
        const { error } = await supabase.from("marks").insert({
          device_id: pin,
          subject_id: s.id,
          component_type: componentTypeOf(c.label),
          label: c.label,
          marks_obtained: c.portal.obtained,
          max_marks: c.portal.max,
          is_external: false,
          source: "portal",
        });
        if (error) throw new Error(`${s.label} ${c.label}: ${error.message}`);
      } else if (c.state === "changed") {
        // Only a portal mark: one I typed is never written over.
        const { error } = await supabase
          .from("marks")
          .update({ marks_obtained: c.portal.obtained, max_marks: c.portal.max })
          .eq("id", c.mine.id)
          .eq("source", "portal");
        if (error) throw new Error(`${s.label} ${c.label}: ${error.message}`);
      } else {
        continue;
      }
      c.added = true;
      c.said = describeMark(s.label, c, true);
    }
  }
}

/** With the check on, the portal's numbers become AcadKit's snapshots, as a pasted page's do. */
async function saveSnapshots(subjects, at) {
  const snapshots = subjects.map((s) => ({
    device_id: pin,
    subject_code: s.code,
    conducted: s.reading.conducted,
    absent: s.reading.absent,
    percentage: s.reading.percentage,
    as_of: istParts(at).date,
    synced_at: at,
  }));
  if (!snapshots.length) return;
  const { error } = await supabase.from("portal_snapshots").upsert(snapshots, { onConflict: "device_id,subject_code" });
  if (error) throw new Error(`snapshots: ${error.message}`);
  const history = await supabase.from("portal_snapshot_history").insert(snapshots.map((s) => ({ ...s, source: "mac" })));
  if (history.error) throw new Error(`snapshot history: ${history.error.message}`);
}

async function upload(report) {
  const { error } = await supabase.storage
    .from("study-files")
    .upload(`${pin}/portal-check.json`, JSON.stringify(report), { contentType: "application/json", upsert: true, cacheControl: "0" });
  if (error) throw new Error(`the report: ${error.message}`);
}

function firstLine(err) {
  return String(err?.message ?? err).split("\n")[0].slice(0, 200);
}

async function rows(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// ---------- the Mac ----------

/** Whether a Chrome has AcadKit's profile open: Chrome's lock names its process. */
async function profileInUse() {
  const target = await readlink(path.join(PROFILE, "SingletonLock")).catch(() => null);
  const pid = Number(target?.split("-").pop());
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** One check at a time. A lock left by a run that died goes stale after 10 minutes. */
async function takeLock() {
  try {
    await mkdir(LOCK);
    return true;
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
    const age = Date.now() - (await stat(LOCK).then((s) => s.mtimeMs, () => 0));
    if (age < 10 * 60_000) return false;
    await rm(LOCK, { recursive: true, force: true });
    return takeLock();
  }
}

function releaseLock() {
  return rm(LOCK, { recursive: true, force: true });
}

/** A picture of what went wrong, kept on this Mac for a week. */
async function shot(page, name) {
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${stamp().replace(/[: ]/g, "-")}-${name}.png`) }).catch(() => {});
}

async function pruneShots() {
  const names = await readdir(SHOTS).catch(() => []);
  for (const name of names) {
    const file = path.join(SHOTS, name);
    const { mtimeMs } = await stat(file);
    if (Date.now() - mtimeMs > SHOTS_KEPT_MS) await rm(file, { force: true });
  }
}
