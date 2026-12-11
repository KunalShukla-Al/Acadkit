import { expect, test, waitForLaunch } from "./fixtures";

test.describe("on a Mac-sized window", () => {
  test.use({ viewport: { width: 1280, height: 860 }, isMobile: false, hasTouch: false });

  test("⌘K jumps to a file, which opens beside Study's list", async ({ signedIn: page }) => {
    await page.goto("/");
    await waitForLaunch(page);
    await page.keyboard.press("ControlOrMeta+K");
    const jump = page.getByRole("dialog", { name: "Jump to" });
    await expect(page.getByRole("combobox", { name: "Jump to a page, subject or file" })).toBeFocused();
    // "deadl" would find the Deadlines page first.
    await page.keyboard.type("deadlo");
    await expect(jump.getByRole("option", { name: /Unit 3 deadlocks/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/study\?dir=Operating_Systems&open=Operating_Systems%2FUnit\+3/);
    await expect(page.getByRole("separator", { name: "Resize the file list" })).toBeVisible();
  });

  test("a subject by name, chosen with the arrow keys", async ({ signedIn: page }) => {
    await page.goto("/");
    await waitForLaunch(page);
    await page.keyboard.press("ControlOrMeta+K");
    await expect(page.getByRole("combobox", { name: "Jump to a page, subject or file" })).toBeFocused();
    await page.keyboard.type("sys");
    const jump = page.getByRole("dialog", { name: "Jump to" });
    const course = jump.getByRole("group", { name: "Subjects" }).getByRole("option", { name: /Operating Systems/ });
    await expect(course).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowDown");
    await expect(course).toHaveAttribute("aria-selected", "false");
    await page.keyboard.press("ArrowUp");
    await expect(course).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/subject\/21CSC202J/);
  });

  test("Esc closes it and gives focus back; the sidebar's button opens it too", async ({ signedIn: page }) => {
    await page.goto("/timetable");
    await waitForLaunch(page);
    const button = page.getByRole("button", { name: /Jump to/ });
    await button.click();
    await expect(page.getByRole("combobox", { name: "Jump to a page, subject or file" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Jump to" })).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("searching inside files from ⌘K lands on Study's results", async ({ signedIn: page }) => {
    await page.goto("/");
    await waitForLaunch(page);
    await page.keyboard.press("ControlOrMeta+K");
    await expect(page.getByRole("combobox", { name: "Jump to a page, subject or file" })).toBeFocused();
    await page.keyboard.type("deadlocks");
    await page.getByRole("option", { name: "Search inside files for “deadlocks”" }).click();
    await expect(page).toHaveURL(/\/study\?q=deadlocks/);
    await expect(page.getByText("Inside your files")).toBeVisible();
    await expect(page.getByRole("link", { name: /Unit 3 deadlocks/ }).last()).toBeVisible();
  });
});

test("the phone has no way in: its tabs are the navigation", async ({ signedIn: page }) => {
  await page.goto("/");
  await waitForLaunch(page);
  await expect(page.getByRole("button", { name: /Jump to/ })).toBeHidden();
});
