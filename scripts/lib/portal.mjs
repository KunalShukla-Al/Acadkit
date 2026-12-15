/**
 * The portal check's rules on the Mac (scripts/portal-check.mjs): which requests
 * the browser may make, reading the attendance table, what a reading must pass
 * before it's trusted, when a check is due, and the report AcadKit reads.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

export const STATE_DIR = path.join(homedir(), "Library", "Application Support", "AcadKit");
export const PROFILE = path.join(homedir(), "Library", "Application Support", "AcadKitBrowser");
export const LOGIN_URL = "https://sp.srmist.edu.in/srmiststudentportal/students/loginManager/youLogin.jsp";

/** The check times, on the Mac's clock (IST). */
export const SLOTS = ["13:00", "18:00"];
/** Tries per check time, and the gap between them, so a failing portal is never hammered. */
export const MAX_TRIES = 3;
export const RETRY_MS = 25 * 60_000;
/** How long to stay away after the portal's firewall turns the browser away. */
export const PAUSE_MS = 24 * 3_600_000;

// ---------- what the browser may load ----------

/** The portal pages the check needs: sign-in, the dashboard and the two reports. */
const PORTAL_PAGES = new Set([
  "/srmiststudentportal/students/loginManager/youLogin.jsp",
  "/srmiststudentportal/slogin",
  "/srmiststudentportal/students/template/HRDSystem.jsp",
  "/srmiststudentportal/students/report/studentProfile.jsp",
  "/srmiststudentportal/students/report/studentAttendanceDetails.jsp",
  "/srmiststudentportal/students/report/studentInternalMarkDetails.jsp",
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
 * subject's check, and the pushes send-reminders makes from it. A push's ref
 * stays the same while its cause does, so each is sent once.
 */
export function buildReport({ at, mode, outcome, note = null, subjects = [], unmatched = [] }) {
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
  return { v: 1, at, mode, outcome, note, subjects, unmatched, alerts };
}
