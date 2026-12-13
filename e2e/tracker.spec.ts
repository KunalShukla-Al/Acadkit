import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** The fixtures' today is Wednesday 7 Oct 2026, so this week is Mon 5 to Wed 7 Oct so far. */
const corner = (page: Page) => page.getByRole("button", { name: /Calendar\. Hold for/ });

/** A held corner opens the menu; a right-click is what a held finger sends. */
async function openFromCorner(page: Page, name: RegExp) {
  await corner(page).click({ button: "right" });
  await page.getByRole("dialog", { name: "More" }).getByRole("button", { name }).click();
}

async function openTracker(page: Page) {
  await openFromCorner(page, /^tracker$/i);
  await expect(page).toHaveURL("/tracker");
}

/** The dates the tracker's own IndexedDB database holds right now. */
const savedDays = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const open = indexedDB.open("acadkit-tracker", 1);
        open.onsuccess = () => {
          const get = open.result.transaction("kv").objectStore("kv").get("tracker");
          get.onsuccess = () => resolve(Object.keys(get.result ? JSON.parse(get.result).days : {}).sort());
        };
      })
  );

test("a day logged in the tracker stays after a restart, adds up by week, exports, and never leaves the device", async ({ signedIn: page }) => {
  // Everything the page sends past its own origin from here on, to check none of it carries an entry.
  const sent: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://localhost:5173/")) sent.push(`${r.url()} ${r.postData() ?? ""}`);
  });

  await openTracker(page);
  await page.getByRole("button", { name: "Habit, plus one" }).click();
  await page.getByRole("button", { name: "Habit, plus one" }).click();
  await page.getByRole("button", { name: "Habit, plus one" }).click();
  await page.getByRole("button", { name: "Habit, minus one" }).click();
  await page.getByRole("button", { name: "Cigarettes, plus one" }).click();
  await page.getByRole("textbox", { name: "Walk/exercise, minutes" }).fill("30");
  await page.getByLabel("Slept at").fill("23:40");
  await page.getByLabel("Trigger").fill("bored after class");
  await expect(page.getByRole("textbox", { name: "Habit" })).toHaveValue("2");

  // An earlier day, picked by its date.
  await page.getByLabel("Date").fill("2026-10-05");
  await expect(page).toHaveURL("/tracker/day/2026-10-05");
  await page.getByRole("button", { name: "Habit, plus one" }).click();
  await expect(page.getByText("Logged", { exact: true })).toBeVisible();
  await expect.poll(() => savedDays(page)).toEqual(["2026-10-05", "2026-10-07"]);

  await page.reload();
  await expect(page.getByRole("textbox", { name: "Habit" })).toHaveValue("1");
  await page.getByRole("tab", { name: "Today" }).click();
  await expect(page.getByRole("textbox", { name: "Habit" })).toHaveValue("2");
  await expect(page.getByRole("textbox", { name: "Cigarettes" })).toHaveValue("1");
  await expect(page.getByRole("textbox", { name: "Walk/exercise, minutes" })).toHaveValue("30");
  await expect(page.getByLabel("Trigger")).toHaveValue("bored after class");

  await page.getByRole("tab", { name: "Week" }).click();
  const week = page.getByRole("region", { name: "Week of 5 Oct" });
  await expect(week.getByRole("listitem")).toHaveText(["Habit: 3", "Cigarettes: 1", "Soft drinks: 0", "Walk/exercise: 30 min"]);
  await week.getByRole("textbox", { name: /^Weight/ }).fill("71.8");
  await week.getByRole("textbox", { name: /^Weight/ }).press("Enter");
  await expect(week.getByRole("textbox", { name: /^Weight/ })).toHaveValue("71.8");
  await expect(page.getByRole("img", { name: /Habit by week\. 5 Oct: 3 so far/ })).toBeVisible();

  await page.getByRole("tab", { name: "History" }).click();
  const days = page.getByRole("list", { name: "Days logged" }).getByRole("listitem");
  await expect(days).toHaveCount(2);
  await expect(days.first()).toContainText("Habit 2 · Cigarettes 1 · Soft drinks 0 · 30 min · slept 23:40");
  await expect(days.first()).toContainText("bored after class");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv.replace(/^\uFEFF/, "").split("\r\n")).toEqual([
    "date,habit,cigarettes,soft_drinks,exercise_min,slept_at,trigger,note,week_start,week_weight_kg",
    "2026-10-05,1,0,0,0,,,,2026-10-05,71.8",
    "2026-10-07,2,1,0,30,23:40,bored after class,,2026-10-05,71.8",
    "",
  ]);

  // Opening a day from History edits it.
  await days.last().click();
  await expect(page).toHaveURL("/tracker/day/2026-10-05");

  expect(sent.filter((s) => /bored after class|tracker/i.test(s))).toEqual([]);
});

test("a PIN locks the tracker, and only that PIN opens it", async ({ signedIn: page }) => {
  await openTracker(page);
  await page.getByRole("tab", { name: "History" }).click();
  await page.getByRole("button", { name: "Lock with a PIN" }).click();
  await page.getByLabel("New PIN, 4 to 8 digits").fill("4821");
  await page.getByLabel("The same PIN again").fill("4821");
  await page.getByRole("button", { name: "Save PIN" }).click();
  // Setting it from inside keeps the section open.
  await expect(page.getByRole("button", { name: "Change PIN" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("tab", { name: "History" })).toHaveCount(0);
  await page.getByLabel("PIN", { exact: true }).fill("1111");
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.getByRole("alert")).toHaveText("That PIN doesn't match.");

  await page.getByLabel("PIN", { exact: true }).fill("4821");
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.getByRole("button", { name: "Change PIN" })).toBeVisible();

  // Leaving the section locks it again.
  await openFromCorner(page, /^settings$/i);
  await expect(page).toHaveURL("/settings");
  await openTracker(page);
  await expect(page.getByLabel("PIN", { exact: true })).toBeVisible();
});
