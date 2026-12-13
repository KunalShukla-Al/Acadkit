/**
 * The tracker: one entry a day, weekly totals, and a six-week review.
 * Everything here is plain data in, plain data out; trackerStore.ts keeps
 * it on this device and nowhere else.
 */
import { addDays, diffDays, parseISODate } from "@acadkit/core/dates";

export interface DayEntry {
  /** "YYYY-MM-DD", local. */
  date: string;
  habit: number;
  cigarettes: number;
  softDrinks: number;
  studyMin: number;
  exerciseMin: number;
  /** "HH:MM", or "" when not given. */
  sleptAt: string;
  trigger: string;
  note: string;
}

export interface TrackerData {
  version: 1;
  /** When the six-week review was marked done. */
  reviewedAt: string | null;
  days: Record<string, DayEntry>;
  /** Kilograms, by the Monday of their week. */
  weights: Record<string, number>;
}

/** The counts with +1 / −1 buttons, in the order they show. */
export const COUNTS = [
  { key: "habit", label: "Habit" },
  { key: "cigarettes", label: "Cigarettes" },
  { key: "softDrinks", label: "Soft drinks" },
] as const;

export type CountKey = (typeof COUNTS)[number]["key"];

export const LIMITS = { count: 999, minutes: 1440, trigger: 80, note: 280, weight: [20, 300] } as const;

/** Days from the start date to the review. */
export const REVIEW_AFTER_DAYS = 42;

export function emptyData(): TrackerData {
  return { version: 1, reviewedAt: null, days: {}, weights: {} };
}

export function emptyDay(date: string): DayEntry {
  return { date, habit: 0, cigarettes: 0, softDrinks: 0, studyMin: 0, exerciseMin: 0, sleptAt: "", trigger: "", note: "" };
}

const whole = (n: unknown, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n as number))) : 0);
const text = (s: unknown, max: number) => (typeof s === "string" ? s.slice(0, max) : "");
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** An entry with every field in range: counts whole and 0–999, minutes 0–1440, a real time or none, short texts. An entry saved before a field existed reads it as 0. */
export function cleanDay(entry: Partial<DayEntry> & { date: string }): DayEntry {
  return {
    date: entry.date,
    habit: whole(entry.habit, LIMITS.count),
    cigarettes: whole(entry.cigarettes, LIMITS.count),
    softDrinks: whole(entry.softDrinks, LIMITS.count),
    studyMin: whole(entry.studyMin, LIMITS.minutes),
    exerciseMin: whole(entry.exerciseMin, LIMITS.minutes),
    sleptAt: typeof entry.sleptAt === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(entry.sleptAt) ? entry.sleptAt : "",
    trigger: text(entry.trigger, LIMITS.trigger),
    note: text(entry.note, LIMITS.note),
  };
}

/** The first day tracked: the six-week review counts from it. */
export function startDate(data: TrackerData): string | null {
  return Object.keys(data.days).sort()[0] ?? null;
}

/** Save `entry` as its date's one entry, over what that day already holds. */
export function saveDay(data: TrackerData, entry: Partial<DayEntry> & { date: string }): TrackerData {
  const day = cleanDay({ ...(data.days[entry.date] ?? emptyDay(entry.date)), ...entry });
  return { ...data, days: { ...data.days, [day.date]: day } };
}

/** One count on `date` moved by `by`, never below zero. */
export function bump(data: TrackerData, date: string, key: CountKey, by: 1 | -1): TrackerData {
  const now = data.days[date]?.[key] ?? 0;
  return saveDay(data, { date, [key]: now + by });
}

export function removeDay(data: TrackerData, date: string): TrackerData {
  const days = { ...data.days };
  delete days[date];
  return { ...data, days };
}

/** The week's weight; null clears it. */
export function saveWeight(data: TrackerData, weekStart: string, kg: number | null): TrackerData {
  const weights = { ...data.weights };
  const [min, max] = LIMITS.weight;
  if (kg === null || !Number.isFinite(kg)) delete weights[weekStart];
  else weights[weekStart] = Math.round(Math.min(max, Math.max(min, kg)) * 10) / 10;
  return { ...data, weights };
}

/** A stored document read back: anything missing or out of range is filled in or dropped. */
export function readData(raw: unknown): TrackerData {
  const data = emptyData();
  if (!raw || typeof raw !== "object") return data;
  const r = raw as Partial<TrackerData>;
  for (const [date, entry] of Object.entries(r.days ?? {})) {
    if (isDate(date)) data.days[date] = cleanDay({ ...entry, date });
  }
  for (const [week, kg] of Object.entries(r.weights ?? {})) {
    if (isDate(week) && Number.isFinite(kg)) data.weights[week] = kg;
  }
  data.reviewedAt = isDate(r.reviewedAt) ? r.reviewedAt : null;
  return data;
}

// ---------- weeks ----------

/** The Monday of `date`'s week. */
export function weekOf(date: string): string {
  return addDays(date, -((parseISODate(date).getDay() + 6) % 7));
}

export interface Totals {
  habit: number;
  cigarettes: number;
  softDrinks: number;
  studyMin: number;
  exerciseMin: number;
}

/** What the days from `from` to `to`, both included, add up to. */
export function totals(days: Record<string, DayEntry>, from: string, to: string): Totals {
  const sum: Totals = { habit: 0, cigarettes: 0, softDrinks: 0, studyMin: 0, exerciseMin: 0 };
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const e = days[d];
    if (!e) continue;
    sum.habit += e.habit;
    sum.cigarettes += e.cigarettes;
    sum.softDrinks += e.softDrinks;
    sum.studyMin += e.studyMin;
    sum.exerciseMin += e.exerciseMin;
  }
  return sum;
}

export interface WeekSummary {
  /** Monday. */
  start: string;
  /** The last day counted: Sunday, or today in the week still running. */
  through: string;
  current: boolean;
  totals: Totals;
  /** The week before over the same weekdays, or null when nothing was logged in them. */
  before: Totals | null;
  weight: number | null;
  weightBefore: number | null;
}

/**
 * Every week from the first one with data to this one, newest first. The
 * week still running is compared with the same days of the week before,
 * so a Tuesday isn't measured against a whole week.
 */
export function weeks(data: TrackerData, today: string): WeekSummary[] {
  const thisWeek = weekOf(today);
  const firsts = [...Object.keys(data.days), ...Object.keys(data.weights)].sort();
  const first = firsts.length ? weekOf(firsts[0]) : thisWeek;
  const out: WeekSummary[] = [];
  for (let start = thisWeek; start >= first; start = addDays(start, -7)) {
    const current = start === thisWeek;
    const through = current ? today : addDays(start, 6);
    const prev = addDays(start, -7);
    const prevThrough = addDays(through, -7);
    const logged = Object.keys(data.days).some((d) => d >= prev && d <= prevThrough);
    out.push({
      start,
      through,
      current,
      totals: totals(data.days, start, through),
      before: logged ? totals(data.days, prev, prevThrough) : null,
      weight: data.weights[start] ?? null,
      weightBefore: data.weights[prev] ?? null,
    });
  }
  return out;
}

/** "down 6", "up 3", "no change": a total next to the one before it. */
export function change(now: number, before: number, unit = ""): string {
  const d = Math.round((now - before) * 10) / 10;
  if (d === 0) return "no change";
  return `${d < 0 ? "down" : "up"} ${Math.abs(d)}${unit}`;
}

/** "Habit: 28, down 6": a week's total and how it moved, or the total alone with nothing to compare. */
export function totalLine(label: string, now: number, before: number | null, unit = ""): string {
  return `${label}: ${now}${unit}${before === null ? "" : `, ${change(now, before, unit)}`}`;
}

// ---------- the six-week review ----------

export interface Review {
  startDate: string;
  /** Habit in the first full week (Monday to Sunday) after the start, and in the last full week. */
  firstWeek: { start: string; habit: number };
  lastWeek: { start: string; habit: number };
}

/** The review, once six weeks have passed since the start and until it's marked done. */
export function reviewDue(data: TrackerData, today: string): Review | null {
  const start = startDate(data);
  if (!start || data.reviewedAt) return null;
  if (diffDays(start, today) < REVIEW_AFTER_DAYS) return null;
  const monday = weekOf(start);
  const first = monday === start ? monday : addDays(monday, 7);
  const last = addDays(weekOf(today), -7);
  return {
    startDate: start,
    firstWeek: { start: first, habit: totals(data.days, first, addDays(first, 6)).habit },
    lastWeek: { start: last, habit: totals(data.days, last, addDays(last, 6)).habit },
  };
}

// ---------- export ----------

const CSV_COLUMNS = ["date", "habit", "cigarettes", "soft_drinks", "study_min", "exercise_min", "slept_at", "trigger", "note", "week_start", "week_weight_kg"];

/**
 * A cell as a spreadsheet will read it. A value starting with = + - @ would
 * run as a formula, so it gets a leading apostrophe.
 */
function cell(value: string | number): string {
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Every entry, oldest first, one row a day; each row carries its week's weight. */
export function toCsv(data: TrackerData): string {
  const rows = Object.values(data.days)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => {
      const week = weekOf(e.date);
      return [e.date, e.habit, e.cigarettes, e.softDrinks, e.studyMin, e.exerciseMin, e.sleptAt, e.trigger, e.note, week, data.weights[week] ?? ""]
        .map(cell)
        .join(",");
    });
  return [CSV_COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
}
