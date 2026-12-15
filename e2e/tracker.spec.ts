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

/** What the tracker's database holds under `key`, as stored. */
const stored = (page: Page, key: string) =>
  page.evaluate(
    (key) =>
      new Promise<string | null>((resolve) => {
        const open = indexedDB.open("acadkit-tracker", 1);
        open.onsuccess = () => {
          const get = open.result.transaction("kv").objectStore("kv").get(key);
          get.onsuccess = () => resolve((get.result as string | undefined) ?? null);
        };
      }),
    key
  );

test("a day logged in the tracker stays after a restart, adds up by week, shows its patterns, exports and imports, and never leaves the device", async ({ signedIn: page }) => {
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
  await page.getByRole("button", { name: "Urge, didn't act, plus one" }).click();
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
  // Today's trigger comes back as a chip.
  await page.getByRole("group", { name: "Earlier triggers" }).getByRole("button", { name: "bored after class" }).click();
  await expect(page.getByLabel("Trigger")).toHaveValue("bored after class");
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
  await expect(week.getByRole("listitem")).toHaveText(["Habit: 3", "Urges, didn't act: 1", "Cigarettes: 1", "Soft drinks: 0", "Study: 90 min", "Walk/exercise: 30 min"]);
  await expect(week).toContainText("Acted on 3 of 4 urges.");

  // A weekly limit and a price, under this week.
  await page.getByRole("button", { name: /Limits and prices/ }).click();
  await page.getByRole("textbox", { name: "Habit, at most a week" }).fill("20");
  await page.getByRole("textbox", { name: "Habit, at most a week" }).press("Enter");
  await page.getByRole("textbox", { name: "A cigarette, price in rupees" }).fill("18");
  await page.getByRole("textbox", { name: "A cigarette, price in rupees" }).press("Enter");
  await expect(week.getByRole("listitem").first()).toHaveText("Habit: 3 of 20");
  await expect(week.getByRole("listitem").last()).toHaveText("Spent: ₹18");
  // A taper: this week holds at 20, and each week after steps down.
  await page.getByRole("textbox", { name: "Habit, down by each week" }).fill("3");
  await page.getByRole("textbox", { name: "Habit, down by each week" }).press("Enter");
  await page.getByRole("textbox", { name: "Habit, down to at least" }).fill("10");
  await page.getByRole("textbox", { name: "Habit, down to at least" }).press("Enter");
  await expect(page.getByRole("button", { name: /Limits and prices/ })).toContainText("Habit 20 a week, down 3 to 10");
  await expect(week.getByRole("listitem").first()).toHaveText("Habit: 3 of 20");
  await week.getByRole("textbox", { name: /^Weight/ }).fill("71.8");
  await week.getByRole("textbox", { name: /^Weight/ }).press("Enter");
  await expect(week.getByRole("textbox", { name: /^Weight/ })).toHaveValue("71.8");
  await expect(page.getByRole("img", { name: /Habit by week\. 5 Oct: 3 so far/ })).toBeVisible();

  // Today's +1s kept the time they were tapped; the earlier day's has none.
  await page.getByRole("tab", { name: "Patterns" }).click();
  await expect(page.getByText("Habit each day. 2 days logged in the last year, the most in a day 2.")).toBeAttached();
  await expect(page.getByText("Habit, most often 06:00–09:00: 2 of 2.")).toBeVisible();
  await expect(page.getByText("1 more was typed in or logged later, so it has no time.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Triggers written most" })).toContainText("bored after class2 days");
  await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Urges" }).click();
  await expect(page.getByText(/^Urges each day\. 2 days logged/)).toBeAttached();

  // Every day logged sits below the patterns.
  const days = page.getByRole("list", { name: "Days logged" }).getByRole("listitem");
  await expect(days).toHaveCount(2);
  await expect(days.first()).toContainText("Habit 2 · Urges 1 · Cigarettes 1 · Soft drinks 0 · Study 90 min · Walk 30 min · slept 23:40");
  await expect(days.first()).toContainText("bored after class");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv.replace(/^\uFEFF/, "").split("\r\n")).toEqual([
    "date,habit,urges_resisted,cigarettes,soft_drinks,study_min,exercise_min,slept_at,trigger,note,habit_times,urge_times,cigarette_times,soft_drink_times,week_start,week_weight_kg",
    "2026-10-05,1,0,0,0,0,0,,bored after class,,,,,,2026-10-05,71.8",
    "2026-10-07,2,1,1,0,90,30,23:40,bored after class,,07:30 07:30,07:30,07:30,,2026-10-05,71.8",
    "",
  ]);

  // The same file back, with one day changed and one added.
  const edited = csv.replace("2026-10-05,1,", "2026-10-05,4,") + "2026-10-01,6,0,0,0,0,0,,,,,,,,2026-09-28,\r\n";
  await page.getByLabel("CSV to import").setInputFiles({ name: "tracker.csv", mimeType: "text/csv", buffer: Buffer.from(edited) });
  await expect(page.getByRole("dialog")).toContainText("Import 3 days?");
  await expect(page.getByRole("dialog")).toContainText("2 of them are already logged here");
  await page.getByRole("dialog").getByRole("button", { name: "Import" }).click();
  await expect(days).toHaveCount(3);
  await expect(days.nth(1)).toContainText("Habit 4 ·");

  // Opening a day from the list edits it, on Today's page.
  await days.nth(1).click();
  await expect(page).toHaveURL("/tracker/day/2026-10-05");
  await expect(page.getByRole("textbox", { name: "Habit" })).toHaveValue("4");
  await expect(page.getByRole("tab", { name: "Today" })).toHaveAttribute("aria-selected", "true");

  expect(sent.filter((s) => /bored after class|tracker/i.test(s))).toEqual([]);
});

test("Face ID or Touch ID locks the tracker, asks on the way in, and only a verified face or finger opens it", async ({ signedIn: page, browserName }) => {
  test.skip(browserName !== "chromium", "The stand-in for Face ID is Chromium's virtual authenticator");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  const verified = (isUserVerified: boolean) => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified });
  const unlockButton = page.getByRole("button", { name: "Unlock", exact: true });

  await openTracker(page);
  await page.getByRole("tab", { name: "Patterns" }).click();
  await page.getByRole("button", { name: "Lock with Face ID or Touch ID" }).click();
  // Turning it on from inside keeps the section open.
  await expect(page.getByRole("button", { name: "Turn off the lock" })).toBeVisible();

  // The device asks as the lock screen shows; a refusal leaves Unlock to ask again, quietly.
  await verified(false);
  await page.reload();
  await expect(unlockButton).toBeEnabled();
  await expect(page.getByRole("tab", { name: "Patterns" })).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await unlockButton.click();
  await expect(page.getByRole("alert")).toHaveText("That didn't unlock it. Try again.");

  // A verified face opens it with no tap on Unlock.
  await verified(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "Turn off the lock" })).toBeVisible();

  // Leaving locks it; the Tracker button asks on the tap that opens it.
  await bar(page).getByRole("link", { name: "Today" }).click();
  await openTracker(page);
  await expect(page.getByRole("tab", { name: "Today" })).toBeVisible();
  await expect(unlockButton).toHaveCount(0);

  await bar(page).getByRole("link", { name: "Today" }).click();
  await verified(false);
  await openTracker(page);
  await expect(unlockButton).toBeEnabled();
  await expect(page.getByRole("tab", { name: "Today" })).toHaveCount(0);
});

test("with the lock on, the entries are encrypted on the device and open only with Face ID", async ({ signedIn: page, browserName }) => {
  test.skip(browserName !== "chromium", "The stand-in for Face ID is Chromium's virtual authenticator");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true },
  });

  // Exact: Patterns has a "Triggers" section too.
  const trigger = page.getByLabel("Trigger", { exact: true });

  await openTracker(page);
  await trigger.fill("bored after class");
  await expect.poll(() => savedDays(page)).toEqual(["2026-10-07"]);
  await page.getByRole("tab", { name: "Patterns" }).click();
  await page.getByRole("button", { name: "Lock with Face ID or Touch ID" }).click();
  await expect(page.getByText("only your Face ID or Touch ID passkey opens them or a backup of them")).toBeVisible();

  // On the device: a sealed envelope, and no open copy.
  expect(await stored(page, "tracker")).toBeNull();
  const sealed = await stored(page, "tracker-sealed");
  expect(Object.keys(JSON.parse(sealed!))).toEqual(["iv", "ct"]);
  expect(sealed).not.toContain("bored");

  // After a restart the entries open with Face ID, as they were.
  await page.reload();
  await page.getByRole("tab", { name: "Today" }).click();
  await expect(page).toHaveURL("/tracker");
  await expect(trigger).toHaveValue("bored after class");

  // A face that isn't checked opens nothing.
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
  await page.reload();
  await expect(page.getByRole("button", { name: "Unlock", exact: true })).toBeEnabled();
  await expect(trigger).toHaveCount(0);
});

test("a backup is sealed, and opens on an erased tracker only with the passkey that made it", async ({ signedIn: page, browserName }) => {
  test.skip(browserName !== "chromium", "The stand-in for Face ID is Chromium's virtual authenticator");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true },
  });
  const trigger = page.getByLabel("Trigger", { exact: true });

  await openTracker(page);
  await trigger.fill("bored after class");
  await expect.poll(() => savedDays(page)).toEqual(["2026-10-07"]);
  await page.getByRole("tab", { name: "Patterns" }).click();
  await page.getByRole("button", { name: "Lock with Face ID or Touch ID" }).click();
  await expect(page.getByRole("button", { name: "Turn off the lock" })).toBeVisible();

  // Face ID seals it; the second tap saves it.
  await page.getByRole("button", { name: "Back up" }).click();
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save backup" }).click();
  const download = await saved;
  expect(download.suggestedFilename()).toBe("tracker-backup-2026-10-07.json");
  const file = await readFile((await download.path())!, "utf8");
  expect(JSON.parse(file)).toMatchObject({ kind: "acadkit-tracker-backup", v: 1, savedOn: "2026-10-07" });
  expect(file).not.toContain("bored");

  await page.getByRole("button", { name: "Erase all" }).click();
  await page.getByRole("button", { name: "Erase", exact: true }).click();
  await expect(page.getByRole("button", { name: "Lock with Face ID or Touch ID" })).toBeVisible();

  const restore = async () => {
    await page.getByLabel("Backup to restore").setInputFiles({ name: "tracker-backup-2026-10-07.json", mimeType: "application/json", buffer: Buffer.from(file) });
    await page.getByRole("button", { name: "Restore", exact: true }).last().click();
  };

  // With its passkey, everything comes back.
  await restore();
  await expect(page.getByText("Restored", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Today" }).click();
  await expect(page).toHaveURL("/tracker");
  await expect(trigger).toHaveValue("bored after class");

  // Without it, the backup stays shut.
  const { credentials } = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
  await cdp.send("WebAuthn.removeCredential", { authenticatorId, credentialId: credentials[0].credentialId });
  await page.getByRole("tab", { name: "Patterns" }).click();
  await restore();
  await expect(page.getByText("That didn't open the backup")).toBeVisible();
});

/** A finger dragged sideways across the tracker's page by `dx` pixels (a mouse doesn't swipe). */
async function swipePage(page: Page, dx: number) {
  await page.locator("[data-swipe]:not(nav)").evaluate((el, dx) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + 40;
    const at = (type: string, clientX: number) =>
      el.dispatchEvent(new PointerEvent(type, { pointerType: "touch", pointerId: 9, isPrimary: true, clientX, clientY: y, bubbles: true }));
    at("pointerdown", x);
    at("pointerup", x + dx);
  }, dx);
}

test("swiping walks the tracker's pages in order, and stops at the ends", async ({ signedIn: page }) => {
  const lit = page.getByRole("tab", { selected: true });
  await openTracker(page);
  await swipePage(page, 120);
  await expect(page).toHaveURL("/tracker");
  for (const [tab, url] of [["Week", "/tracker/week"], ["Patterns", "/tracker/patterns"]]) {
    await swipePage(page, -120);
    await expect(page).toHaveURL(url);
    await expect(lit).toHaveText(tab);
  }
  await swipePage(page, -120);
  await expect(page).toHaveURL("/tracker/patterns");
  await swipePage(page, 120);
  await expect(page).toHaveURL("/tracker/week");
});
