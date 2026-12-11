import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// e2e/study-fixture: a 6-page PDF, one "Page n" heading per page.
const PDF = "Operating_Systems/Unit 3 deadlocks (6 pages).pdf";

const counter = (page: Page) => page.getByRole("button", { name: /^Page \d+ of 6\./ });

async function open(page: Page) {
  await page.goto(`/view?path=${encodeURIComponent(PDF)}`);
  await page.waitForFunction(() => !document.querySelector("[data-launch-screen]"));
  await expect(counter(page)).toBeVisible();
}

test("a pinned file shows as kept, and opens with no way to download it", async ({ signedIn: page }) => {
  await open(page);
  await page.getByRole("button", { name: "Keep offline" }).click();
  const kept = page.getByRole("button", { name: "Kept offline" });
  await expect(kept).toBeVisible();
  await expect(kept).toHaveAttribute("aria-pressed", "true");

  await page.goto("/files?dir=Operating_Systems");
  await expect(page.getByRole("link", { name: /Unit 3 deadlocks/ }).getByRole("img", { name: "Kept offline" })).toBeVisible();

  // No file's bytes can come from the network now: the PDF opens from this device.
  await page.route("**/storage/v1/object/**/blobs/**", (route) => route.abort("internetdisconnected"));
  await open(page);
  await expect(page.getByRole("button", { name: "Kept offline" })).toBeVisible();
});

test("a pin that can't download says so, and tries again", async ({ signedIn: page }) => {
  await page.route("**/storage/v1/object/**/blobs/**", (route) => route.abort("internetdisconnected"));
  await page.goto(`/view?path=${encodeURIComponent(PDF)}`);
  await page.waitForFunction(() => !document.querySelector("[data-launch-screen]"));
  await page.getByRole("button", { name: "Keep offline" }).click();
  await expect(page.getByRole("button", { name: /^Couldn't keep offline: Couldn't download it/ })).toBeVisible();
  await expect(page.getByText("Couldn't keep it offline")).toBeVisible();

  await page.unroute("**/storage/v1/object/**/blobs/**");
  await page.getByRole("button", { name: /^Couldn't keep offline/ }).click();
  await expect(page.getByRole("button", { name: "Kept offline" })).toBeVisible();
});
