import { expect, test, waitForLaunch } from "./fixtures";

// e2e/study-fixture/Operating_Systems: three files, tagged 21CSC202J by the folder's title.
const ADDED = "Operating_Systems/Unit 5 new notes.pdf";

test("auto-download keeps every file in the folder at once, then each one a sync adds", async ({ signedIn: page }) => {
  // The sync: once `synced`, the manifest lists one more file and its stamp says the Mac wrote it since.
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
  const ready = () =>
    page.evaluate(() =>
      Object.entries(JSON.parse(localStorage.getItem("acadkit:offline-pins") ?? "{}").pins ?? {})
        .filter(([, pin]) => (pin as { state: string }).state === "ready")
        .map(([path]) => path)
        .sort()
    );

  await page.goto("/settings");
  await waitForLaunch(page);
  const toggle = page.getByRole("switch", { name: "Auto-download" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  // Every file already in the folder comes down, not only what's new.
  await expect.poll(async () => (await ready()).length).toBe(3);

  synced = true;
  sync();
  await expect.poll(ready).toContain(ADDED);

  // The whole folder is here: Settings says so, and Study shows no meter.
  await expect(page.getByRole("button", { name: /^All 4 files are on this device · / })).toBeVisible();
  await page.goto("/files");
  await waitForLaunch(page);
  await expect(page.getByRole("main").getByRole("button", { name: "Operating Systems 4" })).toBeVisible();
  await expect(page.getByRole("meter", { name: "Offline storage used" })).toHaveCount(0);
});
