import { expect, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems: three files, tagged 21CSC202J by the folder's title.

test("Study's offline meter goes once the folder is all here, Settings lists it, and removing frees the space", async ({ signedIn: page }) => {
  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Keep this course's files offline/ }).click();
  await expect(main.getByRole("button", { name: "All 3 files kept offline" })).toBeVisible();

  // The whole folder is on the device: Study shows no meter.
  await page.goto("/files");
  await waitForLaunch(page);
  await expect(main.getByRole("button", { name: "Operating Systems 3" })).toBeVisible();
  const meter = page.getByRole("meter", { name: "Offline storage used" });
  await expect(meter).toHaveCount(0);

  // Settings' Auto-download row says so, and lists them: one file out.
  await page.goto("/settings");
  await waitForLaunch(page);
  await page.getByRole("button", { name: /^All 3 files are on this device · [\d.]+ (B|KB)$/ }).click();
  const sheet = page.getByRole("dialog", { name: "Kept offline" });
  await sheet.getByRole("button", { name: "Remove Lab 4 files.zip from offline" }).click();
  await expect(page.getByText("Removed from offline")).toBeVisible();
  await expect(sheet.getByRole("listitem")).toHaveCount(2);
  await page.keyboard.press("Escape");

  // Study's meter is back, on one line, short of the folder.
  await page.goto("/files");
  await waitForLaunch(page);
  await expect(page.getByRole("button", { name: /^Offline · 2 of 3/ })).toBeVisible();
  await expect(meter).toHaveAttribute("aria-valuetext", /^[\d.]+ \/ [\d.]+ (B|KB)$/);
  expect(Number(await meter.getAttribute("aria-valuenow"))).toBeLessThan(Number(await meter.getAttribute("aria-valuemax")));
  const line = await page.getByRole("button", { name: /^Offline · 2 of 3/ }).locator("span").first().boundingBox();
  expect(line!.height).toBeLessThan(24);

  // The rest: the meter goes, and the course says nothing is kept.
  await page.getByRole("button", { name: /^Offline · 2 of 3/ }).click();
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
