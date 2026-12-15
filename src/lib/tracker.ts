/**
 * The tracker: one entry a day, weekly totals, patterns, and a six-week
 * review. Everything here is plain data in, plain data out; trackerStore.ts
 * keeps it on this device and nowhere else.
 */
import { addDays, diffDays, parseISODate } from "@acadkit/core/dates";

/** The counts with +1 / −1 buttons, in the order they show. */
export const COUNTS = [
  { key: "habit", label: "Habit" },
  { key: "urges", label: "Urge, didn't act" },
  { key: "cigarettes", label: "Cigarettes" },
  { key: "softDrinks", label: "Soft drinks" },
] as const;

export type CountKey = (typeof COUNTS)[number]["key"];

/** The counts a weekly limit can be set on. */
export const LIMITED = [
  { key: "habit", label: "Habit" },
  { key: "cigarettes", label: "Cigarettes" },
  { key: "softDrinks", label: "Soft drinks" },
] as const;

export type LimitKey = (typeof LIMITED)[number]["key"];

/** The counts with a price each, in rupees. */
export const PRICED = [
  { key: "cigarettes", label: "A cigarette" },
  { key: "softDrinks", label: "A soft drink" },
] as const;

export type PriceKey = (typeof PRICED)[number]["key"];

export interface DayEntry {
  /** "YYYY-MM-DD", local. */
  date: string;
  habit: number;
  urges: number;
  cigarettes: number;
  softDrinks: number;
  studyMin: number;
  exerciseMin: number;
  /** "HH:MM", or "" when not given. */
  sleptAt: string;
  trigger: string;
  note: string;
  /** When each +1 was tapped on the day itself, "HH:MM", never more than the count. */
  times: Partial<Record<CountKey, string[]>>;
}

/** A limit stepping down by `step` each week, to no lower than `floor`. */
export interface Taper {
  step: number;
  floor: number;
}

export interface TrackerData {
  version: 1;
  /** When the six-week review was marked done. */
  reviewedAt: string | null;
  days: Record<string, DayEntry>;
  /** Kilograms, by the Monday of their week. */
  weights: Record<string, number>;
  /** Weekly limits by the Monday they start from, until a later one changes them; null ends one. */
  limits: Record<string, Partial<Record<LimitKey, number | null>>>;
  /** Tapers on those limits, kept the same way. */
  tapers: Record<string, Partial<Record<LimitKey, Taper | null>>>;
  /** Rupees each. */
  prices: Partial<Record<PriceKey, number>>;
}

/** What a field can hold. */
export const BOUNDS = { count: 999, minutes: 1440, trigger: 80, note: 280, weight: [20, 300], price: 10_000 } as const;

/** Days from the start date to the review. */
export const REVIEW_AFTER_DAYS = 42;

export function emptyData(): TrackerData {
  return { version: 1, reviewedAt: null, days: {}, weights: {}, limits: {}, tapers: {}, prices: {} };
}

export function emptyDay(date: string): DayEntry {
  return { date, habit: 0, urges: 0, cigarettes: 0, softDrinks: 0, studyMin: 0, exerciseMin: 0, sleptAt: "", trigger: "", note: "", times: {} };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const whole = (n: unknown, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n as number))) : 0);
const text = (s: unknown, max: number) => (typeof s === "string" ? s.slice(0, max) : "");
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isObject = (o: unknown): o is Record<string, unknown> => !!o && typeof o === "object";

/** "HH:MM" now, for stamping a +1. */
export function clockTime(at: Date = new Date()): string {
  return `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
}

/**
 * An entry with every field in range: counts whole and 0–999, minutes 0–1440,
 * real times only and never more times than taps, short texts. A field an
 * older entry doesn't have reads as empty.
 */
export function cleanDay(entry: Partial<DayEntry> & { date: string }): DayEntry {
  const day: DayEntry = {
    date: entry.date,
    habit: whole(entry.habit, BOUNDS.count),
    urges: whole(entry.urges, BOUNDS.count),
    cigarettes: whole(entry.cigarettes, BOUNDS.count),
    softDrinks: whole(entry.softDrinks, BOUNDS.count),
    studyMin: whole(entry.studyMin, BOUNDS.minutes),
    exerciseMin: whole(entry.exerciseMin, BOUNDS.minutes),
    sleptAt: typeof entry.sleptAt === "string" && TIME.test(entry.sleptAt) ? entry.sleptAt : "",
    trigger: text(entry.trigger, BOUNDS.trigger),
    note: text(entry.note, BOUNDS.note),
    times: {},
  };
  const times = isObject(entry.times) ? entry.times : {};
  for (const { key } of COUNTS) {
    const list = times[key];
    const kept = Array.isArray(list) ? list.filter((t): t is string => typeof t === "string" && TIME.test(t)).slice(0, day[key]) : [];
    if (kept.length) day.times[key] = kept;
  }
  return day;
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

/**
 * One count on `date` moved by `by`, never below zero. A +1 given `at` keeps
 * that time; a −1 drops the latest time along with the tap.
 */
export function bump(data: TrackerData, date: string, key: CountKey, by: 1 | -1, at?: string): TrackerData {
  const day = data.days[date] ?? emptyDay(date);
  const times = by > 0 && at ? { ...day.times, [key]: [...(day.times[key] ?? []), at] } : day.times;
  return saveDay(data, { date, [key]: day[key] + by, times });
}

export function removeDay(data: TrackerData, date: string): TrackerData {
  const days = { ...data.days };
  delete days[date];
  return { ...data, days };
}

/** The week's weight; null clears it. */
export function saveWeight(data: TrackerData, weekStart: string, kg: number | null): TrackerData {
  const weights = { ...data.weights };
  const [min, max] = BOUNDS.weight;
  if (kg === null || !Number.isFinite(kg)) delete weights[weekStart];
  else weights[weekStart] = Math.round(Math.min(max, Math.max(min, kg)) * 10) / 10;
  return { ...data, weights };
}

/** A weekly limit from `weekStart` on; null ends it from then. */
export function saveLimit(data: TrackerData, weekStart: string, key: LimitKey, limit: number | null): TrackerData {
  const value = limit === null || !Number.isFinite(limit) ? null : whole(limit, BOUNDS.count);
  return { ...data, limits: { ...data.limits, [weekStart]: { ...data.limits[weekStart], [key]: value } } };
}

/**
 * A taper on a limit from `weekStart` on; null ends it from then. Either way the limit is first
 * pinned where the old taper has brought it, so a change carries on from there.
 */
export function saveTaper(data: TrackerData, weekStart: string, key: LimitKey, taper: Taper | null): TrackerData {
  const value = taper && Number.isFinite(taper.step) && taper.step >= 1 ? { step: whole(taper.step, BOUNDS.count), floor: whole(taper.floor, BOUNDS.count) } : null;
  const now = limitsFor(data, weekStart)[key];
  const pinned = now === undefined ? data : saveLimit(data, weekStart, key, now);
  return { ...pinned, tapers: { ...pinned.tapers, [weekStart]: { ...pinned.tapers[weekStart], [key]: value } } };
}

/** The latest value set for `key` on or before `weekStart`, with the Monday it was set; null ended it. */
function latestSet<T>(byWeek: Record<string, Partial<Record<LimitKey, T | null>>>, weekStart: string, key: LimitKey): { value: T; from: string } | null {
  let found: { value: T; from: string } | null = null;
  for (const week of Object.keys(byWeek).filter((w) => w <= weekStart).sort()) {
    const v = byWeek[week][key];
    if (v === null) found = null;
    else if (v !== undefined) found = { value: v, from: week };
  }
  return found;
}

/** The taper a week's limit runs under, if any. */
export function taperFor(data: TrackerData, weekStart: string, key: LimitKey): Taper | null {
  return latestSet(data.limits, weekStart, key) ? (latestSet(data.tapers, weekStart, key)?.value ?? null) : null;
}

/**
 * The limits a week runs under: the latest set on or before its Monday. A taper steps one down
 * each week after the later of the two was set, so setting the limit again starts it over.
 */
export function limitsFor(data: TrackerData, weekStart: string): Partial<Record<LimitKey, number>> {
  const out: Partial<Record<LimitKey, number>> = {};
  for (const { key } of LIMITED) {
    const limit = latestSet(data.limits, weekStart, key);
    if (!limit) continue;
    const taper = latestSet(data.tapers, weekStart, key);
    if (!taper) {
      out[key] = limit.value;
      continue;
    }
    const weeks = Math.round(diffDays(limit.from > taper.from ? limit.from : taper.from, weekStart) / 7);
    out[key] = Math.max(Math.min(taper.value.floor, limit.value), limit.value - taper.value.step * weeks);
  }
  return out;
}

/** A price each; null clears it. */
export function savePrice(data: TrackerData, key: PriceKey, rupees: number | null): TrackerData {
  const prices = { ...data.prices };
  if (rupees === null || !Number.isFinite(rupees) || rupees <= 0) delete prices[key];
  else prices[key] = Math.round(Math.min(BOUNDS.price, rupees) * 100) / 100;
  return { ...data, prices };
}

/** A stored document read back: anything missing or out of range is filled in or dropped. */
export function readData(raw: unknown): TrackerData {
  const data = emptyData();
  if (!isObject(raw)) return data;
  for (const [date, entry] of Object.entries(isObject(raw.days) ? raw.days : {})) {
    if (isDate(date) && isObject(entry)) data.days[date] = cleanDay({ ...entry, date });
  }
  for (const [week, kg] of Object.entries(isObject(raw.weights) ? raw.weights : {})) {
    if (isDate(week) && Number.isFinite(kg)) data.weights[week] = kg as number;
  }
  for (const [week, set] of Object.entries(isObject(raw.limits) ? raw.limits : {})) {
    if (!isDate(week) || !isObject(set)) continue;
    for (const { key } of LIMITED) {
      const v = set[key];
      if (v === null) data.limits[week] = { ...data.limits[week], [key]: null };
      else if (Number.isFinite(v)) data.limits[week] = { ...data.limits[week], [key]: whole(v, BOUNDS.count) };
    }
  }
  for (const [week, set] of Object.entries(isObject(raw.tapers) ? raw.tapers : {})) {
    if (!isDate(week) || !isObject(set)) continue;
    for (const { key } of LIMITED) {
      const v = set[key];
      if (v === null) data.tapers[week] = { ...data.tapers[week], [key]: null };
      else if (isObject(v) && Number.isFinite(v.step) && (v.step as number) >= 1 && Number.isFinite(v.floor))
        data.tapers[week] = { ...data.tapers[week], [key]: { step: whole(v.step, BOUNDS.count), floor: whole(v.floor, BOUNDS.count) } };
    }
  }
  const prices = isObject(raw.prices) ? raw.prices : {};
  for (const { key } of PRICED) if (Number.isFinite(prices[key]) && (prices[key] as number) > 0) data.prices[key] = prices[key] as number;
  data.reviewedAt = isDate(raw.reviewedAt) ? raw.reviewedAt : null;
  return data;
}

// ---------- weeks ----------

/** The Monday of `date`'s week. */
export function weekOf(date: string): string {
  return addDays(date, -((parseISODate(date).getDay() + 6) % 7));
}

export interface Totals {
  habit: number;
  urges: number;
  cigarettes: number;
  softDrinks: number;
  studyMin: number;
  exerciseMin: number;
}

/** Everything a week or a pattern can add up, with the switch's label for it. */
export const METRICS: { key: keyof Totals; label: string; unit?: string }[] = [
  { key: "habit", label: "Habit" },
  { key: "urges", label: "Urges" },
  { key: "cigarettes", label: "Cigarettes" },
  { key: "softDrinks", label: "Soft drinks" },
  { key: "studyMin", label: "Study", unit: " min" },
  { key: "exerciseMin", label: "Walk/exercise", unit: " min" },
];

export type Metric = keyof Totals;

/** What the days from `from` to `to`, both included, add up to. */
export function totals(days: Record<string, DayEntry>, from: string, to: string): Totals {
  const sum: Totals = { habit: 0, urges: 0, cigarettes: 0, softDrinks: 0, studyMin: 0, exerciseMin: 0 };
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const e = days[d];
    if (!e) continue;
    for (const { key } of METRICS) sum[key] += e[key];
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
  limits: Partial<Record<LimitKey, number>>;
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
      limits: limitsFor(data, start),
    });
  }
  return out;
}

/** "down 6", "up 3", "no change": a total next to the one before it. */
export function change(now: number, before: number, unit = "", prefix = ""): string {
  const d = Math.round((now - before) * 10) / 10;
  if (d === 0) return "no change";
  return `${d < 0 ? "down" : "up"} ${prefix}${Math.abs(d).toLocaleString("en-IN")}${unit}`;
}

/** "Habit: 14 of 20, down 6": a week's total, its limit, and how it moved. */
export function totalLine(label: string, now: number, before: number | null, unit = "", limit?: number): string {
  const of = limit === undefined ? "" : ` of ${limit}`;
  return `${label}: ${now}${of}${unit}${before === null ? "" : `, ${change(now, before, unit)}`}`;
}

/** Rupees spent on what has a price, or null with no price set. */
export function spent(t: Totals, prices: TrackerData["prices"]): number | null {
  if (!PRICED.some(({ key }) => prices[key])) return null;
  return Math.round(PRICED.reduce((sum, { key }) => sum + t[key] * (prices[key] ?? 0), 0));
}

/** "Acted on 4 of 16 urges", once any urge that wasn't acted on is logged. */
export function control(t: Pick<Totals, "habit" | "urges">): string | null {
  return t.urges > 0 ? `Acted on ${t.habit} of ${t.habit + t.urges} urges` : null;
}

// ---------- patterns ----------

/** The days patterns read: the last 12 weeks, today included. */
export const PATTERN_DAYS = 84;

/** A side of a comparison needs this many days before it's shown. */
export const MIN_DAYS = 5;

/** Weeks the heatmap holds: a year, so each weekday keeps its row. */
export const HEATMAP_WEEKS = 53;

export interface HeatCell {
  date: string;
  /** Before the first day tracked: nothing to show. */
  before: boolean;
  /** Null on a day not logged. */
  value: number | null;
  /** 0 for a logged zero, 1–4 by quarters of the busiest day. */
  level: number;
}

/**
 * A year of days, one column a week, Monday on top, this week last. Days
 * past today are null.
 */
export function heatmap(data: TrackerData, metric: Metric, today: string): { weeks: (HeatCell | null)[][]; max: number } {
  const from = addDays(weekOf(today), -(HEATMAP_WEEKS - 1) * 7);
  const start = startDate(data) ?? today;
  let max = 0;
  for (let d = from; d <= today; d = addDays(d, 1)) max = Math.max(max, data.days[d]?.[metric] ?? 0);
  const weeks = Array.from({ length: HEATMAP_WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, i): HeatCell | null => {
      const date = addDays(from, w * 7 + i);
      if (date > today) return null;
      const value = data.days[date]?.[metric] ?? null;
      return { date, before: date < start, value, level: value ? Math.ceil((value / max) * 4) : 0 };
    })
  );
  return { weeks, max };
}

/** Three-hour spans of the day, by when the taps were made. */
export function hours(data: TrackerData, key: CountKey, from: string, to: string): { spans: number[]; timed: number; total: number } {
  const spans = Array<number>(8).fill(0);
  let timed = 0;
  let total = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const e = data.days[d];
    if (!e) continue;
    total += e[key];
    for (const t of e.times[key] ?? []) {
      spans[Math.floor(Number(t.slice(0, 2)) / 3)] += 1;
      timed += 1;
    }
  }
  return { spans, timed, total };
}

/** "21:00–00:00": the span `i` of hours(). */
export function spanLabel(i: number): string {
  const at = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;
  return `${at(i * 3)}–${at(i * 3 + 3)}`;
}

interface Side {
  label: string;
  /** The metric's average on those days, to one decimal. */
  average: number;
  days: number;
}

const SPLITS: { uses: string; yes: string; no: string; test: (e: DayEntry) => boolean | null }[] = [
  { uses: "sleptAt", yes: "Slept after 01:00", no: "Slept by 01:00", test: (e) => (e.sleptAt ? e.sleptAt >= "01:00" && e.sleptAt < "12:00" : null) },
  { uses: "studyMin", yes: "Studied 2 hours or more", no: "Studied less", test: (e) => e.studyMin >= 120 },
  { uses: "exerciseMin", yes: "Walked or exercised 20 min or more", no: "Less", test: (e) => e.exerciseMin >= 20 },
  { uses: "weekday", yes: "Weekends", no: "Weekdays", test: (e) => [0, 6].includes(parseISODate(e.date).getDay()) },
];

/**
 * The metric's daily average on days that differ one way (slept late,
 * studied 2 hours) against the rest, over the days logged in the window.
 * A comparison shows only with MIN_DAYS on each side, and never splits a
 * metric by itself.
 */
export function compare(data: TrackerData, metric: Metric, from: string, to: string): { yes: Side; no: Side }[] {
  const days = Object.values(data.days).filter((e) => e.date >= from && e.date <= to);
  const side = (label: string, list: DayEntry[]): Side => ({
    label,
    days: list.length,
    average: list.length ? Math.round((list.reduce((s, e) => s + e[metric], 0) / list.length) * 10) / 10 : 0,
  });
  return SPLITS.filter((s) => s.uses !== metric).flatMap((s) => {
    const yes = days.filter((e) => s.test(e) === true);
    const no = days.filter((e) => s.test(e) === false);
    return yes.length >= MIN_DAYS && no.length >= MIN_DAYS ? [{ yes: side(s.yes, yes), no: side(s.no, no) }] : [];
  });
}

/** The triggers written in the window, most days first; spelling and case don't split one. */
export function triggers(data: TrackerData, from: string, to: string): { text: string; days: number }[] {
  const groups = new Map<string, { text: string; days: number; last: string }>();
  for (const e of Object.values(data.days)) {
    const t = e.trigger.trim().replace(/\s+/g, " ");
    if (!t || e.date < from || e.date > to) continue;
    const key = t.toLowerCase();
    const g = groups.get(key);
    if (!g) groups.set(key, { text: t, days: 1, last: e.date });
    else {
      g.days += 1;
      if (e.date > g.last) Object.assign(g, { text: t, last: e.date });
    }
  }
  return [...groups.values()].sort((a, b) => b.days - a.days || b.last.localeCompare(a.last)).map(({ text, days }) => ({ text, days }));
}

// ---------- the six-week review ----------

export interface Review {
  startDate: string;
  /** The first full week (Monday to Sunday) after the start, and the last full week. */
  firstWeek: { start: string; habit: number; urges: number };
  lastWeek: { start: string; habit: number; urges: number };
}

/** The review, once six weeks have passed since the start and until it's marked done. */
export function reviewDue(data: TrackerData, today: string): Review | null {
  const start = startDate(data);
  if (!start || data.reviewedAt) return null;
  if (diffDays(start, today) < REVIEW_AFTER_DAYS) return null;
  const monday = weekOf(start);
  const first = monday === start ? monday : addDays(monday, 7);
  const last = addDays(weekOf(today), -7);
  const week = (from: string) => {
    const t = totals(data.days, from, addDays(from, 6));
    return { start: from, habit: t.habit, urges: t.urges };
  };
  return { startDate: start, firstWeek: week(first), lastWeek: week(last) };
}

// ---------- CSV ----------

const COUNT_COLUMNS: Record<Metric, string> = {
  habit: "habit",
  urges: "urges_resisted",
  cigarettes: "cigarettes",
  softDrinks: "soft_drinks",
  studyMin: "study_min",
  exerciseMin: "exercise_min",
};

const TIME_COLUMNS: Record<CountKey, string> = {
  habit: "habit_times",
  urges: "urge_times",
  cigarettes: "cigarette_times",
  softDrinks: "soft_drink_times",
};

const CSV_COLUMNS = [
  "date",
  ...Object.values(COUNT_COLUMNS),
  "slept_at",
  "trigger",
  "note",
  ...Object.values(TIME_COLUMNS),
  "week_start",
  "week_weight_kg",
];

/**
 * A cell as a spreadsheet will read it. A value starting with = + - @ would
 * run as a formula, so it gets a leading apostrophe; fromCsv takes it off.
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
      return [
        e.date,
        ...METRICS.map(({ key }) => e[key]),
        e.sleptAt,
        e.trigger,
        e.note,
        ...COUNTS.map(({ key }) => (e.times[key] ?? []).join(" ")),
        week,
        data.weights[week] ?? "",
      ]
        .map(cell)
        .join(",");
    });
  return [CSV_COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
}

/** Rows of cells: quoted cells may hold commas, quotes ("") and line breaks. */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  const s = input.replace(/^\uFEFF/, "");
  const endRow = () => {
    row.push(value);
    rows.push(row);
    row = [];
    value = "";
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (s[i + 1] === '"') value += s[++i];
      else quoted = false;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(value);
      value = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      endRow();
    } else {
      value += c;
    }
  }
  if (value || row.length) endRow();
  return rows.filter((r) => r.some((v) => v !== ""));
}

/**
 * The days and weights in a CSV this tracker exported, read by column name,
 * so an older export without the newer columns still reads. Null when it
 * isn't one.
 */
export function fromCsv(input: string): { days: DayEntry[]; weights: Record<string, number> } | null {
  const [header, ...rows] = parseCsv(input);
  const col = new Map((header ?? []).map((name, i) => [name.trim(), i]));
  if (!col.has("date")) return null;
  const get = (row: string[], name: string) => {
    const v = row[col.get(name) ?? -1] ?? "";
    return /^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v;
  };
  const days: DayEntry[] = [];
  const weights: Record<string, number> = {};
  for (const row of rows) {
    const date = get(row, "date");
    if (!isDate(date)) continue;
    const entry: Partial<DayEntry> & { date: string } = { date, sleptAt: get(row, "slept_at"), trigger: get(row, "trigger"), note: get(row, "note"), times: {} };
    for (const { key } of METRICS) entry[key] = Number(get(row, COUNT_COLUMNS[key]) || 0);
    for (const { key } of COUNTS) entry.times![key] = get(row, TIME_COLUMNS[key]).split(" ").filter(Boolean);
    days.push(cleanDay(entry));
    const kg = Number(get(row, "week_weight_kg"));
    if (get(row, "week_weight_kg") !== "" && Number.isFinite(kg)) weights[weekOf(date)] = kg;
  }
  return days.length || Object.keys(weights).length ? { days, weights } : null;
}

/** Imported days replace this device's entries for the same dates; the rest stay. */
export function importCsv(data: TrackerData, parsed: NonNullable<ReturnType<typeof fromCsv>>): TrackerData {
  let next: TrackerData = { ...data, days: { ...data.days } };
  for (const day of parsed.days) next.days[day.date] = day;
  for (const [week, kg] of Object.entries(parsed.weights)) next = saveWeight(next, week, kg);
  return next;
}
