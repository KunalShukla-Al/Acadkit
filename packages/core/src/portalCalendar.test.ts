import { describe, expect, it } from "vitest";
import { buildEffectiveMap, getDayInfo, semesterWindow } from "./calendar.ts";
import { addDays } from "./dates.ts";
import {
  absorbed,
  collegeCalendar,
  describeCalendar,
  lastWorkingDay,
  planCalendar,
  problemsWithCalendar,
  remarkCovers,
  type PortalDay,
} from "./portalCalendar.ts";

const LAST = "Last working Day - B.Tech - I,II,III,IV (Year) / M.Tech (Int) - I,II,III,IV,V (Year)";

/** A synthetic fortnight, Mon 4 Jan to Fri 15 Jan 2027: `orders` gives each date its day order, a string its holiday. */
function fortnight(orders: Record<string, number | string>, remarks: Record<string, string> = {}): PortalDay[] {
  const days: PortalDay[] = [];
  for (let d = "2027-01-04"; d <= "2027-01-15"; d = addDays(d, 1)) {
    const o = orders[d];
    const working = typeof o === "number";
    days.push({
      date: d,
      working,
      dayOrder: working ? o : null,
      remark: remarks[d] ?? (typeof o === "string" ? o : null),
    });
  }
  return days;
}

const ROTATION: Record<string, number | string> = {
  "2027-01-04": 1,
  "2027-01-05": 2,
  "2027-01-06": 3,
  "2027-01-07": 4,
  "2027-01-08": 5,
  "2027-01-11": 1,
  "2027-01-12": "Pongal - Holiday",
  "2027-01-13": 2,
  "2027-01-14": 3,
  "2027-01-15": 4,
};
const READ = "2027-01-04T18:02:00+05:30";

describe("problemsWithCalendar", () => {
  it("passes a whole, ordered calendar", () => {
    expect(problemsWithCalendar(fortnight(ROTATION))).toEqual([]);
  });

  it("holds a calendar that is empty, skips days or misreads an order", () => {
    expect(problemsWithCalendar([])).toEqual(["the calendar was empty"]);
    const days = fortnight(ROTATION);
    expect(problemsWithCalendar([days[0], days[2]])).toEqual(["it skips from 2027-01-04 to 2027-01-06"]);
    expect(problemsWithCalendar([{ ...days[0], dayOrder: 7 }])).toEqual(["2027-01-04 reads Day 7"]);
    expect(problemsWithCalendar([{ ...days[0], working: false }])).toEqual(["2027-01-04 is a holiday with Day 1", "it has no class days"]);
  });
});

describe("whose last working day", () => {
  it("reads the planner's B.Tech years", () => {
    expect(remarkCovers(LAST, 2)).toBe(true);
    expect(remarkCovers("Last Working Day - B. Arch - II,III,IV,V / B. Des - III,IV", 2)).toBe(false);
  });

  it("reads the portal's UG and PG remarks", () => {
    expect(remarkCovers("Last Working Day - UG First Year", 2)).toBe(false);
    expect(remarkCovers("Last Working Day - UG First Year", 1)).toBe(true);
    expect(remarkCovers("Last Working Day - UG (Except First Year)", 2)).toBe(true);
    expect(remarkCovers("Last Working Day - PG", 2)).toBe(false);
  });

  it("finds the day whose remark covers my year, or none", () => {
    const days = fortnight(ROTATION, { "2027-01-13": "Last Working Day - UG First Year", "2027-01-15": LAST });
    expect(lastWorkingDay(days, 2)).toBe("2027-01-15");
    expect(lastWorkingDay(days, 1)).toBe("2027-01-15");
    expect(lastWorkingDay(fortnight(ROTATION), 2)).toBeNull();
  });
});

describe("collegeCalendar", () => {
  it("keeps each class day's order and each weekday holiday's name", () => {
    const cal = collegeCalendar(fortnight({ ...ROTATION, "2027-01-09": 2, "2027-01-08": "-" }), "FET Template", READ);
    expect(cal.days["2027-01-04"]).toBe(1);
    // A Saturday the college works keeps its order; a bare holiday is "Holiday".
    expect(cal.days["2027-01-09"]).toBe(2);
    expect(cal.holidays).toEqual({ "2027-01-08": "Holiday", "2027-01-12": "Pongal" });
  });
});

describe("the core calendar with a college calendar", () => {
  const calendar = collegeCalendar(fortnight({ ...ROTATION, "2027-01-09": 2 }), "FET Template", READ);
  const window = semesterWindow({ sem_start: "2027-01-04", sem_end: "2027-01-15", calendar });

  it("takes the college's orders, holidays and working Saturdays", () => {
    expect(getDayInfo("2027-01-11", [], window).dayOrder).toBe(1);
    expect(getDayInfo("2027-01-12", [], window)).toMatchObject({ kind: "official-holiday", holidayName: "Pongal" });
    expect(getDayInfo("2027-01-09", [], window)).toMatchObject({ kind: "working", dayOrder: 2 });
    expect(getDayInfo("2027-01-10", [], window).kind).toBe("weekend");
  });

  it("still lets a declared holiday shift the college's orders forward", () => {
    const map = buildEffectiveMap([{ date: "2027-01-13", name: "Rain" }], window);
    expect(map["2027-01-13"]).toBeUndefined();
    expect(map["2027-01-14"]).toBe(2);
    expect(map["2027-01-15"]).toBe(3);
  });
});

describe("planCalendar", () => {
  const pongal = [{ date: "2027-01-12", name: "Pongal" }];
  const rotationWindow = { start: "2027-01-04", end: "2027-01-15" };

  it("absorbs a declared holiday the college lists, and changes nothing when the two agree", () => {
    const plan = planCalendar({
      days: fortnight(ROTATION, { "2027-01-15": LAST }),
      template: "FET Template",
      readAt: READ,
      year: 2,
      today: "2027-01-04",
      window: rotationWindow,
      declared: pongal,
    });
    expect(plan).toMatchObject({ start: "2027-01-04", end: "2027-01-15", endNamed: true, first: true, changes: [], earlier: 0 });
    expect(plan.absorbed).toEqual(pongal);
    expect(describeCalendar(plan, true)).toEqual({
      title: "The college calendar for this semester is out",
      body: "Classes 4 Jan to 15 Jan, 1 holiday. AcadKit follows it now.",
    });
  });

  it("names each day ahead that would read differently once the college moves a holiday", () => {
    const stored = collegeCalendar(fortnight(ROTATION), "FET Template", READ);
    const moved = { ...ROTATION, "2027-01-12": 2, "2027-01-13": "Thaipoosam - Holiday" };
    const plan = planCalendar({
      days: fortnight(moved, { "2027-01-15": LAST }),
      template: "FET Template",
      readAt: READ,
      year: 2,
      today: "2027-01-11",
      window: { start: "2027-01-04", end: "2027-01-15", calendar: stored },
      declared: [],
    });
    expect(plan.first).toBe(false);
    expect(plan.changes).toEqual([
      { date: "2027-01-12", was: "Pongal", now: "Day 2" },
      { date: "2027-01-13", was: "Day 2", now: "Thaipoosam" },
    ]);
    expect(describeCalendar(plan, false)).toEqual({
      title: "The college calendar changed 2 days",
      body: "Tue, 12 Jan: Pongal → Day 2; Wed, 13 Jan: Day 2 → Thaipoosam. AcadKit follows it once the check is on.",
    });
  });

  it("keeps a holiday I declared that the college hasn't listed yet", () => {
    const stored = collegeCalendar(fortnight(ROTATION), "FET Template", READ);
    const rain = [{ date: "2027-01-14", name: "Rain" }];
    const plan = planCalendar({
      days: fortnight(ROTATION, { "2027-01-15": LAST }),
      template: "FET Template",
      readAt: READ,
      year: 2,
      today: "2027-01-04",
      window: { start: "2027-01-04", end: "2027-01-15", calendar: stored },
      declared: rain,
    });
    expect(plan.absorbed).toEqual([]);
    expect(plan.changes).toEqual([]);
    expect(describeCalendar(plan, true)).toBeNull();
    expect(absorbed(rain, stored)).toEqual([]);
  });

  it("counts earlier days apart, and keeps AcadKit's end when no remark names mine", () => {
    const plan = planCalendar({
      days: fortnight({ ...ROTATION, "2027-01-05": "Rain - Holiday", "2027-01-06": 2, "2027-01-07": 3 }),
      template: "FET Template",
      readAt: READ,
      year: 2,
      today: "2027-01-11",
      window: rotationWindow,
      declared: pongal,
    });
    expect(plan).toMatchObject({ end: "2027-01-15", endNamed: false });
    expect(plan.earlier).toBe(3);
    expect(describeCalendar(plan, false)?.body).toBe(
      "Classes from 4 Jan, 2 holidays. It doesn't name your year's last working day, so the semester still ends 15 Jan. AcadKit follows it once the check is on."
    );
  });
});
