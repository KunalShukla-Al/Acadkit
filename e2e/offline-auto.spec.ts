import { expect, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems: three files, tagged 21CSC202J by the folder's title.
const ADDED = "Operating_Systems/Unit 5 new notes.pdf";

test("auto-download keeps a file a sync adds, without a tap", async ({ signedIn: page }) => {
  // The sync: once auto-download has recorded the folder, the manifest lists one more file and
  // its stamp says the Mac wrote it since.
  let synced = false;
  let sync!: () => void;
  const syncing = new Promise<void>((resolve) => (sync = resolve));
  await page.route(/\/storage\/v1\/object\/.*manifest\.json/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const notes = body.files.find((f: { path: string }) => f.path.endsWith("Unit 2 scheduling notes.pdf"));
    if (synced) body.files.push({ ...notes, path: ADDED });
    await route.fulfill({ response: res, json: body });
  });
  await page.route("**/storage/v1/object/list/study-files", async (route) => {
    await syncing;
    await route.fulfill({ json: [{ name: "manifest.json", updated_at: "2030-01-01T00:00:00Z" }] });
  });

  await page.goto("/settings");
  await waitForLaunch(page);
  const toggle = page.getByRole("switch", { name: "Auto-download" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  // Its first look records the folder and keeps nothing.
  await page.waitForFunction(() => localStorage.getItem("acadkit:offline-seen") !== null);
  expect(await page.evaluate(() => localStorage.getItem("acadkit:offline-pins"))).toBeNull();

  synced = true;
  sync();
  const state = () =>
    page.evaluate((path) => JSON.parse(localStorage.getItem("acadkit:offline-pins") ?? "{}").pins?.[path]?.state ?? null, ADDED);
  await expect.poll(state).toBe("ready");
});
