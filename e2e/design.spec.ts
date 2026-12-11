import { expect, serverRows, test } from "./fixtures";

test("the design catalog shows every primitive and every theme's tokens", async ({ signedIn: page }) => {
  await page.goto("/design");
  await expect(page.getByRole("heading", { name: "Design", level: 1 })).toBeVisible();
  for (const section of ["Type", "Figure", "Line", "Row", "Empty", "Sheet and switch", "Tokens"]) {
    await expect(page.getByRole("heading", { name: section, level: 2 })).toBeVisible();
  }
  for (const theme of ["brutalist", "oled", "studio"]) await expect(page.getByText(theme, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Open a sheet" }).click();
  const sheet = page.getByRole("dialog", { name: "Delete this deadline?" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Keep" }).click();
  await expect(sheet).toHaveCount(0);
});

test("Studio is a third look in Settings, kept by the account and calm in its words", async ({ signedIn: page }) => {
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Studio" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "studio");
  await expect(page.getByText("Warm paper, one calm teal")).toBeVisible();
  await expect.poll(async () => (await serverRows<{ theme: string }>(page.request, "settings"))[0].theme).toBe("studio");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "studio");

  // Studio speaks in the quiet voice, as OLED does: Today's title is a plain greeting.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening), Kunal$/);
});
