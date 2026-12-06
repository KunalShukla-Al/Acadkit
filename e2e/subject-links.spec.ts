import { expect, test } from "./fixtures";

// A class's name opens its subject's page (components/subject-link.tsx). The mock's
// Wednesday 7 Oct 2026 is Day Order 3, with Operating Systems (21CSC202J) on it.
// Emulated touch turns only a page's first tap into a click, so each touch check starts fresh.

const osPage = async (page: import("@playwright/test").Page) => {
  await expect(page).toHaveURL("/subject/21CSC202J");
  await expect(page.getByRole("heading", { level: 1, name: "Operating Systems" })).toBeVisible();
};

test("a class on Today opens its subject by touch", async ({ signedIn: page }) => {
  await page.getByRole("link", { name: "Operating Systems", exact: true }).last().tap();
  await osPage(page);
});

test("a class on Today opens its subject from the keyboard", async ({ signedIn: page }) => {
  await page.getByRole("link", { name: "Operating Systems", exact: true }).last().focus();
  await page.keyboard.press("Enter");
  await osPage(page);
});

test("a class's name on Timetable opens its subject", async ({ signedIn: page }) => {
  await page.goto("/timetable");
  await page.getByRole("link", { name: "Operating Systems", exact: true }).tap();
  await osPage(page);
});

test("the rest of a Timetable row still edits the class, by touch and keyboard", async ({ signedIn: page }) => {
  await page.goto("/timetable");
  const edit = page.getByRole("button", { name: "Edit Operating Systems, 12:00 PM" });
  await edit.tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  // Tab reaches the name first, then the row.
  await page.getByRole("link", { name: "Operating Systems", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(edit).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
});
