import type { Page } from "@playwright/test";
import { expect, MOCK_API, serverRows, test, TODAY, waitForLaunch } from "./fixtures";

/** Today reads as one list of the day's classes, the minutes on the row they describe. */

/** A class's row on Today, found by the subject link inside it. */
const row = (page: Page, name: string) =>
  page
    .getByRole("link", { name, exact: true })
    .first()
    .locator("xpath=ancestor::div[contains(@class, 'rounded-2xl')][1]");

async function at(page: Page, when: string) {
  await page.clock.setFixedTime(new Date(when));
  await page.goto("/");
  await waitForLaunch(page);
}

test("before the first class, the first row is next and says when", async ({ signedIn: page }) => {
  const first = row(page, "Transforms & Boundary Value Problems");
  await expect(first).toContainText("next");
  await expect(first).toContainText("30 min");
  // No strip above the list repeating the next class.
  await expect(page.getByText(/^(Up next|Next|next sentence)$/)).toHaveCount(0);
});

test("during a class, its row is now with the minutes left, and the next row counts down", async ({ signedIn: page }) => {
  await at(page, `${TODAY}T08:20:00+05:30`);
  const now = row(page, "Transforms & Boundary Value Problems");
  await expect(now).toContainText("now");
  await expect(now).toContainText("30 min");
  const next = row(page, "Fundamentals of Data Science");
  await expect(next).toContainText("next");
  await expect(next).toContainText("30 min");
});

test("after the last class, Today moves on to the next day's list", async ({ signedIn: page }) => {
  await at(page, `${TODAY}T18:00:00+05:30`);
  await expect(page.getByRole("heading", { name: /Thursday, 8 October/ })).toBeVisible();
  await expect(page.getByText(/^(now|next)$/)).toHaveCount(0);
});

test("the next test shows once on Today, in its countdown and not again in the list", async ({ signedIn: page }) => {
  // The seeded test, worth marks, two days out.
  const deadlines = await serverRows<{ id: string; type: string; due_date: string }>(page.request, "deadlines");
  const exam = deadlines.find((d) => d.type === "exam")!;
  await page.request.patch(`${MOCK_API}/deadlines?id=eq.${exam.id}`, { data: { max_marks: 50 } });
  const day = new Date(exam.due_date);
  day.setDate(day.getDate() - 2);
  await at(page, `${day.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}T07:30:00+05:30`);
  await expect(page.getByText("· out of 50")).toBeVisible();
  // Its row in the list would be named for its subject.
  await expect(page.getByRole("button", { name: "Mark Transforms & Boundary Value Problems done" })).toHaveCount(0);
});
