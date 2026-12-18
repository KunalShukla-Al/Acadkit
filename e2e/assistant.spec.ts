import { expect, serverRows, test } from "./fixtures";

/** Settings → Assistant: the key an AI assistant reads AcadKit with. */

interface Key {
  token: string;
  money: boolean;
}

test("makes a key, hands it over apart from the message, and turns it off", async ({ signedIn: page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  const keys = () => serverRows<Key>(page.request, "feed_tokens");

  await page.goto("/settings");
  const row = page.getByRole("button", { name: /^Muse and other assistants/ });
  await expect(row).toContainText("Off");
  await row.click();
  await expect(page.getByText(/It can't change anything\. What it reads goes to the company behind it/)).toBeVisible();
  await page.getByRole("button", { name: "Make a key" }).click();
  await expect(row).toContainText("On, not used yet");
  const [key] = await keys();
  expect(key.token).toMatch(/^[0-9a-f]{48}$/);

  // A full-height button on a phone, where the pair stacks.
  for (const name of ["Copy the message", "Copy the key"]) expect((await page.getByRole("button", { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByRole("button", { name: "Copy the message" }).click();
  await expect.poll(copied).toContain("/functions/v1/connect");
  expect(await copied()).not.toContain(key.token);
  await page.getByRole("button", { name: "Copy the key" }).click();
  await expect.poll(copied).toBe(key.token);

  // Money asks first, and only a yes turns it on.
  const money = page.getByRole("switch", { name: "Let it read Money" });
  await expect(money).not.toBeChecked();
  await money.click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(money).not.toBeChecked();
  expect((await keys())[0].money).toBe(false);
  await money.click();
  await page.getByRole("dialog").getByRole("button", { name: "Let it read Money" }).click();
  await expect(money).toBeChecked();
  expect((await keys())[0].money).toBe(true);

  await page.getByRole("button", { name: "Turn off" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Turn off" }).click();
  await expect(row).toContainText("Off");
  expect(await keys()).toEqual([]);
});

test("the key isn't kept in the app's offline copy", async ({ signedIn: page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: /^Muse and other assistants/ }).click();
  await page.getByRole("button", { name: "Make a key" }).click();
  await expect(page.getByRole("button", { name: "Copy the key" })).toBeVisible();
  const [{ token }] = await serverRows<Key>(page.request, "feed_tokens");
  await page.goto("/attendance");
  const stored = await page.evaluate(async () => {
    const out = [JSON.stringify(localStorage)];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name!);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      for (const store of db.objectStoreNames) {
        const all = await new Promise<unknown[]>((resolve) => {
          const get = db.transaction(store).objectStore(store).getAll();
          get.onsuccess = () => resolve(get.result);
        });
        out.push(JSON.stringify(all));
      }
      db.close();
    }
    return out.join("\n");
  });
  expect(stored).not.toContain(token);
});
