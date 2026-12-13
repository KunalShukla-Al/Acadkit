import type { Page } from "@playwright/test";
import { expect, MOCK_API, serverRows, test } from "./fixtures";

/** The fixtures' today is Wednesday 7 Oct 2026. */
const bar = (page: Page) => page.getByRole("navigation", { name: "Primary" }).last();
const day = (page: Page, name: string) => page.getByRole("region", { name });
const row = (page: Page, name: RegExp) => page.getByRole("button", { name });

/** A payment as the Mac writes it from ICICI's text (scripts/lib/money.mjs). */
const payment = (key: string, party: string, amount_paise: number, date: string, extra: Record<string, unknown> = {}) => ({
  device_id: "1234",
  key,
  account: "savings",
  direction: "out",
  kind: "upi",
  date,
  amount_paise,
  party,
  source: "text",
  ...extra,
});

async function seed(page: Page, rows: object[]) {
  for (const data of rows) expect((await page.request.post(`${MOCK_API}/money_entries`, { data })).ok()).toBeTruthy();
}

/** The button beside Today's greeting. */
async function openMoney(page: Page) {
  await page.getByRole("link", { name: "Money", exact: true }).click();
  await expect(page).toHaveURL("/money");
}

test("the Mac's payments show by day, and moving one to a category moves its merchant under every spelling", async ({ signedIn: page }) => {
  await seed(page, [
    payment("rrn:111111111111", "ZEPTO MARKETPLA", 43_200, "2026-10-07"),
    payment("rrn:222222222222", "A CAFE BANDRA", 12_000, "2026-10-07"),
    payment("rrn:333333333333", "A CAFE", 8_000, "2026-10-06"),
    payment("rrn:444444444444", "A FRIEND", 500_000, "2026-10-06", { kind: "transfer" }),
    payment("rrn:555555555555", "A FRIEND", 320_000, "2026-10-05", { direction: "in", source: "email" }),
  ]);
  await openMoney(page);

  // Each day says what was spent; a transfer and money in don't count.
  await expect(day(page, "Today")).toContainText("Today₹552");
  await expect(day(page, "Yesterday")).toContainText("Yesterday₹80");
  await expect(row(page, /^ZEPTO MARKETPLA Groceries ₹432$/)).toBeVisible();
  await expect(row(page, /^A FRIEND Transfer ₹5,000$/)).toBeVisible();
  await expect(row(page, /^A FRIEND Money in \+₹3,200$/)).toBeVisible();
  await expect(row(page, /^A CAFE BANDRA Other ₹120$/)).toBeVisible();

  await row(page, /^A CAFE Other ₹80$/).click();
  const sheet = page.getByRole("dialog", { name: "A CAFE" });
  await expect(sheet).toContainText("UPI · Tue, 6 Oct · from a text");
  await sheet.getByRole("button", { name: "Food out" }).click();
  await expect(sheet.getByRole("button", { name: "Food out" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");

  // The other spelling moved with it, and the rule is saved.
  await expect(row(page, /^A CAFE Food out ₹80$/)).toBeVisible();
  await expect(row(page, /^A CAFE BANDRA Food out ₹120$/)).toBeVisible();
  await expect.poll(() => serverRows(page.request, "money_rules")).toEqual([expect.objectContaining({ party_key: "A CAFE", category: "Food out" })]);
  expect((await serverRows<{ category: string | null }>(page.request, "money_entries")).map((e) => e.category)).toEqual([null, null, null, null, null]);

  // A transfer has a line of its own, not a category.
  await row(page, /^A FRIEND Transfer/).click();
  await expect(page.getByRole("dialog", { name: "A FRIEND" }).getByRole("group", { name: "Category" })).toHaveCount(0);
});

test("cash takes the amount, a category and Add; it keeps a note and can be deleted", async ({ signedIn: page }) => {
  await openMoney(page);
  await expect(page.getByText("Nothing yet.")).toBeVisible();

  await page.getByRole("button", { name: "Add cash" }).click();
  const sheet = page.getByRole("dialog", { name: "Cash payment" });
  await sheet.getByLabel("Amount").fill("50");
  await expect(sheet.getByRole("button", { name: "Add ₹50" })).toBeDisabled();
  await sheet.getByRole("button", { name: "Food out" }).click();
  await sheet.getByRole("button", { name: "Add ₹50" }).click();

  await expect(row(page, /^Cash Food out ₹50$/)).toBeVisible();
  await expect(day(page, "Today")).toContainText("Today₹50");
  await expect
    .poll(() => serverRows(page.request, "money_entries"))
    .toEqual([
      expect.objectContaining({
        account: "cash",
        direction: "out",
        kind: "cash",
        source: "manual",
        party: "Cash",
        category: "Food out",
        amount_paise: 5_000,
        date: "2026-10-07",
        key: expect.stringMatching(/^manual:/),
      }),
    ]);

  await row(page, /^Cash Food out ₹50$/).click();
  const entry = page.getByRole("dialog", { name: "Cash" });
  await entry.getByLabel("Note").fill("chai");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await serverRows<{ note: string }>(page.request, "money_entries"))[0]?.note).toBe("chai");

  await row(page, /^Cash Food out ₹50$/).click();
  await expect(entry.getByLabel("Note")).toHaveValue("chai");
  await entry.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete this payment?" }).getByRole("button", { name: "Delete payment" }).click();
  await expect(page.getByText("Nothing yet.")).toBeVisible();
  await expect.poll(() => serverRows(page.request, "money_entries")).toEqual([]);
});

test.describe("on a Mac-sized window", () => {
  test.use({ viewport: { width: 1280, height: 860 }, isMobile: false, hasTouch: false });

  test("the tracker's lock closes Money too, and one unlock opens both until you leave them", async ({ signedIn: page, browserName }) => {
    test.skip(browserName !== "chromium", "The stand-in for Face ID is Chromium's virtual authenticator");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    const verified = (isUserVerified: boolean) => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified });
    const unlockButton = page.getByRole("button", { name: "Unlock", exact: true });
    const addCash = page.getByRole("button", { name: "Add cash" });

    await page.getByRole("link", { name: "Tracker" }).click();
    await page.getByRole("tab", { name: "Patterns" }).click();
    await page.getByRole("button", { name: "Lock with Face ID or Touch ID" }).click();
    await expect(page.getByRole("button", { name: "Turn off the lock" })).toBeVisible();
    await bar(page).getByRole("link", { name: "Today" }).click();

    // Money asks on the tap that opens it.
    await openMoney(page);
    await expect(addCash).toBeVisible();

    // From Money straight to Tracker: the unlock holds, so a refusal now changes nothing.
    await verified(false);
    await page.keyboard.press("ControlOrMeta+K");
    await expect(page.getByRole("combobox", { name: "Jump to a page, subject or file" })).toBeFocused();
    await page.keyboard.type("Tracker");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/tracker");
    await expect(page.getByRole("tab", { name: "Today" })).toBeVisible();
    await expect(unlockButton).toHaveCount(0);

    // Leaving them locks both.
    await bar(page).getByRole("link", { name: "Today" }).click();
    await openMoney(page);
    await expect(page.getByRole("heading", { name: "Money" })).toBeVisible();
    await expect(unlockButton).toBeEnabled();
    await expect(addCash).toHaveCount(0);
  });
});
