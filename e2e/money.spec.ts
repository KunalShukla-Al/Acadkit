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

async function seed(page: Page, rows: object[], table = "money_entries") {
  for (const data of rows) expect((await page.request.post(`${MOCK_API}/${table}`, { data })).ok()).toBeTruthy();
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

test("cash takes the amount, a category and Cash; it keeps a note and can be deleted", async ({ signedIn: page }) => {
  await openMoney(page);
  await expect(page.getByText("Nothing yet.")).toBeVisible();

  await page.getByRole("button", { name: "Add payment" }).click();
  const sheet = page.getByRole("dialog", { name: "Paid by hand" });
  await sheet.getByLabel("Amount").fill("50");
  await expect(sheet.getByRole("button", { name: "Cash ₹50" })).toBeDisabled();
  await sheet.getByRole("button", { name: "Food out" }).click();
  await sheet.getByRole("button", { name: "Cash ₹50" }).click();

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

test("UPI by hand waits for ICICI's record, and files the record itself when it's already in", async ({ signedIn: page }) => {
  await seed(page, [payment("rrn:111111111111", "A CAFE", 12_000, "2026-10-07")]);
  await openMoney(page);
  const add = async (amount: string, category: string) => {
    await page.getByRole("button", { name: "Add payment" }).click();
    const sheet = page.getByRole("dialog", { name: "Paid by hand" });
    await sheet.getByLabel("Amount").fill(amount);
    await sheet.getByRole("button", { name: category }).click();
    await sheet.getByRole("button", { name: new RegExp(`^UPI ₹${amount}$`) }).click();
  };

  // No record yet: a placeholder, which the Mac fills in when the record comes.
  await add("50", "Food out");
  await expect(row(page, /^UPI Food out · until ICICI's record ₹50$/)).toBeVisible();

  // The record is already here: it takes the category, and no second row is made.
  await add("120", "Groceries");
  await expect(page.getByText("ICICI's ₹120 to A CAFE is filed under Groceries")).toBeVisible();
  await expect(row(page, /^A CAFE Groceries ₹120$/)).toBeVisible();
  await expect(day(page, "Today")).toContainText("Today₹170");

  await expect
    .poll(async () => (await serverRows<{ party: string; source: string; account: string; kind: string; category: string }>(page.request, "money_entries")).map((e) => [e.party, e.source, e.account, e.kind, e.category]).sort())
    .toEqual([
      ["A CAFE", "text", "savings", "upi", "Groceries"],
      ["UPI", "manual", "savings", "upi", "Food out"],
    ]);
});

test("the tracker's week reads Money's spending from this device, and asks the server for none of it", async ({ signedIn: page }) => {
  await seed(page, [
    payment("rrn:111111111111", "A WINE SHOP", 42_000, "2026-09-30", { category: "Smokes & drinks" }),
    payment("rrn:222222222222", "A WINE SHOP", 36_000, "2026-10-06", { category: "Smokes & drinks" }),
    payment("rrn:333333333333", "ZEPTO", 43_200, "2026-10-07"),
  ]);
  await openMoney(page);
  await expect(row(page, /^ZEPTO/)).toBeVisible();
  await bar(page).getByRole("link", { name: "Today" }).click();

  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("money_")) asked.push(r.url());
  });
  await page.getByRole("link", { name: "Tracker" }).click();
  await page.getByRole("tab", { name: "Week" }).click();
  const week = page.getByRole("region", { name: "Week of 5 Oct" });
  // Mon 5 to Wed 7 Oct, against Mon 28 Sep to Wed 30 Sep.
  await expect(week.getByRole("listitem").filter({ hasText: /^(Smokes & drinks|All spending|Spent):/ })).toHaveText([
    "Smokes & drinks: ₹360, down ₹60",
    "All spending: ₹792, up ₹372",
  ]);
  await expect(week).toContainText(/Spending from Money, as of \d{2}:\d{2}\./);
  expect(asked).toEqual([]);
});

test("the credit card counts nowhere until it's in use, then its spends count and its bill is a transfer", async ({ signedIn: page }) => {
  await seed(page, [
    payment("rrn:111111111111", "A CAFE", 25_000, "2026-10-07", { account: "credit" }),
    payment("bill:1", "Credit card bill", 20_000, "2026-10-06", { kind: "emi" }),
  ]);
  await openMoney(page);
  await expect(row(page, /^A CAFE Other · on the card, not counted ₹250$/)).toBeVisible();
  await expect(day(page, "Today")).toContainText("Today");
  await expect(day(page, "Today")).not.toContainText("Today₹250");
  await expect(day(page, "Yesterday")).toContainText("Yesterday₹200");

  await page.getByRole("button", { name: "Set a budget" }).click();
  const sheet = page.getByRole("dialog", { name: "Monthly budget" });
  await sheet.getByRole("switch", { name: "Credit card in use" }).click();
  await expect(sheet.getByText("Its spends count, and its bill is a transfer.")).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(row(page, /^A CAFE Other ₹250$/)).toBeVisible();
  await expect(day(page, "Today")).toContainText("Today₹250");
  await expect(row(page, /^Credit card bill Transfer to the card ₹200$/)).toBeVisible();
  await expect(day(page, "Yesterday")).not.toContainText("Yesterday₹200");
  await expect
    .poll(async () => (await serverRows<{ card_in_use: boolean }>(page.request, "money_settings")).map((r) => r.card_in_use))
    .toEqual([true]);
});

test("the month reads what's left a day, with rent and an autopay set aside and a one-off outside the budget", async ({ signedIn: page }) => {
  await seed(page, [
    payment("rrn:111111111111", "A LANDLORD", 800_000, "2026-09-05"),
    payment("si:1:2026-09-20", "AN APP", 19_900, "2026-09-20", { kind: "autopay" }),
    payment("rrn:222222222222", "ZEPTO MARKETPLA", 43_200, "2026-10-07"),
    payment("rrn:333333333333", "A CAFE", 12_000, "2026-10-07"),
    payment("rrn:444444444444", "A SHOP", 1_800_000, "2026-10-03"),
    payment("rrn:555555555555", "A FRIEND", 500_000, "2026-10-06", { kind: "transfer" }),
  ]);
  await seed(
    page,
    [
      { device_id: "1234", key: "upcoming:1", due: "2026-10-20", amount_paise: 19_900, party: "AN APP" },
      { device_id: "1234", key: "upcoming:2", due: "2026-11-02", amount_paise: 50_000, party: "A GYM" },
    ],
    "money_upcoming"
  );
  await seed(
    page,
    [{ device_id: "1234", ref: "si:1", party: "AN APP", currency: "INR", max_amount: 19_900, frequency: "monthly", starts: null, ends: null, ended_on: null }],
    "money_subscriptions"
  );
  await openMoney(page);

  // Before a budget: what's spent, and the announced autopay already set aside.
  const october = page.getByRole("region", { name: "October" });
  await expect(october).toContainText("₹18,552 spent");
  await expect(october).toContainText("₹199 set aside for 1 monthly payment");

  // Over ₹15,000 asks once.
  const asks = page.getByRole("region", { name: "One-off?" });
  await expect(asks).toContainText("₹18,000 to A SHOP · Sat, 3 Oct");
  await asks.getByRole("button", { name: "One-off" }).click();
  await expect(asks).toHaveCount(0);
  await expect(row(page, /^A SHOP Other · one-off ₹18,000$/)).toBeVisible();

  // Rent, with one tap.
  await row(page, /^A LANDLORD Other ₹8,000$/).click();
  const rent = page.getByRole("dialog", { name: "A LANDLORD" });
  await rent.getByRole("switch", { name: "Paid every month" }).click();
  await expect(rent.getByRole("switch", { name: "Paid every month" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(row(page, /^A LANDLORD Other · monthly ₹8,000$/)).toBeVisible();

  await october.getByRole("button", { name: "Set a budget" }).click();
  const budget = page.getByRole("dialog", { name: "Monthly budget" });
  await budget.getByLabel("Each month").fill("15000");
  await budget.getByRole("button", { name: "Save ₹15,000" }).click();

  // 15,000 - (18,552 - 18,000) - (8,000 + 199) = 6,249, over 25 days with today.
  await expect(october).toContainText("25 days to go");
  await expect(october).toContainText("₹6,249 left");
  await expect(october).toContainText("₹249 a day");
  await expect(october).toContainText("₹552 spent · ₹8,199 set aside · ₹6,249 left of ₹15,000");
  await expect(october).toContainText("₹18,000 in one-offs, outside the budget");
  await expect(october.getByRole("button", { name: "Budget", exact: true })).toBeVisible();

  const comingUp = page.getByRole("region", { name: "Coming up" }).getByRole("listitem");
  await expect(comingUp).toHaveText([
    "A LANDLORDWas due Mon, 5 Oct · last month's amount₹8,000",
    "AN APPDue Tue, 20 Oct · announced by ICICI₹199",
    "A GYMDue Mon, 2 Nov · announced by ICICI₹500",
  ]);

  await october.getByRole("button", { name: "Subscriptions" }).click();
  const subs = page.getByRole("dialog", { name: "Subscriptions" });
  await expect(subs).toContainText("₹8,199 a month in all");
  await expect(subs.getByRole("listitem")).toHaveText(["A LANDLORD₹8,000 a month · was due Mon, 5 Oct", "AN APP₹199 a month · due Tue, 20 Oct"]);

  await expect.poll(() => serverRows(page.request, "money_rules")).toEqual([expect.objectContaining({ party_key: "A LANDLORD", monthly: true, category: null })]);
  await expect.poll(() => serverRows(page.request, "money_settings")).toEqual([expect.objectContaining({ budget_paise: 1_500_000 })]);
  const shop = (await serverRows<{ party: string; one_off: boolean | null }>(page.request, "money_entries")).find((e) => e.party === "A SHOP");
  expect(shop?.one_off).toBe(true);
});

test("a goal is set aside each month like rent, keeps what it saved when its amount changes, and can be removed", async ({ signedIn: page }) => {
  await seed(page, [payment("rrn:222222222222", "ZEPTO MARKETPLA", 43_200, "2026-10-07")]);
  await openMoney(page);
  const october = page.getByRole("region", { name: "October" });

  await october.getByRole("button", { name: "Set a budget" }).click();
  const budget = page.getByRole("dialog", { name: "Monthly budget" });
  await budget.getByLabel("Each month").fill("15000");
  await budget.getByRole("button", { name: "Save ₹15,000" }).click();

  await october.getByRole("button", { name: "New goal" }).click();
  const sheet = page.getByRole("dialog", { name: "New goal" });
  await sheet.getByLabel("Name").fill("Laptop");
  await sheet.getByLabel("Target").fill("60000");
  await sheet.getByLabel("Each month").fill("2000");
  await sheet.getByRole("button", { name: "Save ₹2,000 a month" }).click();

  // 15,000 - 432 - 2,000 = 12,568.
  await expect(october).toContainText("₹432 spent · ₹2,000 set aside · ₹12,568 left of ₹15,000");
  const goals = page.getByRole("region", { name: "Goals" });
  await expect(goals.getByRole("listitem")).toHaveText(["Laptop₹2,000 of ₹60,000₹2,000 set aside this month"]);

  await goals.getByRole("button", { name: /Laptop/ }).click();
  const laptop = page.getByRole("dialog", { name: "Laptop" });
  await laptop.getByLabel("Each month").fill("1000");
  await laptop.getByRole("button", { name: "Save ₹1,000 a month" }).click();
  await expect(goals.getByRole("listitem")).toHaveText(["Laptop₹1,000 of ₹60,000₹1,000 set aside this month"]);
  await expect.poll(() => serverRows<{ goals: unknown[] }>(page.request, "money_settings").then((r) => r[0]?.goals)).toEqual([
    expect.objectContaining({ name: "Laptop", target_paise: 6_000_000, monthly_paise: 100_000, from: "2026-10-01", saved_paise: 0 }),
  ]);

  await goals.getByRole("button", { name: /Laptop/ }).click();
  await page.getByRole("dialog", { name: "Laptop" }).getByRole("button", { name: "Remove goal" }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(goals).toHaveCount(0);
  await expect(october).toContainText("₹432 spent · ₹14,568 left of ₹15,000");
});

test("a payment the Mac's model read waits to be confirmed: Add logs it as the Mac would, Dismiss lets it go", async ({ signedIn: page }) => {
  const proposal = (key: string, party: string, paise: number, ref: string | null) => ({
    device_id: "1234",
    key,
    kind: "payment",
    source: "money:text",
    evidence: "A text at 14:40, read by this Mac's model",
    status: "pending",
    payload: { account: "savings", direction: "out", kind: "upi", date: "2026-10-07", paise, party, ref, key: ref ?? `savings|out|2026-10-07|${paise}|${party.slice(0, 8)}`, source: "text", at: "2026-10-07T09:10:00.000Z" },
  });
  await seed(
    page,
    [proposal("payment:aaaa", "A CAFE", 125_050, "rrn:612345678901"), proposal("payment:bbbb", "A BOOKSHOP", 30_000, null)],
    "suggestions"
  );
  // Home has already asked for suggestions; a proposal arrives later, as on the phone.
  await page.reload();
  await openMoney(page);

  const card = page.getByRole("region", { name: "To confirm" });
  await expect(card.getByRole("listitem")).toHaveText([
    /^₹1,250\.50 to A CAFE · Today.*A text at 14:40/,
    /^₹300 to A BOOKSHOP · Today/,
  ]);
  await card.getByRole("listitem").filter({ hasText: "A CAFE" }).getByRole("button", { name: "Add" }).click();
  await expect(row(page, /^A CAFE Other ₹1,250\.50$/)).toBeVisible();
  await card.getByRole("listitem").filter({ hasText: "A BOOKSHOP" }).getByRole("button", { name: "Dismiss" }).click();
  await expect(card).toHaveCount(0);

  await expect.poll(() => serverRows(page.request, "money_entries")).toEqual([
    expect.objectContaining({ key: "rrn:612345678901", party: "A CAFE", amount_paise: 125_050, source: "text", logged_at: "2026-10-07T09:10:00.000Z" }),
  ]);
  await expect
    .poll(() => serverRows<{ key: string; status: string }>(page.request, "suggestions").then((r) => r.map(({ key, status }) => `${key} ${status}`).sort()))
    .toEqual(["payment:aaaa accepted", "payment:bbbb dismissed"]);
});

test("money in: a reversal cancels its payment, refunds and paybacks come off spending, a transfer counts with a tap, and a person keeps one balance under two names", async ({
  signedIn: page,
}) => {
  await seed(page, [
    payment("rrn:111111111111", "ZEPTO MARKETPLA", 43_200, "2026-10-07"),
    payment("reversal:111111111111", "UPI reversal", 43_200, "2026-10-07", { direction: "in", kind: "refund", reverses: "rrn:111111111111" }),
    payment("rrn:222222222222", "A CAFE", 80_000, "2026-10-06"),
    payment("rrn:333333333333", "A CAFE", 12_000, "2026-10-07", { direction: "in" }),
    payment("rrn:444444444444", "Acct XX1234", 500_000, "2026-10-06", { kind: "transfer" }),
    payment("rrn:555555555555", "RAHUL K", 30_000, "2026-10-05"),
    payment("rrn:666666666666", "R K SHARMA", 20_000, "2026-10-04"),
    payment("rrn:777777777777", "RAHUL KUMAR", 50_000, "2026-10-06", { direction: "in" }),
    payment("rrn:888888888888", "A ROOMMATE", 40_000, "2026-10-07", { direction: "in" }),
  ]);
  await openMoney(page);
  const october = page.getByRole("region", { name: "October" });

  // The reversed order counts nowhere; money back from names already paid comes off spending.
  await expect(row(page, /^ZEPTO MARKETPLA Groceries · reversed ₹432$/)).toBeVisible();
  await expect(row(page, /^UPI reversal Reversal \+₹432$/)).toBeVisible();
  await expect(row(page, /^A CAFE Refund \+₹120$/)).toBeVisible();
  await expect(october).toContainText("₹680 spent");
  await expect(october).toContainText("₹400 in · ₹5,000 in transfers");

  // Each spelling of the friend is a person: their payments file under People, and their money is theirs.
  for (const name of ["RAHUL K", "R K SHARMA"]) {
    await row(page, new RegExp(`^${name} Other`)).click();
    await page.getByRole("dialog", { name }).getByRole("switch", { name: "A person" }).click();
    await page.keyboard.press("Escape");
    await expect(row(page, new RegExp(`^${name} People`))).toBeVisible();
  }
  await expect(october).toContainText("₹1,180 spent");
  await expect(october).toContainText("₹900 in");

  // The roommate's money pays back the café.
  await row(page, /^A ROOMMATE Money in/).click();
  const roommate = page.getByRole("dialog", { name: "A ROOMMATE" });
  await roommate.getByRole("button", { name: "Pays back a payment" }).click();
  await roommate.getByRole("group", { name: "Pays back" }).getByRole("button", { name: /^A CAFE · Yesterday/ }).click();
  await expect(roommate).toContainText("A CAFE · Yesterday · ₹800");
  await page.keyboard.press("Escape");
  await expect(row(page, /^A CAFE Other · ₹400 back ₹800$/)).toBeVisible();
  await expect(october).toContainText("₹780 spent");

  // One transfer counts as spending; it moves alone.
  await row(page, /^Acct XX1234 Transfer/).click();
  const transfer = page.getByRole("dialog", { name: "Acct XX1234" });
  await transfer.getByRole("button", { name: "Count as spending" }).click();
  await transfer.getByRole("button", { name: "Travel" }).click();
  await page.keyboard.press("Escape");
  await expect(row(page, /^Acct XX1234 Travel ₹5,000$/)).toBeVisible();
  await expect(october).toContainText("₹5,780 spent");
  await expect(october).not.toContainText("in transfers");

  // Two names, one person.
  await october.getByRole("button", { name: "People" }).click();
  const peopleSheet = page.getByRole("dialog", { name: "People" });
  await expect(peopleSheet.getByRole("listitem")).toHaveText([/^R K SHARMAPaid ₹200 · got ₹0₹200 out/, /^RAHUL KPaid ₹300 · got ₹500₹200 in/]);
  await peopleSheet.getByRole("button", { name: /^R K SHARMA/ }).click();
  await peopleSheet.getByRole("group", { name: "Same person as" }).getByRole("button", { name: "RAHUL K" }).click();
  await expect(peopleSheet.getByRole("listitem")).toHaveText([/^RAHUL KPaid ₹500 · got ₹500Even/]);

  await expect
    .poll(async () => (await serverRows<{ party_key: string; person: string | null }>(page.request, "money_rules")).map((r) => [r.party_key, r.person]).sort())
    .toEqual([
      ["R K SHARMA", "RAHUL K"],
      ["RAHUL K", "RAHUL K"],
    ]);
  const saved = await serverRows<{ id: string; party: string; direction: string; settles: string | null; category: string | null }>(page.request, "money_entries");
  const cafe = saved.find((e) => e.party === "A CAFE" && e.direction === "out");
  expect(saved.find((e) => e.party === "A ROOMMATE")?.settles).toBe(cafe?.id);
  expect(saved.find((e) => e.party === "Acct XX1234")?.category).toBe("Travel");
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
    const addCash = page.getByRole("button", { name: "Add payment" });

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
