import { expect, setSearchIndex, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems: two PDFs and a zip. The mock's search matches words in file names.
async function search(page: import("@playwright/test").Page, query: string) {
  await page.goto("/study?dir=Operating_Systems");
  await waitForLaunch(page);
  await page.getByRole("textbox", { name: "Search files" }).fill(query);
  await page.keyboard.press("Enter");
}

test("search says how many files it read, and which it can't", async ({ signedIn: page }) => {
  await search(page, "deadlocks");
  await expect(page.getByRole("link", { name: /Unit 3 deadlocks/ }).last()).toBeVisible();
  await page.getByRole("button", { name: "Searched 2 of 3 files · 1 it can't read" }).click();
  const sheet = page.getByRole("dialog", { name: "Files search can't read" });
  await expect(sheet.getByRole("region", { name: "A kind of file search can't read" }).getByRole("link", { name: /Lab 4 files\.zip/ })).toBeVisible();
});

test("no answer reads differently from a file search never read", async ({ signedIn: page, request }) => {
  await setSearchIndex(request, { noText: ["Operating_Systems/Unit 3 deadlocks (6 pages).pdf"], later: ["Operating_Systems/Unit 2 scheduling notes.pdf"] });
  await search(page, "deadlocks");
  await expect(page.getByText("Nothing in the 0 files search reads matches that.")).toBeVisible();
  await page.getByRole("button", { name: "Searched 0 of 3 files · 3 it can't read" }).click();
  const sheet = page.getByRole("dialog", { name: "Files search can't read" });
  await expect(sheet.getByRole("region", { name: "No readable text, even scanned" })).toContainText("Unit 3 deadlocks (6 pages).pdf");
  await expect(sheet.getByRole("region", { name: "Not read yet: the next sync reads it" })).toContainText("Unit 2 scheduling notes.pdf");
});

test("a long file read in part is searched, and named as read in part", async ({ signedIn: page, request }) => {
  await setSearchIndex(request, { part: ["Operating_Systems/Unit 3 deadlocks (6 pages).pdf"] });
  await search(page, "deadlocks");
  await expect(page.getByRole("link", { name: /Unit 3 deadlocks/ }).last()).toBeVisible();
  await page.getByRole("button", { name: "Searched 2 of 3 files · 1 it can't read · 1 in part" }).click();
  const sheet = page.getByRole("dialog", { name: "Files search can't read" });
  await expect(sheet.getByRole("region", { name: "Long files read in part" })).toContainText("Unit 3 deadlocks (6 pages).pdf");
});

test("a unit scope searches only that unit's files, and each result says where it's from", async ({ signedIn: page, request }) => {
  await search(page, "notes deadlocks");
  await expect(page.getByRole("link", { name: /Unit 2 scheduling notes/ }).last()).toBeVisible();
  await page.getByRole("group", { name: "Unit" }).getByRole("button", { name: "Unit 3" }).click();
  await expect(page.getByRole("link", { name: /Unit 3 deadlocks.*Unit 3 · Notes · p\. 1/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Unit 2 scheduling notes/ })).toHaveCount(0);
  const searches = await (await request.get("http://127.0.0.1:54321/__searches")).json();
  expect(searches.at(-1).keys).toHaveLength(1);
});
