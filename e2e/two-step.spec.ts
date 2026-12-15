import type { Page } from "@playwright/test";
import { expect, openSignIn, test } from "./fixtures";

/** The mock's seeded account (scripts/dev-mock/server.mjs): its refresh token signs back in to it. */
const SEEDED = "00000000-0000-4000-8000-000000000000";
const RESET_LINK = `/recover#access_token=mock-access-token.${SEEDED}&refresh_token=mock-refresh-token.${SEEDED}&expires_in=3600&token_type=bearer&type=recovery`;

/** The mock refuses this code and takes any other six digits. */
const WRONG = "000000";

/** Settings → Two-step sign-in → Set up, then the first code turns it on. */
async function turnOn(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: /Two-step sign-in/ }).click();
  await page.getByRole("button", { name: "Set up" }).click();
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  await expect(page.getByText("JBSW Y3DP EHPK 3PXP")).toBeVisible();
  await page.getByLabel("Code").fill("123456");
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("Two-step sign-in is on")).toBeVisible();
}

test("two-step sign-in, once on, asks every new sign-in for a code", async ({ signedIn: page }) => {
  await turnOn(page);
  await expect(page.getByRole("button", { name: /Two-step sign-in/ })).toContainText("On");

  await page.getByRole("button", { name: "Sign out" }).click();
  await openSignIn(page);
  await page.getByLabel("Email").fill("e2e@acadkit.test");
  await page.getByLabel("Password").fill("e2e-password");
  await page.locator("form").getByRole("button").click();

  // The password alone opens nothing.
  await expect(page.getByRole("heading", { name: "Enter your code" })).toBeVisible();
  await page.getByLabel("Code").fill(WRONG);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("That code didn't match")).toBeVisible();

  await page.getByLabel("Code").fill("654321");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: /Wednesday, 7 October/ })).toBeVisible();
});

test("a password reset asks for the code before the new password", async ({ signedIn: page }) => {
  await turnOn(page);

  await page.goto(RESET_LINK);
  await expect(page.getByRole("heading", { name: "Enter your code" })).toBeVisible();
  await page.getByLabel("Code").fill("654321");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
});
