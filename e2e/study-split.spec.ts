import { expect, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems: two PDFs and a zip, listed by name.

test.describe("on a Mac-sized window", () => {
  test.use({ viewport: { width: 1280, height: 860 }, isMobile: false, hasTouch: false });

  test("a file opens beside the list, which stays as it was", async ({ signedIn: page }) => {
    await page.goto("/study?dir=Operating_Systems");
    await waitForLaunch(page);
    const notes = page.getByRole("link", { name: /Unit 2 scheduling notes/ });
    await notes.click();
    await expect(page).toHaveURL(/open=Operating_Systems%2FUnit/);
    await expect(notes).toHaveAttribute("aria-current", "true");
    // The list and the preview at once: the other files are still there to pick.
    await expect(page.getByRole("link", { name: /Unit 3 deadlocks/ })).toBeVisible();
    await expect(page.locator('[id^="pdf-page-"]').first()).toBeVisible();

    await page.getByRole("button", { name: "Close preview" }).click();
    await expect(page).not.toHaveURL(/open=/);
    await expect(page.getByRole("separator")).toHaveCount(0);
  });

  test("↓ and ↑ on the list move the preview to the next file", async ({ signedIn: page }) => {
    await page.goto("/study?dir=Operating_Systems");
    await waitForLaunch(page);
    await page.getByRole("link", { name: /Unit 2 scheduling notes/ }).click();
    await expect(page.getByRole("separator", { name: "Resize the file list" })).toBeVisible();
    await page.getByRole("link", { name: /Unit 2 scheduling notes/ }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("link", { name: /Unit 3 deadlocks/ })).toBeFocused();
    await expect(page).toHaveURL(/open=Operating_Systems%2FUnit\+3/);
    await page.keyboard.press("ArrowUp");
    await expect(page).toHaveURL(/open=Operating_Systems%2FUnit\+2/);
  });

  test("the divider resizes by keyboard, and the width is kept", async ({ signedIn: page }) => {
    await page.goto("/study?dir=Operating_Systems&open=Operating_Systems%2FUnit+2+scheduling+notes.pdf");
    await waitForLaunch(page);
    const divider = page.getByRole("separator", { name: "Resize the file list" });
    await expect(divider).toHaveAttribute("aria-valuenow", "40");
    await divider.focus();
    await page.keyboard.press("ArrowRight");
    await expect(divider).toHaveAttribute("aria-valuenow", "45");
    await page.keyboard.press("End");
    await expect(divider).toHaveAttribute("aria-valuenow", "60");
    await page.reload();
    await waitForLaunch(page);
    await expect(page.getByRole("separator", { name: "Resize the file list" })).toHaveAttribute("aria-valuenow", "60");
  });

  test("the page fills the preview wherever the divider sits", async ({ signedIn: page }) => {
    // Unit 2's notes are 300 points wide, so a full-screen viewer caps them at 450 px; in the pane they follow its width.
    await page.goto("/study?dir=Operating_Systems&open=Operating_Systems%2FUnit+2+scheduling+notes.pdf");
    await waitForLaunch(page);
    const divider = page.getByRole("separator", { name: "Resize the file list" });
    const pane = divider.locator("xpath=following-sibling::div[1]");
    const pdfPage = page.locator('[id^="pdf-page-"]').first();
    await expect(pdfPage).toBeVisible();
    const margin = async () => (await pane.boundingBox())!.width - (await pdfPage.boundingBox())!.width;

    await divider.focus();
    for (const end of ["Home", "End"]) {
      await page.keyboard.press(end);
      await expect.poll(margin).toBeLessThan(32);
    }
  });

  test("full screen leaves the split for the viewer", async ({ signedIn: page }) => {
    await page.goto("/study?dir=Operating_Systems&open=Operating_Systems%2FUnit+2+scheduling+notes.pdf");
    await waitForLaunch(page);
    await page.getByRole("button", { name: "Open full screen" }).click();
    await expect(page).toHaveURL(/\/view\?path=Operating_Systems%2FUnit\+2/);
  });
});

test("on a phone a file opens full screen, with no split", async ({ signedIn: page }) => {
  await page.goto("/study?dir=Operating_Systems");
  await waitForLaunch(page);
  await page.getByRole("link", { name: /Unit 2 scheduling notes/ }).click();
  await expect(page).toHaveURL(/\/view\?path=/);
  await expect(page.getByRole("separator")).toHaveCount(0);
});
