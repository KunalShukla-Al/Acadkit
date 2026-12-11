import type { Page } from "@playwright/test";
import { expect, macAsks, test, waitForLaunch } from "./fixtures";

/** A finger at the top of the page, moved down by `dy` and held there. */
async function pullDown(page: Page, dy: number) {
  await page.evaluate((dy) => {
    const at = (y: number) => [new Touch({ identifier: 1, target: document.body, clientX: 200, clientY: y })];
    const fire = (type: string, y: number) =>
      document.body.dispatchEvent(new TouchEvent(type, { touches: at(y), changedTouches: at(y), bubbles: true }));
    fire("touchstart", 100);
    for (let y = 100; y <= 100 + dy; y += 20) fire("touchmove", y);
  }, dy);
}

const letGo = (page: Page) =>
  page.evaluate(() => {
    const touch = [new Touch({ identifier: 1, target: document.body, clientX: 200, clientY: 0 })];
    document.body.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: touch, bubbles: true }));
  });

test("pulling down at the top of Study asks the Mac to sync now", async ({ signedIn: page, request }) => {
  await page.goto("/files");
  await waitForLaunch(page);
  await expect(page.getByRole("heading", { name: "Study" })).toBeVisible();

  await pullDown(page, 200);
  await expect(page.getByText("Let go to sync your Mac")).toBeVisible();
  await letGo(page);

  await expect(page.getByRole("status").getByText("Asking your Mac to sync…")).toBeVisible();
  await expect.poll(() => macAsks(request)).toEqual([{ kind: "sync", pin: "1234" }]);
});

test("a short pull doesn't ask", async ({ signedIn: page, request }) => {
  await page.goto("/files");
  await waitForLaunch(page);
  await expect(page.getByRole("heading", { name: "Study" })).toBeVisible();

  await pullDown(page, 80);
  await expect(page.getByText("Pull to sync your Mac")).toBeVisible();
  await letGo(page);

  await expect(page.getByText("Pull to sync your Mac")).toHaveCount(0);
  await expect(page.getByRole("status").getByText(/your Mac/)).toHaveCount(0);
  expect(await macAsks(request)).toEqual([]);
});
