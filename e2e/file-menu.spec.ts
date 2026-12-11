import type { Locator, Page } from "@playwright/test";
import { expect, macAsks, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems: three files. A file's menu opens by holding its row, or by right-clicking it.
const PDF = "Unit 3 deadlocks (6 pages).pdf";

async function folder(page: Page) {
  await page.goto("/files?dir=Operating_Systems");
  await waitForLaunch(page);
  return page.getByRole("link", { name: /Unit 3 deadlocks/ });
}

/** A finger held on `row` for longer than a tap, then lifted. Held by handle: the menu hides the page from roles. */
async function hold(row: Locator) {
  const box = (await row.boundingBox())!;
  const el = await row.elementHandle();
  const at = { clientX: box.x + 40, clientY: box.y + box.height / 2, pointerType: "touch", pointerId: 3, isPrimary: true, bubbles: true };
  await el!.dispatchEvent("pointerdown", at);
  await row.page().waitForTimeout(650);
  await el!.dispatchEvent("pointerup", at);
  await el!.dispatchEvent("click", at);
}

test("holding a file opens its menu instead of the file", async ({ signedIn: page }) => {
  const row = await folder(page);
  await hold(row);
  const menu = page.getByRole("dialog", { name: PDF });
  await expect(menu).toBeVisible();
  await expect(page).toHaveURL(/\/study\?dir=Operating_Systems$/);
  for (const name of [/^Keep offline/, /^Open on your Mac/, /^Share/, /^Delete/]) await expect(menu.getByRole("button", { name })).toBeVisible();
});

test("a quick tap still opens the file", async ({ signedIn: page }) => {
  const row = await folder(page);
  await row.click();
  await expect(page).toHaveURL(/\/view\?path=/);
});

test("the menu asks the Mac to open the file, by its path", async ({ signedIn: page, request }) => {
  const row = await folder(page);
  await row.click({ button: "right" });
  await page.getByRole("dialog", { name: PDF }).getByRole("button", { name: /^Open on your Mac/ }).click();
  await expect(page.getByText("Opening it on your Mac")).toBeVisible();
  expect(await macAsks(request)).toEqual([{ kind: "open", pin: "1234", path: `Operating_Systems/${PDF}` }]);
});

test("the menu keeps a file offline, and takes it off again", async ({ signedIn: page }) => {
  const row = await folder(page);
  await row.click({ button: "right" });
  const menu = page.getByRole("dialog", { name: PDF });
  await menu.getByRole("button", { name: /^Keep offline/ }).click();
  await expect(menu.getByRole("button", { name: /^Remove from offline/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row.getByRole("img", { name: "Kept offline" })).toBeVisible();

  await row.click({ button: "right" });
  await menu.getByRole("button", { name: /^Remove from offline/ }).click();
  await expect(page.getByText("Removed from offline")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row.getByRole("img", { name: "Kept offline" })).toHaveCount(0);
});

test("Share hands over the file itself once it's here", async ({ signedIn: page }) => {
  const row = await folder(page);
  await row.click({ button: "right" });
  const share = page.getByRole("dialog", { name: PDF }).getByRole("button", { name: /^Share/ });
  await expect(share).toBeEnabled();
  // No share sheet in this browser: the file is saved instead, under its own name.
  const saved = page.waitForEvent("download");
  await share.click();
  expect((await saved).suggestedFilename()).toBe(PDF);
});

test("Delete takes the file out at once, and Undo brings it back", async ({ signedIn: page }) => {
  const row = await folder(page);
  await row.click({ button: "right" });
  await page.getByRole("dialog", { name: PDF }).getByRole("button", { name: /^Delete/ }).click();
  await expect(page.getByRole("dialog", { name: /^Delete/ })).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row).toBeVisible();
});
