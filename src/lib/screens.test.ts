import { describe, expect, it } from "vitest";
import { movedTo, screenOf, SCREENS, studyPath } from "@/lib/screens";

describe("the five tabs", () => {
  it("own their pages, under their roots and below", () => {
    expect(SCREENS.map((s) => screenOf(s.to))).toEqual(["today", "timetable", "attendance", "marks", "study"]);
    expect(["/deadlines", "/log", "/marks"].map(screenOf)).toEqual(["today", "attendance", "marks"]);
    expect(["/subject/21CSC202J", "/practice/21CSC202J", "/view"].map(screenOf)).toEqual(Array(3).fill("study"));
  });

  it("light no tab for what the corner and the top bar open", () => {
    expect(["/desk", "/desk/2026-11-20", "/desk/event/3", "/desk/practice", "/calendar", "/settings", "/history", "/wrapped", "/electives"].map(screenOf)).toEqual(Array(9).fill(null));
  });

  it("put the study folder on Study", () => {
    expect(studyPath("Operating_Systems/02_Notes")).toBe("/study?dir=Operating_Systems%2F02_Notes");
    expect(studyPath()).toBe("/study");
  });

  it("take an old link to the page it was on, the rest of its query and its hash kept", () => {
    expect(movedTo("/grades")).toBe("/attendance");
    expect(movedTo("/grades", "?show=marks")).toBe("/marks");
    expect(movedTo("/grades", "?from=reminder&show=skips")).toBe("/attendance?from=reminder");
    expect(movedTo("/plan")).toBe("/calendar");
    expect(movedTo("/plan", "?show=runup")).toBe("/desk");
    expect(movedTo("/runup")).toBe("/desk");
    expect(movedTo("/runup/2026-12-03", "?from=push", "#tasks")).toBe("/desk/2026-12-03?from=push#tasks");
    expect(movedTo("/runup/event/ps:ft1")).toBe("/desk/event/ps:ft1");
    expect(movedTo("/plan", "?show=deadlines")).toBe("/deadlines");
    expect(movedTo("/you", "", "#notifications")).toBe("/settings#notifications");
    expect(movedTo("/you", "?show=history")).toBe("/history");
    expect(movedTo("/survival")).toBe("/attendance");
    expect(movedTo("/skips")).toBe("/attendance");
    expect(movedTo("/files", "?dir=Operating_Systems")).toBe("/study?dir=Operating_Systems");
  });

  it("leave the pages that stay where they are", () => {
    expect(["/", "/attendance", "/marks", "/timetable", "/desk", "/desk/2026-11-20", "/settings", "/subject/21CSC202J", "/view"].map((p) => movedTo(p))).toEqual(Array(9).fill(null));
  });

  it("match whole path parts", () => {
    expect(screenOf("/marksheet")).toBeNull();
    expect(screenOf("/somewhere")).toBeNull();
  });
});
