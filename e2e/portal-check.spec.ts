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
  await expect(page.getByText(/^Your Mac checks your marks against the portal at 1\sPM and 6\sPM and tells you what differs\. Nothing else changes\.$/)).toBeVisible();
  await expect.poll(async () => (await serverRows<{ portal_check: string }>(page.request, "settings"))[0].portal_check).toBe("shadow");

  await page.goto("/attendance");
  await expect(card(page)).toContainText("1 subject differs from the portal");
});
