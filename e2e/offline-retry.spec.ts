import { expect, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems: three files, tagged 21CSC202J by the folder's title.
const ZIP = "**/storage/v1/object/**/blobs/*.zip";

test("Study's offline list puts a failed file first, says why, and tries it again", async ({ signedIn: page }) => {
  await page.route(ZIP, (route) => route.abort("internetdisconnected"));
  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Keep this course's files offline/ }).click();
  await expect(main.getByRole("button", { name: /kept offline/ })).toHaveAccessibleName(/^2 of 3 kept offline\s*1 failed$/);

  await page.goto("/files");
  await waitForLaunch(page);
  await page.getByRole("button", { name: /^Offline · 2 of 3 · 1 failed/ }).click();
  const sheet = page.getByRole("dialog", { name: "Kept offline" });
  const first = sheet.getByRole("listitem").first();
  await expect(first).toContainText("Lab 4 files.zip");
  await expect(first).toContainText("Couldn't download it");
  await expect(sheet.getByRole("button", { name: "Try it again" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Remove all" })).toBeVisible();

  await page.unroute(ZIP);
  await sheet.getByRole("button", { name: "Try Lab 4 files.zip again" }).click();
  await expect(sheet.getByRole("img", { name: "Kept offline" })).toHaveCount(3);
  await expect(sheet.getByRole("button", { name: /^Try/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  // Every file is here now, so the meter goes.
  await expect(page.getByRole("meter", { name: "Offline storage used" })).toHaveCount(0);
});

test("files that failed for want of a connection are kept once the device is back online", async ({ signedIn: page, context }) => {
  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  const main = page.getByRole("main");

  await context.setOffline(true);
  await main.getByRole("button", { name: /^Keep this course's files offline/ }).click();
  await expect(main.getByRole("button", { name: /kept offline/ })).toHaveAccessibleName(/^0 of 3 kept offline\s*3 failed$/);

  await context.setOffline(false);
  await expect(main.getByRole("button", { name: "All 3 files kept offline" })).toBeVisible();
});
