/**
 * Google Classroom's notification emails, read for scripts/classroom.mjs. The subject line names
 * the post: New assignment: "Lab 3 record". The body names the class after "Notification
 * settings", then the post, with "Due Jan 15, 11:59 PM" for work that has a due date. A new
 * assignment or question with one becomes a deadline suggestion.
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
 * One Classroom email: its kind (assignment, question, material, announcement, or other for a
 * subject line Classroom hasn't been seen to send), title, class, course code and due date.
 */
export function readClassroom({ subject, at, body, messageId }, subjects, now) {
  const named = KIND.exec(subject);
  const kind = named ? named[1].toLowerCase() : "other";
  const title = named ? named[2].trim() : subject;
  const head = named && new RegExp(String.raw`Notification settings\s+(.+?)\s+New ${kind}\b`, "i").exec(body);
  const className = head ? head[1].trim().slice(0, 120) : null;
  const due = kind === "assignment" || kind === "question" ? dueOf(body, at ?? now.toISOString()) : null;
  return {
    at: at ?? now.toISOString(),
    messageId,
    kind,
    title,
    className,
    code: codeOf(className, body, subjects),
    due: due?.due ?? null,
    said: due?.said ?? null,
    text: body.slice(0, 4000),
  };
}

/** A post's deadline suggestion: a new assignment or question with a due date, else null. */
export function classroomSuggestion(post, pin) {
  if (!post.due) return null;
  const deadline = {
    subject_code: post.code,
    label: post.title.slice(0, 120),
    type: /\blab\b|experiment|record/i.test(post.title) ? "lab" : "assignment",
    due_date: post.due,
  };
  // The app shows a source's last "/" part, so a class name's slashes become dots.
  const where = (post.className ?? "Classroom").replace(/\s*\/\s*/g, " · ");
  return {
    device_id: pin,
    key: deadlineKey(deadline),
    kind: "deadline",
    payload: { ...deadline, max_marks: null, moved_from: null },
    source: `${CLASSROOM_SOURCE} · ${where}`.slice(0, 300),
    evidence: post.said,
  };
}
