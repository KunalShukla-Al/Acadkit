import type { Page } from "@playwright/test";
import { expect, test, TODAY, waitForLaunch } from "./fixtures";

/**
 * The phone journey the 15 Dec gate asks for, in Chromium: from Today to a subject, pin a file,
 * lose the backend, and open the same file at the right page from this device. The real iPhone
 * run, in airplane mode, is in docs/device-checks.md.
 *
 * The dev server stays up (in the installed app, the service worker serves the code); every
 * request to the mock backend - data, files and sign-in - fails, as it would with no signal.
 */

const BACKEND = "http://127.0.0.1:54321/**";
const counter = (page: Page) => page.getByRole("button", { name: /^Page \d+ of 6\./ });

async function openDeadlocks(page: Page) {
  await page.getByRole("link", { name: "Operating Systems", exact: true }).last().click();
  await expect(page.getByRole("heading", { level: 1, name: "Operating Systems" })).toBeVisible();
  await page.getByRole("button", { name: /^Notes/ }).click();
  await page.getByRole("link", { name: /Unit 3 deadlocks/ }).click();
  await page.waitForFunction(() => !document.querySelector("[data-launch-screen]"));
  await expect(counter(page)).toBeVisible();
}

test("Today → subject → pin a file → no signal → the file opens at the page asked for", async ({ signedIn: page }) => {
  // The same morning, but with time moving: the offline copy of the app's data is saved on a
  // throttle that waits for the clock, and a frozen one would never save it.
  await page.clock.setSystemTime(new Date(`${TODAY}T07:30:00+05:30`));
  await openDeadlocks(page);
  await page.getByRole("button", { name: "Keep offline" }).click();
  await expect(page.getByRole("button", { name: /^Kept offline/ })).toBeVisible();

  // No signal from here on, and nothing of the file left in memory.
  await page.route(BACKEND, (route) => route.abort("internetdisconnected"));
  await page.goto("/");
  await waitForLaunch(page);

  await openDeadlocks(page);
  await expect(counter(page)).toHaveAccessibleName(/^Page 1 of 6\./);
  await counter(page).click();
  const field = page.getByRole("textbox", { name: "Go to page, 1 to 6" });
  await field.fill("4");
  await field.press("Enter");
  await expect(counter(page)).toHaveAccessibleName(/^Page 4 of 6\./);
  await expect(page.locator('[id="pdf-page-4"]')).toBeInViewport();
  await expect(page.getByRole("button", { name: /^Kept offline/ })).toBeVisible();
});
