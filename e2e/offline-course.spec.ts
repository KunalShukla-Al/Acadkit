import { expect, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems: three files, tagged 21CSC202J by the folder's title.
const ZIP = "**/storage/v1/object/**/blobs/*.zip";

test("a course pins whole, and says which file failed instead of calling it kept", async ({ signedIn: page }) => {
  await page.route(ZIP, (route) => route.abort("internetdisconnected"));
  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  const main = page.getByRole("main");

  await main.getByRole("button", { name: /^Keep this course's files offline/ }).click();
  const line = main.getByRole("button", { name: /kept offline/ });
  await expect(line).toHaveAccessibleName(/^2 of 3 kept offline\s*1 failed$/);
  await expect(main.getByText(/^All \d+ files kept offline/)).toHaveCount(0);

  await line.click();
  const sheet = page.getByRole("dialog", { name: "Offline files" });
  const rows = sheet.getByRole("list", { name: "Each file" }).getByRole("listitem");
  await expect(rows.filter({ hasText: "Lab 4 files.zip" })).toContainText("Couldn't download it");
  await expect(rows.filter({ hasText: "Unit 2 scheduling notes.pdf" }).getByRole("img", { name: "Kept offline" })).toBeVisible();

  await page.unroute(ZIP);
  await sheet.getByRole("button", { name: "Try it again" }).click();
  await expect(sheet.getByRole("img", { name: "Kept offline" })).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(main.getByRole("button", { name: "All 3 files kept offline" })).toBeVisible();
});

test("the course sheet's two actions both show in full, however narrow the screen", async ({ signedIn: page }) => {
  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Keep this course's files offline/ }).click();
  await expect(main.getByRole("button", { name: "All 3 files kept offline" })).toBeVisible();

  // One file off the device, so the sheet offers to keep the rest.
  await page.goto("/settings");
  await waitForLaunch(page);
  await page.getByRole("button", { name: /^All 3 files are on this device/ }).click();
  await page.getByRole("dialog", { name: "Kept offline" }).getByRole("button", { name: "Remove Lab 4 files.zip from offline" }).click();
  await page.keyboard.press("Escape");

  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  await main.getByRole("button", { name: /keep the rest/ }).click();
  const sheet = page.getByRole("dialog", { name: "Offline files" });
  const box = (await sheet.boundingBox())!;
  for (const name of ["Remove from offline", /^Keep the rest · /]) {
    const button = (await sheet.getByRole("button", { name }).boundingBox())!;
    expect(button.x).toBeGreaterThanOrEqual(box.x);
    expect(button.x + button.width).toBeLessThanOrEqual(box.x + box.width);
  }
});

