import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./fixtures";

/** Taps under the finger. The specs run as a phone in Chromium, which vibrates: record each buzz. */

async function recordBuzzes(page: Page) {
  await page.addInitScript(() => {
    const buzzes: unknown[] = [];
    (window as unknown as { __buzzes: unknown[] }).__buzzes = buzzes;
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: (pattern: unknown) => {
        buzzes.push(pattern);
        return true;
      },
    });
  });
}

const buzzes = (page: Page) => page.evaluate(() => (window as unknown as { __buzzes: unknown[] }).__buzzes.length);
const tick = (page: Page) => page.getByRole("button", { name: "Tick: Two Gantt charts: FCFS and Round Robin" });

test("ticking a task taps, and the Haptics switch in Settings turns it off on this device", async ({ page }) => {
  await recordBuzzes(page);
  await signIn(page);

  await page.goto("/desk");
  const before = await buzzes(page);
  await tick(page).click();
  expect(await buzzes(page)).toBe(before + 1);

  await page.goto("/settings");
  const on = page.getByRole("switch", { name: "Haptics" });
  await expect(on).toBeChecked();
  await on.click();
  await expect(on).not.toBeChecked();

  // Off survives a reload, and the next tick is silent.
  await page.goto("/desk");
  await page.getByRole("button", { name: "Untick: Two Gantt charts: FCFS and Round Robin" }).click();
  expect(await buzzes(page)).toBe(0);
  await page.goto("/settings");
  await expect(page.getByRole("switch", { name: "Haptics" })).not.toBeChecked();
});
