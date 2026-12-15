/**
 * Google Classroom's notification emails, read for scripts/classroom.mjs. The subject line names
 * the post: New assignment: "Lab 3 record". The body names the class after "Notification
 * settings", then the post, with "Due Jan 15, 11:59 PM" for work that has a due date. A new
 * assignment or question with one becomes a deadline suggestion, and so does a test an
 * announcement names with its date ("CT-1 on 25 Jan").
 */
import { subjectShort } from "../../packages/core/src/subjectShort.ts";
import { deadlineKey } from "./suggestions.mjs";

/** Where a Classroom suggestion came from; the weekly scan never withdraws these. */
export const CLASSROOM_SOURCE = "Classroom email";

const KIND = /^New (assignment|question|material|announcement)\s*:\s*["“](.*)["”]\s*$/i;
const CODE = /(?<![A-Za-z0-9])(\d{2}[A-Z]{3}\d{3}[A-Z])(?![A-Za-z0-9])/;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAY = String.raw`(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?`;
const DAY = 86_400_000;

const pad = (n) => String(n).padStart(2, "0");
const month = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());

/** An instant's date in India: [year, month 0–11, day]. */
function istDate(at) {
  const [y, m, d] = new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).split("-").map(Number);
  return [y, m - 1, d];
}

/**
 * The first "Due …" in the body that reads as a date, as an IST instant, and the words it came
 * from. A date with no year is the next one on or after the email, give or take two months; one
 * with no time is due at 11:59 PM, as Classroom means it.
 */
export function dueOf(body, sentAt) {
  const [sy, sm, sd] = istDate(sentAt);
  for (const m of body.matchAll(/\bDue:?\s+/gi)) {
    const rest = body.slice(m.index + m[0].length, m.index + m[0].length + 60);
    let date = null;
    let used = 0;
    const relative = /^(today|tomorrow)\b/i.exec(rest);
    const monthFirst = new RegExp(String.raw`^${WEEKDAY}([a-z]{3,9})\.?\s+(\d{1,2})\b(?:,?\s+(\d{4}))?`, "i").exec(rest);
    const dayFirst = new RegExp(String.raw`^${WEEKDAY}(\d{1,2})\s+([a-z]{3,9})\.?(?:,?\s+(\d{4}))?`, "i").exec(rest);
    if (relative) {
      const day = new Date(Date.UTC(sy, sm, sd + (relative[1].toLowerCase() === "tomorrow" ? 1 : 0)));
      date = [day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()];
      used = relative[0].length;
    } else if (monthFirst && month(monthFirst[1]) >= 0) {
      date = [monthFirst[3] ? Number(monthFirst[3]) : null, month(monthFirst[1]), Number(monthFirst[2])];
      used = monthFirst[0].length;
    } else if (dayFirst && month(dayFirst[2]) >= 0) {
      date = [dayFirst[3] ? Number(dayFirst[3]) : null, month(dayFirst[2]), Number(dayFirst[1])];
      used = dayFirst[0].length;
    }
    if (!date || date[2] < 1 || date[2] > 31) continue;
    if (date[0] == null) date[0] = Date.UTC(sy, date[1], date[2]) < Date.UTC(sy, sm, sd) - 60 * DAY ? sy + 1 : sy;

    let [hh, mi] = [23, 59];
    const clock = /^,?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?/i.exec(rest.slice(used)) ?? /^,?\s+(?:at\s+)?(\d{1,2}):(\d{2})\b/.exec(rest.slice(used));
    if (clock) {
      const h = Number(clock[1]);
      hh = clock[3] ? (h % 12) + (clock[3].toLowerCase() === "p" ? 12 : 0) : h;
      mi = Number(clock[2] ?? 0);
      used += clock[0].length;
    }
    if (hh > 23 || mi > 59) continue;
    return { due: `${date[0]}-${pad(date[1] + 1)}-${pad(date[2])}T${pad(hh)}:${pad(mi)}:00+05:30`, said: `Due ${rest.slice(0, used).trim()}` };
  }
  return null;
}

/** The tests a class announces, by the names SRM gives them: Cycle Test 1, CT-1, FT-II, Quiz 2, Model exam. */
const TEST = new RegExp(
  String.raw`\b(?:((?:cycle|class|unit|surprise|formative|model|mid[-\s]?term|internal)\s*(?:test|exam|assessment)|quiz|viva(?:\s*voce)?)|(CT|FT|FA)(?=\s*[-–]?\s*(?:[1-4]|IV|I{1,3})\b))(?:\s*[-–]?\s*([1-4]|IV|I{1,3})\b)?`,
  "gi"
);
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "CT-1", "FT-II", "Cycle test 1", "Quiz": how a test is named in a suggestion. */
function testLabel(words, abbr, number) {
  if (abbr) return `${abbr.toUpperCase()}-${number.toUpperCase()}`;
  const name = words.replace(/\s+/g, " ").toLowerCase();
  return `${name[0].toUpperCase()}${name.slice(1)}${number ? ` ${number.toUpperCase()}` : ""}`;
}

/**
 * The first date in some text, as [year or null, month 0–11, day] with where it ends: "25 Jan",
 * "January 25th", "25/01", "25.01.2027", "tomorrow", "on Monday". A bare weekday or relative day
 * counts from the email's day; "10.10 am" is a time, not a date.
 */
function dateIn(text, [sy, sm, sd]) {
  const found = [];
  const at = (re, read) => {
    const m = re.exec(text);
    if (m) {
      const date = read(m);
      if (date) found.push({ index: m.index, end: m.index + m[0].length, date });
    }
  };
  const shift = (days) => {
    const d = new Date(Date.UTC(sy, sm, sd + days));
    return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
  };
  at(/\b(today|tomorrow)\b/i, (m) => shift(m[1].toLowerCase() === "tomorrow" ? 1 : 0));
  at(/\b(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)\b/i, (m) => {
    const want = WEEKDAYS.findIndex((w) => w.startsWith(m[1].toLowerCase().slice(0, 3)));
    const today = new Date(Date.UTC(sy, sm, sd)).getUTCDay();
    return shift(((want - today + 7) % 7) || 7);
  });
  at(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})\.?(?:,?\s*(\d{4}))?/i, (m) => (month(m[2]) >= 0 ? [m[3] ? Number(m[3]) : null, month(m[2]), Number(m[1])] : null));
  at(/\b([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s*(\d{4}))?/i, (m) => (month(m[1]) >= 0 ? [m[3] ? Number(m[3]) : null, month(m[1]), Number(m[2])] : null));
  at(/\b(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?|[.-](\d{1,2})[.-](\d{2,4}))\b(?!\s*(?:[ap]\.?m|hrs))/i, (m) => {
    const [mo, yr] = m[2] ? [m[2], m[3]] : [m[4], m[5]];
    const year = yr ? (yr.length === 2 ? 2000 + Number(yr) : Number(yr)) : null;
    return [year, Number(mo) - 1, Number(m[1])];
  });
  const first = found.filter(({ date: [, mo, d] }) => mo >= 0 && mo <= 11 && d >= 1 && d <= 31).sort((a, b) => a.index - b.index)[0];
  return first ?? null;
}

/**
 * A test an announcement names with its date: its label, when it starts (9:30 AM unless a time
 * is given) and the words it came from. Only a test still ahead of the email counts.
 */
export function testOf(body, sentAt) {
  const sent = istDate(sentAt);
  for (const m of body.matchAll(TEST)) {
    const after = body.slice(m.index + m[0].length, m.index + m[0].length + 160);
    const found = dateIn(after, sent);
    if (!found) continue;
    // "CT-1 marks on 20 Jan" dates the marks, not the test.
    if (/\b(marks?|results?|answer\s*(?:sheets?|scripts?|keys?)|scores?|grades?|evaluat\w*|corrected)\b/i.test(after.slice(0, found.index))) continue;
    const date = found.date;
    if (date[0] == null) date[0] = Date.UTC(sent[0], date[1], date[2]) < Date.UTC(sent[0], sent[1], sent[2]) - 60 * DAY ? sent[0] + 1 : sent[0];
    if (Date.UTC(date[0], date[1], date[2]) < Date.UTC(sent[0], sent[1], sent[2])) continue;

    let [hh, mi] = [9, 30];
    const clock = /\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])(?:m\b|\.m\.?)/i.exec(after.slice(0, found.end + 40));
    if (clock) {
      const h = Number(clock[1]);
      [hh, mi] = [(h % 12) + (clock[3].toLowerCase() === "p" ? 12 : 0), Number(clock[2] ?? 0)];
    }
    if (hh > 23 || mi > 59) continue;
    const said = `${m[0]}${after.slice(0, Math.max(found.end, clock ? clock.index + clock[0].length : 0))}`.replace(/\s+/g, " ").trim();
    return {
      label: testLabel(m[1] ?? "", m[2], m[3] ?? ""),
      due: `${date[0]}-${pad(date[1] + 1)}-${pad(date[2])}T${pad(hh)}:${pad(mi)}:00+05:30`,
      said: said.slice(0, 160),
    };
  }
  return null;
}

/**
 * A class's course code: one in its name, else the one subject of mine whose short name or name
 * the class name holds, else one in the body.
 */
export function codeOf(className, body, subjects) {
  const named = CODE.exec(className ?? "");
  if (named) return named[1];
  const words = ` ${(className ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const held = subjects.filter((s) =>
    [subjectShort(s), s.name].some((n) => {
      const w = n.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      return w.length >= 2 && words.includes(` ${w} `);
    })
  );
  if (held.length === 1) return held[0].code;
  return CODE.exec(body)?.[1] ?? null;
}

/**
 * The post's own page in Classroom, from the email's links: a classroom.google.com link to a
 * class (/c/…), found as it is or inside a redirect, with its tracking query dropped.
 */
export function postLink(links = []) {
  const found = [];
  for (const raw of links) {
    let text = raw;
    try {
      text = decodeURIComponent(raw);
    } catch {
      // a malformed escape: read the link as written
    }
    for (const m of text.matchAll(/https:\/\/classroom\.google\.com\/[^\s"'<>&?#]*/g)) found.push(m[0]);
  }
  return found.find((u) => /\/c\/[^/]+\/./.test(u)) ?? found.find((u) => /\/c\//.test(u)) ?? null;
}

/**
 * One Classroom email: its kind (assignment, question, material, announcement, or other for a
 * subject line Classroom hasn't been seen to send), title, class, course code and due date.
 */
export function readClassroom({ subject, at, body, messageId, links }, subjects, now) {
  const named = KIND.exec(subject);
  const kind = named ? named[1].toLowerCase() : "other";
  const title = named ? named[2].trim() : subject;
  const head = named && new RegExp(String.raw`Notification settings\s+(.+?)\s+New ${kind}\b`, "i").exec(body);
  const className = head ? head[1].trim().slice(0, 120) : null;
  const due = kind === "assignment" || kind === "question" ? dueOf(body, at ?? now.toISOString()) : null;
  // The body first: the subject line is its first words, often without the time.
  const test = kind === "announcement" || kind === "other" ? (testOf(body, at ?? now.toISOString()) ?? testOf(title, at ?? now.toISOString())) : null;
  return {
    at: at ?? now.toISOString(),
    messageId,
    kind,
    title,
    className,
    code: codeOf(className, body, subjects),
    due: due?.due ?? null,
    said: due?.said ?? null,
    test,
    link: postLink(links),
    text: body.slice(0, 4000),
  };
}

/** A material's row for its subject's page in Study (migration 079), else null. */
export function classroomMaterial(post, pin) {
  if (post.kind !== "material" || !post.messageId) return null;
  return {
    device_id: pin,
    message_id: post.messageId.slice(0, 300),
    kind: "material",
    subject_code: post.code,
    class_name: post.className,
    title: post.title.slice(0, 200),
    link: post.link && post.link.length <= 300 ? post.link : null,
    posted_at: post.at,
  };
}

/** A post's deadline suggestion: a new assignment or question with a due date, or an announced test, else null. */
export function classroomSuggestion(post, pin) {
  if (!post.due && !post.test) return null;
  const deadline = post.due
    ? {
        subject_code: post.code,
        label: post.title.slice(0, 120),
        type: /\blab\b|experiment|record/i.test(post.title) ? "lab" : "assignment",
        due_date: post.due,
      }
    : { subject_code: post.code, label: post.test.label, type: "exam", due_date: post.test.due };
  // The app shows a source's last "/" part, so a class name's slashes become dots.
  const where = (post.className ?? "Classroom").replace(/\s*\/\s*/g, " · ");
  return {
    device_id: pin,
    key: deadlineKey(deadline),
    kind: "deadline",
    payload: { ...deadline, max_marks: null, moved_from: null },
    source: `${CLASSROOM_SOURCE} · ${where}`.slice(0, 300),
    evidence: post.due ? post.said : post.test.said,
  };
}
