import { expect, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems. The mock's search matches words in file names, closer the more words a name holds.
async function search(page: import("@playwright/test").Page, query: string) {
  await page.goto("/study?dir=Operating_Systems");
  await waitForLaunch(page);
  await page.getByRole("textbox", { name: "Search files" }).fill(query);
  await page.keyboard.press("Enter");
}

test("a close answer shows plainly", async ({ signedIn: page }) => {
  await search(page, "deadlocks");
  await expect(page.getByRole("link", { name: /Unit 3 deadlocks/ }).last()).toBeVisible();
  await expect(page.getByText("Nothing here matches closely.", { exact: false })).toHaveCount(0);
});

test("only far passages: the nearest still show, marked as not close", async ({ signedIn: page }) => {
  await search(page, "deadlocks banana cherry");
  await expect(page.getByRole("link", { name: /Unit 3 deadlocks/ }).last()).toBeVisible();
  await expect(page.getByText("Nothing here matches closely.", { exact: false })).toBeVisible();
});

test("no passages at all says so, and how many files it looked through", async ({ signedIn: page }) => {
  await search(page, "quantum entanglement");
  await expect(page.getByText("Nothing in the 2 files search reads matches that.")).toBeVisible();
});

test("a refused search says why, not that the connection failed", async ({ signedIn: page }) => {
  await page.route("**/functions/v1/study-search", (route) => route.fulfill({ status: 403, contentType: "application/json", body: '{"error":"not your PIN"}' }));
  await search(page, "deadlocks");
  await expect(page.getByText("Search reads only your own files. Sign in to the account that owns this PIN.")).toBeVisible();
});

test("a search too long to send says to shorten it", async ({ signedIn: page }) => {
  await page.route("**/functions/v1/study-search", (route) => route.fulfill({ status: 413, contentType: "application/json", body: '{"error":"request too large"}' }));
  await search(page, "deadlocks");
  await expect(page.getByText("That search is too long. Shorten it and try again.")).toBeVisible();
});
