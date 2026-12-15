import type { Page } from "@playwright/test";
import { expect, MOCK_API, serverRows, test } from "./fixtures";

// Attendance's portal check card and its Settings switch (scripts/portal-check.mjs writes <pin>/portal-check.json).
const STORAGE = MOCK_API.replace("/rest/v1", "/storage/v1/object/study-files/1234");
const AT = "2026-10-06T18:02:00+05:30";

async function mode(page: Page, portal_check: "off" | "shadow" | "on") {
  const [settings] = await serverRows<{ id: string }>(page.request, "settings");
  await page.request.patch(`${MOCK_API}/settings?id=eq.${settings.id}`, { data: { portal_check } });
}

async function report(page: Page, over: Record<string, unknown> = {}) {
  const [dsa, os] = await serverRows<{ id: string; code: string }>(page.request, "subjects");
  const reading = (conducted: number, absent: number) => ({ conducted, absent, percentage: ((conducted - absent) / conducted) * 100 });
  await page.request.post(`${STORAGE}/portal-check.json`, {
    data: {
      v: 1,
      at: AT,
      mode: "shadow",
      outcome: "ok",
      note: null,
      unmatched: [],
      subjects: [
        {
          code: dsa.code,
          id: dsa.id,
          label: "DSA",
          reading: reading(20, 3),
          check: { state: "mismatch" },
          said: {
            title: "DSA: the portal has 1 absence you didn't mark",
            body: "It's your class on Mon, 5 Oct, 10:00 AM, which you marked present.",
          },
        },
        { code: os.code, id: os.id, label: "OS", reading: reading(20, 0), check: { state: "match" }, said: null },
      ],
      ...over,
    },
  });
}

const card = (page: Page) => page.getByRole("region", { name: "Portal check" });

test("in the shadow week, Attendance names the subject and the class the portal counts differently", async ({ signedIn: page }) => {
  await mode(page, "shadow");
  await report(page);
  await page.goto("/attendance");
  await expect(card(page)).toContainText(/portal check · shadow week/i);
  await expect(card(page)).toContainText("1 subject differs from the portal");
  await expect(card(page)).toContainText("DSA: the portal has 1 absence you didn't mark");
  await expect(card(page)).toContainText("It's your class on Mon, 5 Oct, 10:00 AM, which you marked present.");
  await expect(card(page)).not.toContainText("OS");
  await expect(card(page)).toContainText("Checked yesterday, 6:02 PM");
});

test("a sign-in Google wants comes first", async ({ signedIn: page }) => {
  await mode(page, "shadow");
  await report(page, { outcome: "signed_out", subjects: [] });
  await page.goto("/attendance");
  await expect(card(page)).toContainText("Sign in to the portal again: on your Mac, open AcadKit Browser.");
  await expect(card(page)).toContainText("Tried yesterday, 6:02 PM");
});

test("with the check on, my marks set the number and the portal's sits beside it", async ({ signedIn: page }) => {
  await mode(page, "on");
  await report(page, { mode: "on" });
  await page.goto("/attendance");
  await expect(card(page)).not.toContainText(/shadow week/i);
  await expect(card(page)).toContainText(/DSA: yours \d+% · portal 85%/);
});

test("Settings turns the check on and off, and off hides the card", async ({ signedIn: page }) => {
  await report(page);
  await page.goto("/attendance");
  await expect(card(page)).toHaveCount(0);

  await page.goto("/settings");
  const tabs = page.getByRole("tablist").filter({ has: page.getByRole("tab", { name: "Shadow" }) });
  await tabs.getByRole("tab", { name: "Shadow" }).click();
  await expect(page.getByText("Your Mac checks your attendance, calendar, marks, end-sems and results against the portal, and tells you what differs. Nothing else changes.")).toBeVisible();
  await expect.poll(async () => (await serverRows<{ portal_check: string }>(page.request, "settings"))[0].portal_check).toBe("shadow");

  await page.goto("/attendance");
  await expect(card(page)).toContainText("1 subject differs from the portal");
});

const marks = (dsa: { code: string; id: string }, checks: unknown[]) => ({
  at: AT,
  outcome: "ok",
  note: null,
  unmatched: [],
  subjects: [{ code: dsa.code, id: dsa.id, label: "DSA", total: { obtained: 14.9, max: 30 }, checks }],
});
const markCheck = (label: string, state: string, title: string, body: string, over: Record<string, unknown> = {}) => ({
  label,
  key: label,
  portal: { label, obtained: 10.8, max: 15, enteredOn: "2026-10-05" },
  mine: null,
  state,
  fresh: false,
  said: { title, body },
  ...over,
});

test("Marks names each mark that differs from the portal, and each the portal has that AcadKit doesn't", async ({ signedIn: page }) => {
  await mode(page, "shadow");
  const [dsa] = await serverRows<{ id: string; code: string }>(page.request, "subjects");
  await report(page, {
    marks: marks(dsa, [
      markCheck("LLJ-I", "new", "DSA LLJ-I: 4.1/8 on the portal", "Not in AcadKit yet. Entered 5 Oct."),
      markCheck("FJ-II", "differs", "DSA FJ-II: the portal has 10.8/15", "You entered 9/15. Entered 5 Oct.", { mine: { id: "m", obtained: 9, max: 15, source: "manual" } }),
    ]),
  });
  await page.goto("/marks");
  const card = page.getByRole("region", { name: "Portal marks" });
  await expect(card).toContainText(/portal marks · shadow week/i);
  await expect(card).toContainText("1 mark differs from the portal");
  await expect(card.getByRole("listitem")).toHaveText([
    "DSA FJ-II: the portal has 10.8/15You entered 9/15. Entered 5 Oct.",
    "DSA LLJ-I: 4.1/8 on the portalNot in AcadKit yet. Entered 5 Oct.",
  ]);
  await expect(card).toContainText("Read yesterday, 6:02 PM · once a day");
});

test("Marks shows no portal card before the Mac first reads the marks", async ({ signedIn: page }) => {
  await mode(page, "shadow");
  await report(page);
  await page.goto("/marks");
  await expect(page.getByRole("heading", { name: /marks/i }).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Portal marks" })).toHaveCount(0);
});

test("Calendar names each day ahead that the college calendar would change", async ({ signedIn: page }) => {
  await mode(page, "shadow");
  await report(page, {
    calendar: {
      at: AT,
      outcome: "ok",
      note: null,
      template: "FET Template",
      start: "2026-07-21",
      end: "2026-11-20",
      endNamed: true,
      holidays: 9,
      first: false,
      changes: [{ date: "2026-10-09", was: "Day 4", now: "Ayudha Pooja" }],
      earlier: 0,
      absorbed: ["2026-08-24"],
      applied: false,
      said: null,
    },
  });
  await page.goto("/calendar");
  const card = page.getByRole("region", { name: "College calendar" });
  await expect(card).toContainText(/college calendar · shadow week/i);
  await expect(card).toContainText("1 day ahead differs from the college calendar");
  await expect(card.getByRole("listitem")).toHaveText([
    "Classes 21 Jul to 20 Nov, 9 holidays.",
    "Fri, 9 Oct: Day 4 → Ayudha Pooja",
    "1 of your declared days is on it. AcadKit drops it once the check is on.",
  ]);
  await expect(card).toContainText("Read yesterday, 6:02 PM · FET calendar");

  await mode(page, "off");
  await page.reload();
  await expect(page.getByRole("heading", { name: /calendar/i }).first()).toBeVisible();
  await expect(card).toHaveCount(0);
});

test("Deadlines lists each end-sem on the portal with its hall and seat, and one that differs from mine", async ({ signedIn: page }) => {
  await mode(page, "shadow");
  const [dsa, os] = await serverRows<{ id: string; code: string }>(page.request, "subjects");
  const exam = (code: string, date: string, hall: string | null, seat: string | null) => ({ code, date, session: "AN", start: "14:00", end: "17:00", hall, seat });
  await report(page, {
    exams: {
      at: AT,
      outcome: "ok",
      note: null,
      unmatched: [],
      exams: [
        { code: os.code, id: os.id, label: "OS", portal: exam(os.code, "2026-11-30", "H101", "14"), mine: null, state: "match", seats: false, said: null },
        {
          code: dsa.code,
          id: dsa.id,
          label: "DSA",
          portal: exam(dsa.code, "2026-11-27", null, null),
          mine: { id: "d", due_date: "2026-11-26T08:30:00.000Z", fromPortal: false, source: null },
          state: "differs",
          seats: false,
          said: { title: "DSA end-sem: the portal says Fri, 27 Nov", body: "You have it on Thu, 26 Nov. Yours stays." },
        },
      ],
    },
  });
  await page.goto("/deadlines");
  const card = page.getByRole("region", { name: "Exam timetable" });
  await expect(card).toContainText(/exam timetable · shadow week/i);
  await expect(card).toContainText("1 end-sem differs from the portal");
  await expect(card.getByRole("listitem")).toHaveText([
    "DSA end-sem: the portal says Fri, 27 NovYou have it on Thu, 26 Nov. Yours stays.",
    "OS end-sem: Mon, 30 Nov, 2:00 PM to 5:00 PMHall H101, seat 14.",
  ]);
  await expect(card).toContainText("Read yesterday, 6:02 PM · once a day");
});

test("History says when a semester's official grades differ from the archive, with the portal's CGPA", async ({ signedIn: page }) => {
  await mode(page, "shadow");
  await report(page, {
    results: {
      at: AT,
      outcome: "ok",
      note: null,
      semesters: [
        {
          semester: 3,
          sgpa: 7.5,
          archive: { id: "a3", label: "Semester 3", sgpa: 5.1 },
          changes: [{ code: "21CSC201J", label: "DSA", was: "B", now: "A" }],
          grades: [],
          state: "differs",
          said: { title: "Semester 3 results: SGPA 7.5", body: "AcadKit had 5.1. DSA A (had B)." },
        },
      ],
      cgpa: 7.95,
      credits: { registered: 63, earned: 63, required: 163 },
      provisional: { held: null, out: false },
    },
  });
  await page.goto("/history");
  const card = page.getByRole("region", { name: "Results" });
  await expect(card).toContainText(/results · shadow week/i);
  await expect(card).toContainText("Semester 3: the official grades aren't in your archive");
  await expect(card.getByRole("listitem")).toHaveText([
    "Semester 3 results: SGPA 7.5AcadKit had 5.1. DSA A (had B).",
    "CGPA 7.95 on the portal63 of 163 credits earned.",
  ]);
  await expect(card).toContainText("Read yesterday, 6:02 PM · daily in January, June and July");
});
