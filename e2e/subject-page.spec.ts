import { expect, MOCK_API, serverRows, test, waitForLaunch } from "./fixtures";

/** A subject page reads top to bottom: attendance, marks and next; the course; its files with their search; past papers. */

test("a subject page keeps its parts in order, the search with the files", async ({ signedIn: page }) => {
  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  const main = page.getByRole("main");
  const top = async (locator: ReturnType<typeof main.getByText>) => (await locator.first().boundingBox())!.y;

  const attendance = await top(main.getByText(/^attendance/));
  const desk = await top(main.getByText("Units, topics and videos"));
  const files = await top(main.getByText("Files", { exact: true }));
  const search = await top(main.getByRole("textbox", { name: /Search .*'s files/ }));
  const notes = await top(main.getByRole("button", { name: /^Notes/ }));
  expect(attendance).toBeLessThan(desk);
  expect(desk).toBeLessThan(files);
  expect(files).toBeLessThan(search);
  expect(search).toBeLessThan(notes);
});

test("the Next tile names the test, not the subject whose page it's on, and opens Deadlines", async ({ signedIn: page }) => {
  const subjects = await serverRows<{ id: string; code: string }>(page.request, "subjects");
  await page.request.post(`${MOCK_API}/deadlines`, {
    data: {
      id: "00000000-0000-4000-8000-0000000000f3",
      device_id: "1234",
      subject_id: subjects.find((s) => s.code === "21MAB201T")!.id,
      title: "FT-III",
      type: "exam",
      due_date: "2026-10-09T09:00:00+05:30",
      status: "pending",
      priority: "high",
    },
  });
  await page.goto("/subject/21MAB201T");
  await waitForLaunch(page);
  const tile = page.getByRole("link", { name: /^Next/ });
  await expect(tile).toContainText("FT-III");
  await expect(tile).not.toContainText("Transforms");
  await tile.click();
  await expect(page).toHaveURL("/deadlines");
});
