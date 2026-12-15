import { expect, test, waitForLaunch } from "./fixtures";

// The mock seeds two Operating Systems materials (scripts/dev-mock/server.mjs): one with its link into Classroom, one without.

test("a subject's page lists its Classroom materials, each opening in Classroom", async ({ signedIn: page }) => {
  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  const card = page.getByRole("region", { name: "From Classroom" });

  const slides = card.getByRole("link", { name: /Unit 2 slides/ });
  await expect(slides).toHaveAttribute("href", "https://classroom.google.com/c/AAA/m/BBB/details");
  await expect(slides).toHaveAttribute("target", "_blank");
  await expect(card.getByText("Lab manual")).toBeVisible();
  await expect(card.getByRole("link", { name: /Lab manual/ })).toHaveCount(0);
});

test("a hidden material stays hidden", async ({ signedIn: page }) => {
  await page.goto("/subject/21CSC202J");
  await waitForLaunch(page);
  const card = page.getByRole("region", { name: "From Classroom" });

  await card.getByRole("button", { name: "Hide Lab manual" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Hide" }).click();
  await expect(card.getByText("Lab manual")).toHaveCount(0);

  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByRole("region", { name: "From Classroom" }).getByText("Unit 2 slides")).toBeVisible();
  await expect(page.getByText("Lab manual")).toHaveCount(0);
});
