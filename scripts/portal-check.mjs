#!/usr/bin/env node
/**
 * The portal check, started by the launch agent com.acadkit.portalcheck at 13:00, 18:00
 * and every half hour; scripts/lib/portal.mjs decides whether a run is due. It signs in
 * to the student portal in AcadKit's own Chrome profile, reads Attendance Details,
 * checks my marks against it (packages/core/src/portalCheck.ts) and leaves the report
 * for the app and the pushes.
 *
 *   npm run portal:check                   a due check, as the agent runs it
 *   npm run portal:check -- --force        now, whatever the schedule says
 *   npm run portal:check -- --dry-run      read and check now, save nothing, print the report
 *   npm run portal:check -- --mode shadow  as if Settings said so
 *
 * It only reads. It never changes my marks, and in shadow mode it changes nothing in
 * AcadKit at all: the report is all it leaves.
 */
import { mkdir, readdir, readlink, rm, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { buildEffectiveMap, semesterWindow } from "@acadkit/core/calendar";
import { istParts } from "@acadkit/core/dates";
import { checkSubject, describeCheck, heldHours } from "@acadkit/core/portalCheck";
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
  problemsWith,
  PROFILE,
  readAttendance,
  saveJson,
  STATE_DIR,
} from "./lib/portal.mjs";

const STATE_FILE = path.join(STATE_DIR, "portal-check-state.json");
const READINGS_FILE = path.join(STATE_DIR, "portal-readings.json");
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

try {
  const read = await readPortal();
  ({ outcome } = read);
  note = read.note ?? null;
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
  note = String(err?.message ?? err).split("\n")[0].slice(0, 200);
}
log(`${outcome}${note ? `: ${note}` : ""} (${mode})`);

const report = buildReport({ at, mode, outcome, note, subjects, unmatched });
if (dryRun) {
  console.log(JSON.stringify(report, null, 2));
  await releaseLock();
  process.exit(0);
}

const settled = outcome === "ok" || outcome === "other_semester" || outcome === "held";
try {
  if (outcome === "ok" || outcome === "other_semester") await saveJson(READINGS_FILE, readings);
  if (outcome === "ok" && mode === "on") await saveSnapshots(subjects, at);
  await upload(report);
} catch (err) {
  log(`couldn't save: ${err.message}`);
}
await reportJobs({ supabase, pin, ran: { portal: { at: Date.now(), ok: settled, ...(note ? { note: note.slice(0, 140) } : {}) } }, log });
await saveJson(STATE_FILE, afterTry(state, when.slot, settled ? "ok" : outcome, now));
await releaseLock();
process.exit(0);

// ---------- the portal ----------

/** Sign in if needed and read Attendance Details. Only the pages scripts/lib/portal.mjs allows can load. */
async function readPortal() {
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
    return { outcome: "ok", rows: readAttendance(table) };
  } finally {
    await ctx.close();
  }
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

/** Each portal subject AcadKit has, checked against my marks this semester. */
async function checkAll(portalRows, allReadings) {
  const window = semesterWindow(settings);
  const [subjectRows, timetable, attendance] = await Promise.all([
    rows(supabase.from("subjects").select("id,code,name,short_name").eq("device_id", pin)),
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
