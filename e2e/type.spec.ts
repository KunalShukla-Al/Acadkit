import { expect, MOCK_API, serverRows, test, waitForLaunch } from "./fixtures";

/**
 * The type hierarchy every theme shares, on a phone: nothing readable under 11px (Apple's floor),
 * one size for every section label (.eyebrow), and one page-title size across the screens.
 */
const PAGES = ["/", "/timetable", "/attendance", "/marks", "/study", "/desk", "/settings", "/deadlines", "/calendar", "/skips", "/history", "/desk/priorities", "/subject/21CSC202J"];

for (const theme of ["brutalist", "oled", "studio"])
  test(`${theme}: legible and one hierarchy on every screen`, async ({ signedIn: page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const [settings] = await serverRows<{ id: string }>(page.request, "settings");
    await page.request.patch(`${MOCK_API}/settings?id=eq.${settings.id}`, { data: { theme } });
    const titles = new Set<string>();
    for (const path of PAGES) {
      await page.goto(path);
      await waitForLaunch(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const found = await page.evaluate(() => {
        const small: string[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const el = walker.currentNode.parentElement!;
          if (!walker.currentNode.textContent!.trim() || el.closest("[aria-hidden=true]") || !el.getClientRects().length) continue;
          const size = parseFloat(getComputedStyle(el).fontSize);
          if (size < 11) small.push(`${size}px "${el.textContent!.trim().slice(0, 24)}"`);
        }
        const eyebrows = [...new Set([...document.querySelectorAll(".eyebrow")].map((e) => getComputedStyle(e).fontSize))];
        const h1 = getComputedStyle(document.querySelector("h1")!);
        return { small, eyebrows, title: `${h1.fontSize}/${h1.fontWeight}` };
      });
      expect(found.small, path).toEqual([]);
      expect(found.eyebrows.length, `${path}: ${found.eyebrows}`).toBeLessThanOrEqual(1);
      titles.add(found.title);
    }
    expect([...titles]).toHaveLength(1);
  });
