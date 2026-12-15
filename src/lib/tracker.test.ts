import { describe, expect, it } from "vitest";
import {
  bump,
  change,
  compare,
  control,
  emptyData,
  fromCsv,
  heatmap,
  hours,
  HEATMAP_WEEKS,
  importCsv,
  limitsFor,
  readData,
  removeDay,
  reviewDue,
  saveDay,
  saveLimit,
  saveTaper,
  taperFor,
  savePrice,
  saveWeight,
  spent,
  startDate,
  toCsv,
  totalLine,
  triggers,
  weekOf,
  weeks,
  type TrackerData,
} from "./tracker";

/** Mon 7 Dec 2026 to Sun 13 Dec 2026 is one week. */
const days = (data: TrackerData, entries: [date: string, habit: number, extra?: object][]) =>
  entries.reduce((d, [date, habit, extra]) => saveDay(d, { date, habit, ...extra }), data);

describe("saving a day", () => {
  it("keeps one entry per date, and a later edit changes only what it names", () => {
    let data = saveDay(emptyData(), { date: "2026-12-13", habit: 3, trigger: "bored after class" });
    data = saveDay(data, { date: "2026-12-13", cigarettes: 4, sleptAt: "23:40" });
    expect(Object.keys(data.days)).toEqual(["2026-12-13"]);
    expect(data.days["2026-12-13"]).toEqual({
      date: "2026-12-13",
      habit: 3,
      urges: 0,
      cigarettes: 4,
      softDrinks: 0,
      studyMin: 0,
      exerciseMin: 0,
      sleptAt: "23:40",
      trigger: "bored after class",
      note: "",
      times: {},
    });
  });

  it("keeps every field in range", () => {
    const day = saveDay(emptyData(), {
      date: "2026-12-13",
      habit: -3,
      cigarettes: 1.6,
      softDrinks: 5000,
      studyMin: -20,
      exerciseMin: 2000,
      sleptAt: "25:10",
      trigger: "x".repeat(200),
    }).days["2026-12-13"];
    expect(day).toMatchObject({ habit: 0, cigarettes: 2, softDrinks: 999, studyMin: 0, exerciseMin: 1440, sleptAt: "" });
    expect(day.trigger).toHaveLength(80);
  });

  it("steps a count by one and never below zero", () => {
    let data = bump(emptyData(), "2026-12-13", "habit", 1);
    data = bump(data, "2026-12-13", "habit", 1);
    data = bump(data, "2026-12-13", "softDrinks", -1);
    expect(data.days["2026-12-13"]).toMatchObject({ habit: 2, softDrinks: 0 });
  });

  it("starts on the earliest day logged, and a removed day takes its place with it", () => {
    let data = days(emptyData(), [["2026-12-10", 1], ["2026-12-12", 1]]);
    expect(startDate(data)).toBe("2026-12-10");
    data = saveDay(data, { date: "2026-12-01", habit: 2 });
    expect(startDate(data)).toBe("2026-12-01");
    expect(startDate(removeDay(data, "2026-12-01"))).toBe("2026-12-10");
    expect(startDate(emptyData())).toBeNull();
  });

  it("reads a stored document back, dropping what doesn't fit", () => {
    const data = readData({
      version: 1,
      reviewedAt: "nope",
      days: { "2026-12-13": { habit: "7", cigarettes: 2 }, junk: { habit: 1 } },
      weights: { "2026-12-07": 71.5, "2026-12-14": "heavy" },
    });
    expect(Object.keys(data.days)).toEqual(["2026-12-13"]);
    // An entry saved before Study existed reads it as 0.
    expect(data.days["2026-12-13"]).toMatchObject({ date: "2026-12-13", habit: 0, cigarettes: 2, studyMin: 0 });
    expect(data.weights).toEqual({ "2026-12-07": 71.5 });
    expect(data.reviewedAt).toBeNull();
    expect(readData(null)).toEqual(emptyData());
  });
});

describe("weekly totals", () => {
  it("weeks run Monday to Sunday", () => {
    expect(weekOf("2026-12-13")).toBe("2026-12-07");
    expect(weekOf("2026-12-07")).toBe("2026-12-07");
    expect(weekOf("2026-12-14")).toBe("2026-12-14");
  });

  it("adds up each week and compares it with the week before", () => {
    let data = days(emptyData(), [
      ["2026-11-30", 5, { cigarettes: 10, softDrinks: 1, exerciseMin: 20 }],
      ["2026-12-06", 4, { cigarettes: 8 }],
      ["2026-12-07", 3, { cigarettes: 6, studyMin: 90, exerciseMin: 30 }],
      ["2026-12-13", 3, { cigarettes: 6, softDrinks: 1, studyMin: 60, exerciseMin: 45 }],
    ]);
    data = saveWeight(saveWeight(data, "2026-11-30", 72.4), "2026-12-07", 71.8);

    // Monday 14 Dec: last week is complete, and this one so far is compared with last Monday.
    const [now, last, before] = weeks(data, "2026-12-14");
    expect(now).toMatchObject({ start: "2026-12-14", through: "2026-12-14", current: true, totals: { habit: 0 }, before: { habit: 3 } });
    expect(last).toMatchObject({
      start: "2026-12-07",
      through: "2026-12-13",
      current: false,
      totals: { habit: 6, cigarettes: 12, softDrinks: 1, studyMin: 150, exerciseMin: 75 },
      before: { habit: 9, cigarettes: 18, softDrinks: 1, studyMin: 0, exerciseMin: 20 },
      weight: 71.8,
      weightBefore: 72.4,
    });
    expect(change(last.totals.habit, last.before!.habit)).toBe("down 3");
    expect(before).toMatchObject({ start: "2026-11-30", totals: { habit: 9 }, before: null });
  });

  it("compares the week still running with the same days of the week before", () => {
    const data = days(emptyData(), [
      ["2026-11-30", 2],
      ["2026-12-01", 2],
      ["2026-12-05", 10],
      ["2026-12-07", 1],
      ["2026-12-08", 1],
    ]);
    // Tuesday 8 Dec: Mon-Tue against Mon-Tue, not against the whole week's 14.
    const [now] = weeks(data, "2026-12-08");
    expect(now).toMatchObject({ through: "2026-12-08", totals: { habit: 2 }, before: { habit: 4 } });
  });

  it("lists a week with nothing logged as zeros, so gaps stay visible", () => {
    const data = days(emptyData(), [["2026-11-23", 4], ["2026-12-07", 2]]);
    expect(weeks(data, "2026-12-07").map((w) => [w.start, w.totals.habit])).toEqual([
      ["2026-12-07", 2],
      ["2026-11-30", 0],
      ["2026-11-23", 4],
    ]);
    expect(weeks(emptyData(), "2026-12-13").map((w) => w.start)).toEqual(["2026-12-07"]);
  });

  it("says which way a total moved", () => {
    expect(totalLine("Habit", 28, 34)).toBe("Habit: 28, down 6");
    expect(totalLine("Walk/exercise", 210, 180, " min")).toBe("Walk/exercise: 210 min, up 30 min");
    expect(totalLine("Habit", 3, null)).toBe("Habit: 3");
    expect(change(28, 34)).toBe("down 6");
    expect(change(5, 2)).toBe("up 3");
    expect(change(4, 4)).toBe("no change");
    expect(change(71.8, 72.4, " kg")).toBe("down 0.6 kg");
  });

  it("a weight is kept to one decimal and can be cleared", () => {
    let data = saveWeight(emptyData(), "2026-12-07", 71.84);
    expect(data.weights["2026-12-07"]).toBe(71.8);
    data = saveWeight(data, "2026-12-07", null);
    expect(data.weights).toEqual({});
  });
});

describe("the six-week review", () => {
  // Started Wednesday 2 Dec; the first full week is 7-13 Dec.
  const data = days(emptyData(), [
    ["2026-12-02", 9],
    ["2026-12-07", 4],
    ["2026-12-13", 4],
    ["2027-01-04", 2],
    ["2027-01-10", 1],
  ]);

  it("waits six weeks from the first day logged", () => {
    expect(reviewDue(data, "2027-01-12")).toBeNull();
    expect(reviewDue(data, "2027-01-13")).toEqual({
      startDate: "2026-12-02",
      firstWeek: { start: "2026-12-07", habit: 8, urges: 0 },
      lastWeek: { start: "2027-01-04", habit: 3, urges: 0 },
    });
  });

  it("goes away once marked done", () => {
    expect(reviewDue({ ...data, reviewedAt: "2027-01-13" }, "2027-01-20")).toBeNull();
    expect(reviewDue(emptyData(), "2027-01-20")).toBeNull();
  });
});

describe("CSV", () => {
  it("writes every entry oldest first, with its week's weight", () => {
    let data = days(emptyData(), [
      ["2026-12-13", 3, { cigarettes: 4, studyMin: 120, sleptAt: "23:40", trigger: "bored after class" }],
      ["2026-12-07", 1, { note: 'said "no", went for a walk\nfelt fine' }],
    ]);
    data = bump(data, "2026-12-13", "urges", 1, "22:10");
    data = saveWeight(data, "2026-12-07", 71.8);
    expect(toCsv(data).split("\r\n")).toEqual([
      "date,habit,urges_resisted,cigarettes,soft_drinks,study_min,exercise_min,slept_at,trigger,note,habit_times,urge_times,cigarette_times,soft_drink_times,week_start,week_weight_kg",
      '2026-12-07,1,0,0,0,0,0,,,"said ""no"", went for a walk\nfelt fine",,,,,2026-12-07,71.8',
      "2026-12-13,3,1,4,0,120,0,23:40,bored after class,,,22:10,,,2026-12-07,71.8",
      "",
    ]);
  });

  it("keeps a spreadsheet from running text as a formula", () => {
    const data = saveDay(emptyData(), { date: "2026-12-13", trigger: "=HYPERLINK(1)", note: "-tired" });
    expect(toCsv(data)).toContain(",'=HYPERLINK(1),'-tired,");
  });
});

describe("times on +1", () => {
  it("keeps the time of each tap, and a −1 drops the latest", () => {
    let data = bump(emptyData(), "2026-12-13", "habit", 1, "21:05");
    data = bump(data, "2026-12-13", "habit", 1, "23:40");
    expect(data.days["2026-12-13"].times.habit).toEqual(["21:05", "23:40"]);
    data = bump(data, "2026-12-13", "habit", -1);
    expect(data.days["2026-12-13"]).toMatchObject({ habit: 1, times: { habit: ["21:05"] } });
  });

  it("never keeps more times than taps, or a time that isn't one", () => {
    let data = bump(emptyData(), "2026-12-13", "cigarettes", 1, "08:15");
    data = bump(data, "2026-12-13", "cigarettes", 1, "09:30");
    data = saveDay(data, { date: "2026-12-13", cigarettes: 1 });
    expect(data.days["2026-12-13"].times.cigarettes).toEqual(["08:15"]);
    expect(saveDay(emptyData(), { date: "2026-12-13", habit: 2, times: { habit: ["25:00", "late", "07:00"] } }).days["2026-12-13"].times).toEqual({
      habit: ["07:00"],
    });
  });

  it("counts the taps in three-hour spans", () => {
    let data = bump(emptyData(), "2026-12-12", "habit", 1, "22:30");
    data = bump(data, "2026-12-13", "habit", 1, "23:59");
    data = bump(data, "2026-12-13", "habit", 1, "00:10");
    data = saveDay(data, { date: "2026-12-11", habit: 2 });
    const { spans, timed, total } = hours(data, "habit", "2026-12-07", "2026-12-13");
    expect(spans[7]).toBe(2);
    expect(spans[0]).toBe(1);
    expect({ timed, total }).toEqual({ timed: 3, total: 5 });
  });
});

describe("limits, money and urges", () => {
  it("holds a limit from its week until a later one changes or ends it", () => {
    let data = saveLimit(emptyData(), "2026-11-30", "habit", 20);
    data = saveLimit(data, "2026-12-14", "habit", 15);
    data = saveLimit(data, "2026-12-21", "habit", null);
    expect(limitsFor(data, "2026-11-23")).toEqual({});
    expect(limitsFor(data, "2026-12-07")).toEqual({ habit: 20 });
    expect(limitsFor(data, "2026-12-14")).toEqual({ habit: 15 });
    expect(limitsFor(data, "2026-12-28")).toEqual({});
  });

  it("steps a tapered limit down each week to its floor, and leaves the weeks before alone", () => {
    let data = saveLimit(emptyData(), "2026-11-30", "habit", 20);
    data = saveTaper(data, "2026-12-07", "habit", { step: 3, floor: 10 });
    expect(limitsFor(data, "2026-11-30")).toEqual({ habit: 20 });
    expect(limitsFor(data, "2026-12-07")).toEqual({ habit: 20 });
    expect(limitsFor(data, "2026-12-14")).toEqual({ habit: 17 });
    expect(limitsFor(data, "2026-12-28")).toEqual({ habit: 11 });
    expect(limitsFor(data, "2027-01-04")).toEqual({ habit: 10 });
    expect(limitsFor(data, "2027-03-01")).toEqual({ habit: 10 });
    expect(taperFor(data, "2026-12-14", "habit")).toEqual({ step: 3, floor: 10 });
    expect(taperFor(data, "2026-11-30", "habit")).toBeNull();
  });

  it("starts a taper over from a limit set again, and ends with the limit or on its own", () => {
    let data = saveLimit(emptyData(), "2026-11-30", "habit", 20);
    data = saveTaper(data, "2026-11-30", "habit", { step: 2, floor: 0 });
    data = saveLimit(data, "2026-12-14", "habit", 12);
    expect(limitsFor(data, "2026-12-07")).toEqual({ habit: 18 });
    expect(limitsFor(data, "2026-12-14")).toEqual({ habit: 12 });
    expect(limitsFor(data, "2026-12-21")).toEqual({ habit: 10 });

    // A floor above the limit doesn't raise it.
    expect(limitsFor(saveTaper(data, "2026-12-14", "habit", { step: 2, floor: 30 }), "2026-12-21")).toEqual({ habit: 12 });

    expect(limitsFor(saveTaper(data, "2026-12-21", "habit", null), "2026-12-28")).toEqual({ habit: 10 });
    const ended = saveLimit(data, "2026-12-21", "habit", null);
    expect(limitsFor(ended, "2026-12-28")).toEqual({});
    expect(taperFor(ended, "2026-12-28", "habit")).toBeNull();
  });

  it("carries a changed taper on from where the old one had brought the limit", () => {
    let data = saveLimit(emptyData(), "2026-11-30", "habit", 20);
    data = saveTaper(data, "2026-11-30", "habit", { step: 2, floor: 0 });
    expect(limitsFor(data, "2026-12-14")).toEqual({ habit: 16 });
    data = saveTaper(data, "2026-12-14", "habit", { step: 3, floor: 0 });
    expect(limitsFor(data, "2026-12-14")).toEqual({ habit: 16 });
    expect(limitsFor(data, "2026-12-21")).toEqual({ habit: 13 });
    expect(limitsFor(data, "2026-12-07")).toEqual({ habit: 18 });
  });

  it("reads tapers back, dropping ones that can't step", () => {
    const raw = { tapers: { "2026-12-07": { habit: { step: 2, floor: 5 }, cigarettes: { step: 0, floor: 1 }, softDrinks: null }, nope: { habit: { step: 1, floor: 0 } } } };
    expect(readData(raw).tapers).toEqual({ "2026-12-07": { habit: { step: 2, floor: 5 }, softDrinks: null } });
  });

  it("shows a week's total against its limit", () => {
    let data = saveLimit(emptyData(), "2026-12-07", "habit", 20);
    data = days(data, [["2026-12-08", 14]]);
    const [week] = weeks(data, "2026-12-13");
    expect(week.limits).toEqual({ habit: 20 });
    expect(totalLine("Habit", week.totals.habit, 20, "", week.limits.habit)).toBe("Habit: 14 of 20, down 6");
  });

  it("prices what has a price, and nothing without one", () => {
    const t = { habit: 0, urges: 0, cigarettes: 10, softDrinks: 3, studyMin: 0, exerciseMin: 0 };
    expect(spent(t, {})).toBeNull();
    const data = savePrice(savePrice(emptyData(), "cigarettes", 18), "softDrinks", 40);
    expect(spent(t, data.prices)).toBe(300);
    expect(savePrice(data, "softDrinks", null).prices).toEqual({ cigarettes: 18 });
  });

  it("counts urges acted on against all urges", () => {
    expect(control({ habit: 4, urges: 12 })).toBe("Acted on 4 of 16 urges");
    expect(control({ habit: 4, urges: 0 })).toBeNull();
  });

  it("reads limits and prices back, dropping what's broken", () => {
    const data = readData({ days: {}, limits: { "2026-12-07": { habit: 20.4, cigarettes: "x" }, nope: { habit: 3 } }, prices: { cigarettes: 18, softDrinks: -2 } });
    expect(data.limits).toEqual({ "2026-12-07": { habit: 20 } });
    expect(data.prices).toEqual({ cigarettes: 18 });
  });
});

describe("patterns", () => {
  it("lays out a year of days, Monday on top, with gaps as gaps", () => {
    const data = days(emptyData(), [
      ["2026-12-07", 4],
      ["2026-12-09", 0],
      ["2026-12-10", 1],
    ]);
    const { weeks: grid, max } = heatmap(data, "habit", "2026-12-10");
    expect(grid).toHaveLength(HEATMAP_WEEKS);
    expect(max).toBe(4);
    const last = grid[grid.length - 1];
    expect(last[0]).toMatchObject({ date: "2026-12-07", value: 4, level: 4, before: false });
    expect(last[1]).toMatchObject({ date: "2026-12-08", value: null, before: false });
    expect(last[2]).toMatchObject({ value: 0, level: 0 });
    expect(last[3]).toMatchObject({ value: 1, level: 1 });
    expect(last[4]).toBeNull();
    expect(grid[0][0]).toMatchObject({ before: true });
  });

  it("compares days one way against the rest, once each side has five", () => {
    let data = emptyData();
    for (let i = 0; i < 10; i++) {
      const date = `2026-11-${String(16 + i).padStart(2, "0")}`;
      data = saveDay(data, { date, habit: i < 5 ? 3 : 1, sleptAt: i < 5 ? "01:30" : "23:30" });
    }
    const rows = compare(data, "habit", "2026-11-01", "2026-11-30");
    expect(rows[0]).toEqual({
      yes: { label: "Slept after 01:00", average: 3, days: 5 },
      no: { label: "Slept by 01:00", average: 1, days: 5 },
    });
    expect(compare(data, "habit", "2026-11-20", "2026-11-30").find((r) => r.yes.label.startsWith("Slept"))).toBeUndefined();
  });

  it("counts triggers by days, whatever the case or spacing", () => {
    const data = days(emptyData(), [
      ["2026-12-07", 1, { trigger: "bored after class" }],
      ["2026-12-08", 1, { trigger: "Bored  after class" }],
      ["2026-12-09", 1, { trigger: "late night" }],
    ]);
    expect(triggers(data, "2026-12-01", "2026-12-13")).toEqual([
      { text: "Bored after class", days: 2 },
      { text: "late night", days: 1 },
    ]);
  });
});

describe("CSV import", () => {
  it("reads back what it exported", () => {
    let data = days(emptyData(), [
      ["2026-12-07", 2, { trigger: "=bored", note: 'said "no", then\nwalked', sleptAt: "00:40" }],
      ["2026-12-08", 1],
    ]);
    data = bump(data, "2026-12-08", "urges", 1, "21:15");
    data = saveWeight(data, "2026-12-07", 71.8);
    const parsed = fromCsv("\uFEFF" + toCsv(data));
    expect(parsed).not.toBeNull();
    expect(importCsv(emptyData(), parsed!)).toMatchObject({ days: data.days, weights: data.weights });
  });

  it("reads an export from before the newer columns", () => {
    const old = "date,habit,cigarettes,soft_drinks,study_min,exercise_min,slept_at,trigger,note,week_start,week_weight_kg\r\n2026-12-07,3,4,0,0,30,23:40,bored,,2026-12-07,\r\n";
    expect(fromCsv(old)!.days[0]).toMatchObject({ date: "2026-12-07", habit: 3, urges: 0, cigarettes: 4, exerciseMin: 30, times: {} });
  });

  it("replaces the same dates and keeps the rest", () => {
    const here = days(emptyData(), [
      ["2026-12-07", 9],
      ["2026-12-09", 5],
    ]);
    const parsed = fromCsv(toCsv(days(emptyData(), [["2026-12-07", 1]])))!;
    const merged = importCsv(here, parsed);
    expect(merged.days["2026-12-07"].habit).toBe(1);
    expect(merged.days["2026-12-09"].habit).toBe(5);
  });

  it("refuses a file that isn't one", () => {
    expect(fromCsv("name,amount\r\ntea,10\r\n")).toBeNull();
    expect(fromCsv("")).toBeNull();
  });
});
