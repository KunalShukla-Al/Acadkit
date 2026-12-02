import { expect, openSignIn, test, waitForLaunch } from "./fixtures";

/** The mock's seeded account (scripts/dev-mock/server.mjs): its refresh token signs back in to it. */
const SEEDED = "00000000-0000-4000-8000-000000000000";
const RETURN = `/recover#access_token=mock-access-token.${SEEDED}&refresh_token=mock-refresh-token.${SEEDED}&expires_in=3600&token_type=bearer&type=recovery`;

test("a forgotten password asks for a link without saying whether the account exists", async ({ page }) => {
  await openSignIn(page);
  await page.getByLabel("Email").fill("someone@srmist.edu.in");
  await page.getByRole("button", { name: "Forgot your password?" }).click();

  // The address carries over, and the answer is the same for any address.
  await expect(page.getByLabel("Email")).toHaveValue("someone@srmist.edu.in");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("If an account uses someone@srmist.edu.in, a reset link is on its way");

  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(page.getByLabel("Password")).toBeVisible();
});

test("the link opens a page to choose a new password, then the app", async ({ page }) => {
  await page.goto(RETURN);
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  // The tokens are gone from the address bar as soon as the link is read.
  await expect(page).toHaveURL(/\/recover$/);

  await page.getByLabel("New password").fill("a-new-password");
  await page.getByLabel("Type it again").fill("a-different-one");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByText("The two passwords don't match")).toBeVisible();

  await page.getByLabel("Type it again").fill("a-new-password");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible();

  await page.getByRole("button", { name: "Continue to AcadKit" }).click();
  await waitForLaunch(page);
  await expect(page.getByRole("heading", { name: /Wednesday, 7 October/ })).toBeVisible();
});

test("an expired link says so and offers a new one", async ({ page }) => {
  await page.goto("/recover#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
  await expect(page.getByRole("heading", { name: "This link didn't work" })).toBeVisible();
  await expect(page.getByText(/expire after an hour/)).toBeVisible();
  await expect(page).toHaveURL(/\/recover$/);

  await page.getByLabel("Email").fill("someone@srmist.edu.in");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("a reset link is on its way");
});
