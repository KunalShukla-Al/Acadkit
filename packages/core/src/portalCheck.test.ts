import { describe, expect, it } from "vitest";
import { checkSubject, describeCheck, heldHours, hoursOf, type HeldClass, type PortalReading } from "./portalCheck.ts";

/** One class an hour long on each date, in order. */
const classes = (...statuses: HeldClass["status"][]): HeldClass[] =>
  statuses.map((status, i) => ({
    date: `2027-01-${String(i + 7).padStart(2, "0")}`,
    start_time: "10:00",
    end_time: "10:50",
    status,
  }));

const reading = (at: string, conducted: number, absent: number): PortalReading => ({
  at: `2027-01-${at}+05:30`,
  conducted,
  absent,
});

describe("hoursOf", () => {
  it("counts one hour a period, at least one", () => {
    expect(hoursOf("10:00", "10:50")).toBe(1);
    expect(hoursOf("08:00:00", "09:40:00")).toBe(2);
    expect(hoursOf("10:00", "10:45")).toBe(1);
    expect(hoursOf("10:00", "10:00")).toBe(1);
  });
});

describe("heldHours", () => {
  const timetable = [
    { subject_id: "daa", day_order: 1, start_time: "10:00:00", end_time: "10:50:00" },
    { subject_id: "daa", day_order: 2, start_time: "14:00:00", end_time: "15:40:00" },
    { subject_id: "ai", day_order: 1, start_time: "11:00:00", end_time: "11:50:00" },
  ];
  const dayOrders = { "2027-01-07": 1, "2027-01-08": 2, "2027-01-11": 1 };
  const base = { subjectId: "daa", timetable, dayOrders, from: "2027-01-07", assumePresent: true };

  it("lays the subject's classes out an hour at a time, a lab as two", () => {
    const hours = heldHours({ ...base, attendance: [], now: { date: "2027-01-11", time: "18:00" } });
    expect(hours.map((h) => `${h.date} ${h.start_time} ${h.status}`)).toEqual([
      "2027-01-07 10:00 present",
      "2027-01-08 14:00 present",
      "2027-01-08 14:00 present",
      "2027-01-11 10:00 present",
    ]);
  });

  it("counts a class only once it has ended", () => {
    const hours = heldHours({ ...base, attendance: [], now: { date: "2027-01-11", time: "10:30" } });
    expect(hours).toHaveLength(3);
  });

  it("takes my marks, drops cancelled classes and keeps extra ones", () => {
    const attendance = [
      { subject_id: "daa", date: "2027-01-07", start_time: "10:00:00", end_time: "10:50:00", status: "absent" as const },
      { subject_id: "daa", date: "2027-01-08", start_time: "14:00:00", end_time: "15:40:00", status: "holiday" as const },
      { subject_id: "daa", date: "2027-01-09", start_time: "09:00:00", end_time: "09:50:00", status: "od" as const },
      { subject_id: "ai", date: "2027-01-07", start_time: "11:00:00", end_time: "11:50:00", status: "absent" as const },
    ];
    const hours = heldHours({ ...base, attendance, now: { date: "2027-01-11", time: "18:00" } });
    expect(hours.map((h) => `${h.date} ${h.status}`)).toEqual(["2027-01-07 absent", "2027-01-09 od", "2027-01-11 present"]);
  });

  it("leaves a class unmarked when auto-marking is off", () => {
    const hours = heldHours({ ...base, assumePresent: false, attendance: [], now: { date: "2027-01-07", time: "18:00" } });
    expect(hours.map((h) => h.status)).toEqual(["unmarked"]);
  });

  it("ignores a mark made ahead of the class", () => {
    const attendance = [
      { subject_id: "daa", date: "2027-01-11", start_time: "10:00:00", end_time: "10:50:00", status: "absent" as const },
    ];
    const hours = heldHours({ ...base, attendance, now: { date: "2027-01-08", time: "18:00" } });
    expect(hours.some((h) => h.status === "absent")).toBe(false);
  });
});

describe("checkSubject", () => {
  it("has nothing to say without a reading", () => {
    expect(checkSubject(classes("present"), [])).toBeNull();
  });

  it("treats a teacher who is behind as a match", () => {
    const check = checkSubject(classes("present", "present", "present", "absent"), [reading("10T13:00", 2, 0)])!;
    expect(check.state).toBe("match");
    expect(check.pending).toBe(2);
  });

  it("never counts my absence the portal hasn't reached yet as the portal being kinder", () => {
    const check = checkSubject(classes("present", "present", "absent"), [reading("10T18:00", 2, 0)])!;
    expect(check.state).toBe("match");
  });

  it("matches when the portal's absence is one I marked", () => {
    const check = checkSubject(classes("present", "absent", "present"), [reading("10T18:00", 3, 1)])!;
    expect(check.state).toBe("match");
    expect(check.extra).toBe(0);
  });

  it("pins a wrong absence to the one class entered when it appeared", () => {
    const hours = classes("present", "present", "present", "present", "present");
    const check = checkSubject(hours, [reading("10T13:00", 4, 0), reading("10T18:00", 5, 1)])!;
    expect(check.state).toBe("mismatch");
    expect(check.extra).toBe(1);
    expect(check.suspects).toEqual([hours[4]]);
    expect(check.appeared).toEqual({ after: "2027-01-10T13:00+05:30", by: "2027-01-10T18:00+05:30" });
  });

  it("lists every class of the batch the teacher entered at once", () => {
    const hours = classes("present", "present", "absent", "present", "present");
    const check = checkSubject(hours, [reading("09T13:00", 1, 0), reading("10T13:00", 5, 2)])!;
    expect(check.extra).toBe(1);
    expect(check.suspects).toEqual([hours[1], hours[3], hours[4]]);
  });

  it("names a class only once when it is a two-hour lab", () => {
    const lab: HeldClass = { date: "2027-01-08", start_time: "14:00", end_time: "15:40", status: "present" };
    const check = checkSubject([lab, lab], [reading("08T13:00", 0, 0), reading("08T18:00", 2, 2)])!;
    expect(check.extra).toBe(2);
    expect(check.suspects).toEqual([lab]);
  });

  it("clears itself once the portal agrees again", () => {
    const hours = classes("present", "present");
    const check = checkSubject(hours, [reading("08T13:00", 1, 0), reading("08T18:00", 2, 1), reading("09T13:00", 2, 0)])!;
    expect(check.state).toBe("match");
    expect(check.suspects).toEqual([]);
  });

  it("says when the teacher changed a class already counted", () => {
    const hours = classes("present", "present", "present");
    const check = checkSubject(hours, [reading("09T13:00", 3, 0), reading("09T18:00", 3, 1)])!;
    expect(check.state).toBe("mismatch");
    expect(check.edited).toBe(true);
    expect(check.suspects).toEqual([]);
  });

  it("looks across the whole stretch when the first reading already disagrees", () => {
    const hours = classes("present", "absent", "present");
    const check = checkSubject(hours, [reading("09T13:00", 3, 2)])!;
    expect(check.appeared).toEqual({ after: null, by: "2027-01-09T13:00+05:30" });
    expect(check.suspects).toEqual([hours[0], hours[2]]);
  });

  it("calls an absence over my OD hours a pending OD", () => {
    const check = checkSubject(classes("present", "od", "present"), [reading("10T18:00", 3, 1)])!;
    expect(check.state).toBe("od_pending");
    expect(check.odPending).toBe(1);
    expect(check.extra).toBe(0);
  });

  it("says when the portal counts me present for a class I marked absent", () => {
    const check = checkSubject(classes("absent", "present"), [reading("10T18:00", 2, 0)])!;
    expect(check.state).toBe("portal_kinder");
    expect(check.kinder).toBe(1);
  });

  it("notices the portal counting more hours than I have", () => {
    const check = checkSubject(classes("present"), [reading("10T18:00", 3, 0)])!;
    expect(check.overCounted).toBe(2);
  });

  it("suspects an unmarked class as well as a present one", () => {
    const hours = classes("unmarked");
    const check = checkSubject(hours, [reading("07T13:00", 0, 0), reading("07T18:00", 1, 1)])!;
    expect(check.suspects).toEqual([hours[0]]);
  });

  it("takes readings in any order", () => {
    const hours = classes("present", "present");
    const check = checkSubject(hours, [reading("10T18:00", 2, 1), reading("10T13:00", 1, 0)])!;
    expect(check.suspects).toEqual([hours[1]]);
  });
});

describe("describeCheck", () => {
  const mismatch = (hours: HeldClass[], readings: PortalReading[]) => describeCheck("DAA", checkSubject(hours, readings)!);

  it("names the class when there's one", () => {
    const said = mismatch(classes("present", "present"), [reading("08T13:00", 1, 0), reading("08T18:00", 2, 1)])!;
    expect(said.title).toBe("DAA: the portal has 1 absence you didn't mark");
    expect(said.body).toMatch(/^It's your class on Fri, 8 Jan, 10:00 AM, which you marked present\.$/);
  });

  it("lists a few and counts many", () => {
    const few = mismatch(classes("present", "present", "present"), [reading("07T13:00", 0, 0), reading("09T18:00", 3, 1)])!;
    expect(few.body).toMatch(/^It's one of your classes on Thu, 7 Jan, 10:00 AM; Fri, 8 Jan/);
    const many = mismatch(classes(...Array(6).fill("present")), [reading("13T18:00", 6, 2)])!;
    expect(many.body).toBe("They're among 6 classes you marked present.");
  });

  it("says a changed class plainly", () => {
    const said = mismatch(classes("present"), [reading("07T13:00", 1, 0), reading("07T18:00", 1, 1)])!;
    expect(said.body).toBe("The teacher changed a class the portal had already counted.");
  });

  it("words OD and the kinder portal, and stays quiet on a match", () => {
    expect(describeCheck("AI", checkSubject(classes("od"), [reading("07T18:00", 1, 1)])!)).toEqual({
      title: "AI: OD not approved yet",
      body: "The portal still counts 1 OD hour as absent.",
    });
    expect(describeCheck("AI", checkSubject(classes("absent"), [reading("07T18:00", 1, 0)])!)?.body).toBe(
      "1 hour you marked absent shows present on the portal."
    );
    expect(describeCheck("AI", checkSubject(classes("present"), [reading("07T18:00", 1, 0)])!)).toBeNull();
  });
});
