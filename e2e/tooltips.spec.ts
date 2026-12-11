import { expect, test } from "./fixtures";

// One tip for every icon-only button (components/layout/glide-tip.tsx), on hover devices only.

test.describe("on a Mac", () => {
  test.use({ viewport: { width: 1280, height: 860 }, isMobile: false, hasTouch: false });

  test("an icon button names itself with its shortcut, and the tip glides to the next one", async ({ signedIn: page }) => {
    await page.goto("/desk");
    const tip = page.locator(".glide-tip");
    // Under load the Desk can still scroll its day strip or re-render after the first hover,
    // which closes the tip under a pointer that never moves again. A person's next move reopens it.
    await expect(async () => {
      await page.mouse.move(5, 5);
      await page.getByRole("link", { name: "Next day" }).hover();
      await expect(tip).toHaveAttribute("data-open", "true", { timeout: 1000 });
    }).toPass();
    await expect(tip).toHaveText("Next day→");
    await expect(tip.locator("kbd")).toHaveText("→");
    await expect(tip).toHaveAttribute("data-glide", "false");

    await page.getByRole("link", { name: "Previous day" }).hover();
    await expect(tip).toHaveText("Previous day←");
    await expect(tip).toHaveAttribute("data-glide", "true");

    await page.mouse.move(5, 5);
    await expect(tip).toHaveAttribute("data-open", "false");
  });

  test("keyboard focus shows the tip at once", async ({ signedIn: page }) => {
    await page.goto("/desk");
    const next = page.getByRole("link", { name: "Next day" });
    await next.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(page.locator(".glide-tip")).toHaveAttribute("data-open", "true");
    await expect(page.locator(".glide-tip")).toContainText("Next day");
  });
});

test("a phone shows no tips", async ({ signedIn: page }) => {
  await page.goto("/desk");
  await page.getByRole("link", { name: "Next day" }).hover();
  await page.waitForTimeout(700);
  await expect(page.locator(".glide-tip")).toHaveAttribute("data-open", "false");
});
