import { describe, expect, it } from "vitest";
import { portalMessages, type PortalReport } from "./portal.ts";

const NOW = Date.parse("2027-01-12T18:10:00+05:30");
const report = (at: string, alerts: PortalReport["alerts"] = []): PortalReport => ({ v: 1, at, outcome: "ok", alerts });
const when = { now: NOW, mode: "shadow", hour: 18, date: "2027-01-12" };

describe("portalMessages", () => {
  it("passes on the Mac's alerts, for the Attendance page", () => {
    const alert = { ref: "portal|21CS101T|b|1", title: "DAA: the portal has 1 absence you didn't mark", body: "It's your class on…" };
    expect(portalMessages("1234", report("2027-01-12T18:01:00+05:30", [alert]), when)).toEqual([
      { device_id: "1234", kind: "portal", ref: alert.ref, title: alert.title, body: alert.body, url: "/attendance" },
    ]);
  });

  it("sends a mark's push to Marks", () => {
    const alert = { ref: "portal-marks|21CS204J|f2=10.8/15", title: "DAA FJ-II: 10.8/15 on the portal", body: "Not in AcadKit yet.", url: "/marks" };
    expect(portalMessages("1234", report("2027-01-12T18:01:00+05:30", [alert]), when)[0].url).toBe("/marks");
  });

  it("says nothing with the check off, or from a report too old to matter", () => {
    const alert = { ref: "r", title: "t", body: "b" };
    expect(portalMessages("1234", report("2027-01-12T18:01:00+05:30", [alert]), { ...when, mode: "off" })).toEqual([]);
    expect(portalMessages("1234", report("2027-01-10T18:01:00+05:30", [alert]), when)).toEqual([]);
  });

  it("says once, at 20:00, that the check has stopped", () => {
    const quiet = portalMessages("1234", report("2027-01-11T13:00:00+05:30"), { ...when, hour: 20 });
    expect(quiet).toEqual([expect.objectContaining({ kind: "portal_quiet", ref: "portal_quiet|2027-01-12" })]);
    expect(portalMessages("1234", report("2027-01-11T13:00:00+05:30"), when)).toEqual([]);
    expect(portalMessages("1234", report("2027-01-12T13:00:00+05:30"), { ...when, hour: 20 })).toEqual([]);
  });

  it("asks for the install when the Mac has never checked", () => {
    expect(portalMessages("1234", null, { ...when, hour: 20 })[0].body).toMatch(/mac:install/);
  });
});
