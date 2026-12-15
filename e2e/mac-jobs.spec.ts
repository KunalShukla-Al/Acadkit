import type { Page } from "@playwright/test";
import { expect, MOCK_API, test } from "./fixtures";

// The Mac line at the foot of Study (scripts/lib/jobs.mjs writes <pin>/jobs.json).
const STORAGE = MOCK_API.replace("/rest/v1", "/storage/v1/object/study-files/1234");
const NOW = Date.parse("2026-10-07T07:30:00+05:30");
const MIN = 60_000;

const seed = (page: Page, jobs: Record<string, unknown>) => page.request.post(`${STORAGE}/jobs.json`, { data: { version: 1, jobs } });

test("Study ends on how the Mac's jobs went, and opens when each last ran", async ({ signedIn: page }) => {
  await seed(page, {
    sync: { at: NOW - 4 * MIN, ok: true, note: "412 files" },
    night: { at: NOW - 5 * 60 * MIN, ok: true, note: "12 files indexed, 96 MB saved by shrinking." },
    money: { at: NOW - 2 * MIN, ok: true, note: "2 payments added" },
    classroom: { at: NOW - 1 * MIN, ok: true, note: "1 deadline suggested" },
  });
  await page.goto("/study");
  const line = page.getByRole("button", { name: /^Your Mac is keeping up\s*synced \d+ min ago$/ });
  await expect(line).toBeVisible();
  await line.click();
  const sheet = page.getByRole("dialog", { name: "Your Mac" });
  await expect(sheet.getByRole("listitem")).toHaveText([
    /^Study folder sync412 files\d+ min ago$/,
    /^Night shift12 files indexed, 96 MB saved by shrinking\.5 h ago$/,
    /^ICICI texts, emails and statements2 payments added\d+ min ago$/,
    /^Classroom emails1 deadline suggested(\d+ min ago|just now)$/,
  ]);
});

test("a sync that left files out says so, and the sheet names them with why", async ({ signedIn: page }) => {
  await seed(page, {
    sync: {
      at: NOW - 4 * MIN,
      ok: true,
      note: "287 files",
      skipped: {
        count: 2,
        files: [
          { path: "Design_and_Analysis_of_Algorithms/lecture.mp4", reason: "too-big", size: 80 * 1048576 },
          { path: "Probability_and_Statistics/07_PYQs/LLT_Problems.docx", reason: "no-preview" },
        ],
      },
    },
  });
  await page.goto("/study");
  const line = page.getByRole("button", { name: /^Your Mac's last sync was partial\s*2 files left out$/ });
  await expect(line).toBeVisible();
  await line.click();
  const left = page.getByRole("dialog", { name: "Your Mac" }).getByRole("list", { name: "Files left out" });
  await expect(left.getByRole("listitem")).toHaveText([
    "lecture.mp4Over 50 MB, so it isn't uploaded",
    "LLT_Problems.docxWouldn't convert for a preview; it opens as a download",
  ]);
});

test("a job that failed comes first, in red", async ({ signedIn: page }) => {
  await seed(page, { sync: { at: NOW - 4 * MIN, ok: true }, night: { at: NOW - 20 * MIN, ok: false, note: "the sync exited 1" } });
  await page.goto("/study");
  await expect(page.getByRole("button", { name: /^Night shift failed on your Mac\s*\d+ min ago$/ })).toBeVisible();
});

test("nothing until the Mac has said something", async ({ signedIn: page }) => {
  await page.goto("/study");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/your Mac|Your Mac/)).toHaveCount(0);
});

test("an upload reads as sent and waiting for the Mac, never as saved by it", async ({ signedIn: page }) => {
  await page.goto("/study");
  await page.locator('input[type="file"]').setInputFiles({ name: "lab-notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 notes") });
  const row = page.locator('[data-phase="waiting"]', { hasText: "lab-notes.pdf" });
  await expect(row).toContainText("Sent · waiting for your Mac to save it");
  await expect(row).not.toContainText(/saving|saved/i);
  await expect(row.getByRole("button", { name: "Cancel upload of lab-notes.pdf" })).toBeVisible();
});

test("a file the sync kept old is marked stale, and one it left out shows why", async ({ signedIn: page }) => {
  await seed(page, {
    sync: {
      at: NOW - 4 * MIN,
      ok: true,
      skipped: { count: 1, files: [{ path: "recording.mp4", reason: "too-big", size: 80_000_000 }] },
    },
  });
  await page.goto("/study");
  const row = page.locator('[data-phase="left-out"]', { hasText: "recording.mp4" });
  await expect(row).toContainText("Not on Study: over 50 MB, so it isn't uploaded");
});
