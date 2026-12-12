import { expect, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems: three files, tagged 21CSC202J by the folder's title.

test("Study's offline meter counts the pins, and removing them frees the space and empties it", async ({ signedIn: page }) => {
  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Keep this course's files offline/ }).click();
  await expect(main.getByRole("button", { name: "All 3 files kept offline" })).toBeVisible();

  await page.goto("/files");
  await waitForLaunch(page);
  const meter = page.getByRole("meter", { name: "Offline storage used" });
  // The whole folder is on the device: the size alone.
  await expect(meter).toHaveAttribute("aria-valuetext", /^[\d.]+ (B|KB)$/);
  const before = Number(await meter.getAttribute("aria-valuenow"));
  expect(before).toBeGreaterThan(0);
  await expect(page.getByText("Offline · all 3 files")).toBeVisible();

  // One file out: the meter drops by its size.
  await page.getByRole("button", { name: /^Offline · all 3 files/ }).click();
  const sheet = page.getByRole("dialog", { name: "Kept offline" });
  await sheet.getByRole("button", { name: "Remove Lab 4 files.zip from offline" }).click();
  await expect(page.getByText("Removed from offline")).toBeVisible();
  await expect(sheet.getByRole("listitem")).toHaveCount(2);
  // The page under the open sheet is hidden from the accessibility tree: read the meter once it's shut.
  await page.keyboard.press("Escape");
  await expect(page.getByText("Offline · 2 of 3 files")).toBeVisible();
  await expect(meter).toHaveAttribute("aria-valuetext", /^[\d.]+ (B|KB) of [\d.]+ (B|KB)$/);
  expect(Number(await meter.getAttribute("aria-valuenow"))).toBeLessThan(before);

  // The rest: the meter goes, and the course says nothing is kept.
  await page.getByRole("button", { name: /^Offline · 2 of 3 files/ }).click();
  await sheet.getByRole("button", { name: "Remove all" }).click();
  await expect(page.getByText("2 files removed from offline")).toBeVisible();
  await expect(meter).toHaveCount(0);
  await page.goto("/subject/21CSC202J");
  await expect(main.getByRole("button", { name: /^Keep this course's files offline/ })).toBeVisible();
});

test("the viewer's pin takes a kept file back off the device", async ({ signedIn: page }) => {
  await page.goto(`/view?path=${encodeURIComponent("Operating_Systems/Unit 3 deadlocks (6 pages).pdf")}`);
  await page.waitForFunction(() => !document.querySelector("[data-launch-screen]"));
  await page.getByRole("button", { name: "Keep offline" }).click();
  await page.getByRole("button", { name: /^Kept offline/ }).click();
  await expect(page.getByText("Removed from offline")).toBeVisible();
  await expect(page.getByRole("button", { name: "Keep offline" })).toHaveAttribute("aria-pressed", "false");
});
