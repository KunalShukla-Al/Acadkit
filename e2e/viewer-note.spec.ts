import { expect, test } from "./fixtures";

// The notes PDF opens as its web version (md2pdf.py's build_html): a long one, made up here.
const PDF = "Operating_Systems/Unit 2 scheduling notes.pdf";
const PARTS = Array.from({ length: 12 }, (_, i) => `<section style="height:900px"><h2>Part ${i + 1}</h2></section>`).join("");
const NOTE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Long note</title></head><body style="margin:0;background:#000;color:#fff"><main>${PARTS}</main></body></html>`;

test("a note's web version stands at full height, and its page counter follows the scroll", async ({ signedIn: page }) => {
  await page.route(/\/storage\/v1\/object\/.*manifest\.json/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    for (const f of body.files) if (f.path === PDF) f.preview = { key: "1234/blobs/note.preview.html", ext: "html" };
    await route.fulfill({ response: res, json: body });
  });
  await page.route("**/storage/v1/object/**/blobs/note.preview.html", (route) => route.fulfill({ body: NOTE, contentType: "text/html" }));

  await page.goto(`/view?path=${encodeURIComponent(PDF)}`);
  await page.waitForFunction(() => !document.querySelector("[data-launch-screen]"));
  const counter = page.getByRole("button", { name: /^Page \d+ of \d+\./ });
  await expect(counter).toHaveAccessibleName(/^Page 1 of \d+\./);

  // The frame doesn't scroll itself: it's as tall as the note.
  const frame = page.locator("iframe");
  await expect.poll(async () => (await frame.boundingBox())?.height ?? 0).toBeGreaterThan(12 * 900 - 10);

  // Scrolling the app's box under it moves the count, to the last page at the end.
  const total = Number((await counter.getAttribute("aria-label"))!.match(/of (\d+)/)![1]);
  expect(total).toBeGreaterThan(5);
  await frame.evaluate((el) => {
    const box = el.parentElement!;
    box.scrollTop = box.scrollHeight;
  });
  await expect(counter).toHaveAccessibleName(new RegExp(`^Page ${total} of ${total}\\.`));
});
