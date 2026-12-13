import { describe, expect, it } from "vitest";
import { bump, change, emptyData, totalLine, readData, removeDay, reviewDue, saveDay, saveWeight, startDate, toCsv, weekOf, weeks, type TrackerData } from "./tracker";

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
      cigarettes: 4,
      softDrinks: 0,
      studyMin: 0,
      exerciseMin: 0,
      sleptAt: "23:40",
      trigger: "bored after class",
      note: "",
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
      firstWeek: { start: "2026-12-07", habit: 8 },
      lastWeek: { start: "2027-01-04", habit: 3 },
    });
  });

  it("goes away once marked done", () => {
    expect(reviewDue({ ...data, reviewedAt: "2027-01-13" }, "2027-01-20")).toBeNull();
    expect(reviewDue(emptyData(), "2027-01-20")).toBeNull();
  });
});

describe("CSV export", () => {
  it("writes every entry oldest first, with its week's weight", () => {
    let data = days(emptyData(), [
      ["2026-12-13", 3, { cigarettes: 4, studyMin: 120, sleptAt: "23:40", trigger: "bored after class" }],
      ["2026-12-07", 1, { note: 'said "no", went for a walk\nfelt fine' }],
    ]);
    data = saveWeight(data, "2026-12-07", 71.8);
    expect(toCsv(data).split("\r\n")).toEqual([
      "date,habit,cigarettes,soft_drinks,study_min,exercise_min,slept_at,trigger,note,week_start,week_weight_kg",
      '2026-12-07,1,0,0,0,0,,,"said ""no"", went for a walk\nfelt fine",2026-12-07,71.8',
      "2026-12-13,3,4,0,120,0,23:40,bored after class,,2026-12-07,71.8",
      "",
    ]);
  });

  it("keeps a spreadsheet from running text as a formula", () => {
    const data = saveDay(emptyData(), { date: "2026-12-13", trigger: "=HYPERLINK(1)", note: "-tired" });
    expect(toCsv(data)).toContain(",'=HYPERLINK(1),'-tired,");
  });
});
