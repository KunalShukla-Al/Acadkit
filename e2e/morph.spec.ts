import type { Page } from "@playwright/test";
import { expect, test, waitForLaunch } from "./fixtures";

/**
 * Connected navigation (src/lib/morph.ts): what was tapped travels into the next page's title.
 * The browser's startViewTransition is wrapped to record, at the moment of capture, which element
 * carried which name, and how long the whole transition took.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const start = document.startViewTransition?.bind(document);
    if (!start) return;
    const log: { names: string[]; ms?: number }[] = [];
    (window as unknown as { morphs: typeof log }).morphs = log;
    document.startViewTransition = ((update: () => Promise<void>) => {
      const named = [...document.querySelectorAll<HTMLElement>("*")].filter((el) => el.style.viewTransitionName);
      const entry: { names: string[]; ms?: number } = { names: named.map((el) => `${el.style.viewTransitionName}: ${el.textContent!.trim()}`) };
      log.push(entry);
      const t0 = performance.now();
      const transition = start(update);
      void transition.finished.then(() => (entry.ms = performance.now() - t0));
      return transition;
    }) as typeof document.startViewTransition;
  });
});

const morphs = (page: Page) => page.evaluate(() => (window as unknown as { morphs: { names: string[]; ms?: number }[] }).morphs);
const named = (page: Page, selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).viewTransitionName);

test("a subject's name on Today travels into its page's title, briefly", async ({ signedIn: page }) => {
  await waitForLaunch(page);
  await page.getByRole("link", { name: "Operating Systems" }).first().click();
  await expect(page).toHaveURL(/\/subject\/21CSC202J/);
  await expect(page.getByRole("heading", { level: 1, name: "Operating Systems" })).toBeVisible();
  expect(await named(page, "h1")).toBe("subject-title");
  await expect.poll(async () => (await morphs(page))[0]?.ms).toBeLessThan(700);
  const [first, ...rest] = await morphs(page);
  expect(first.names).toEqual(["subject-title: Operating Systems"]);
  expect(rest).toEqual([]);
  // Once there, nothing on the old page keeps the name.
  expect(await page.locator('[style*="view-transition-name"]').count()).toBe(0);
});

test("a search result's file name travels into the viewer's title", async ({ signedIn: page }) => {
  await page.goto("/study");
  await waitForLaunch(page);
  await page.getByPlaceholder("Search").fill("deadlocks");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: /Unit 3 deadlocks/ }).last().click();
  await expect(page).toHaveURL(/\/view\?path=/);
  await expect.poll(async () => (await morphs(page)).map((m) => m.names)).toEqual([["file-title: Unit 3 deadlocks (6 pages).pdf"]]);
  expect(await named(page, '[data-morph="file-title"]')).toBe("file-title");
});

test("with reduced motion the same taps just open the page", async ({ signedIn: page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForLaunch(page);
  await page.getByRole("link", { name: "Operating Systems" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Operating Systems" })).toBeVisible();
  expect(await morphs(page)).toEqual([]);
  await page.goto(`/study?${new URLSearchParams({ dir: "Operating_Systems" })}`);
  await page.getByRole("link", { name: /Unit 2 scheduling notes/ }).first().click();
  await expect(page).toHaveURL(/\/view\?path=/);
  expect(await morphs(page)).toEqual([]);
});
