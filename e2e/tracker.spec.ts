import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** The fixtures' today is Wednesday 7 Oct 2026, so this week is Mon 5 to Wed 7 Oct so far. */
const bar = (page: Page) => page.getByRole("navigation", { name: "Primary" }).last();

/** The button beside Today's greeting. */
async function openTracker(page: Page) {
  await page.getByRole("link", { name: "Tracker" }).click();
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
  await page.getByRole("textbox", { name: "Study, minutes" }).fill("90");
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
  await expect(page.getByRole("textbox", { name: "Study, minutes" })).toHaveValue("90");
  await expect(page.getByRole("textbox", { name: "Walk/exercise, minutes" })).toHaveValue("30");
  await expect(page.getByLabel("Trigger")).toHaveValue("bored after class");

  await page.getByRole("tab", { name: "Week" }).click();
  const week = page.getByRole("region", { name: "Week of 5 Oct" });
  await expect(week.getByRole("listitem")).toHaveText(["Habit: 3", "Cigarettes: 1", "Soft drinks: 0", "Study: 90 min", "Walk/exercise: 30 min"]);
  await week.getByRole("textbox", { name: /^Weight/ }).fill("71.8");
  await week.getByRole("textbox", { name: /^Weight/ }).press("Enter");
  await expect(week.getByRole("textbox", { name: /^Weight/ })).toHaveValue("71.8");
  await expect(page.getByRole("img", { name: /Habit by week\. 5 Oct: 3 so far/ })).toBeVisible();

  await page.getByRole("tab", { name: "History" }).click();
  const days = page.getByRole("list", { name: "Days logged" }).getByRole("listitem");
  await expect(days).toHaveCount(2);
  await expect(days.first()).toContainText("Habit 2 · Cigarettes 1 · Soft drinks 0 · Study 90 min · Walk 30 min · slept 23:40");
  await expect(days.first()).toContainText("bored after class");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv.replace(/^\uFEFF/, "").split("\r\n")).toEqual([
    "date,habit,cigarettes,soft_drinks,study_min,exercise_min,slept_at,trigger,note,week_start,week_weight_kg",
    "2026-10-05,1,0,0,0,0,,,,2026-10-05,71.8",
    "2026-10-07,2,1,0,90,30,23:40,bored after class,,2026-10-05,71.8",
    "",
  ]);

  // Opening a day from History edits it.
  await days.last().click();
  await expect(page).toHaveURL("/tracker/day/2026-10-05");

  expect(sent.filter((s) => /bored after class|tracker/i.test(s))).toEqual([]);
});

test("Face ID or Touch ID locks the tracker, and only a verified face or finger opens it", async ({ signedIn: page, browserName }) => {
  test.skip(browserName !== "chromium", "The stand-in for Face ID is Chromium's virtual authenticator");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });

  await openTracker(page);
  await page.getByRole("tab", { name: "History" }).click();
  await page.getByRole("button", { name: "Lock with Face ID or Touch ID" }).click();
  // Turning it on from inside keeps the section open.
  await expect(page.getByRole("button", { name: "Turn off the lock" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("tab", { name: "History" })).toHaveCount(0);
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
  await page.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("That didn't unlock it. Try again.");

  await cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true });
  await page.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(page.getByRole("button", { name: "Turn off the lock" })).toBeVisible();

  // Leaving the section locks it again.
  await bar(page).getByRole("link", { name: "Today" }).click();
  await openTracker(page);
  await expect(page.getByRole("button", { name: "Unlock", exact: true })).toBeVisible();
});
