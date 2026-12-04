import { describe, expect, it } from "vitest";
import { ago, lastSync, macLine, skipWhy, type MacJobsData } from "@/lib/macJobs";

const NOW = Date.parse("2026-11-12T10:00:00Z");
const MIN = 60_000;
const data = (jobs: MacJobsData["jobs"]): MacJobsData => ({ version: 1, jobs });

describe("the Mac line", () => {
  it("says it's keeping up, with when it last synced", () => {
    expect(macLine(data({ sync: { at: NOW - 4 * MIN, ok: true }, night: { at: NOW - 70 * MIN, ok: true } }), NOW)).toEqual({
      text: "Your Mac is keeping up",
      value: "synced 4 min ago",
      tone: "ink",
    });
  });

  it("names a job that failed before anything else", () => {
    expect(macLine(data({ sync: { at: NOW - 2 * 24 * 60 * MIN, ok: true }, night: { at: NOW - 8 * 60 * MIN, ok: false, note: "x" } }), NOW)).toEqual({
      text: "Night shift failed on your Mac",
      value: "8 h ago",
      tone: "bad",
    });
  });

  it("warns when a day has gone by without a sync", () => {
    expect(macLine(data({ sync: { at: NOW - 30 * 60 * MIN, ok: true } }), NOW)).toMatchObject({ text: "Your Mac last synced", value: "yesterday", tone: "warn" });
  });

  it("tells a partial sync from a clean one", () => {
    const skipped = { count: 2, files: [{ path: "DAA/big.mp4", reason: "too-big" as const }, { path: "DAA/lab.docx", reason: "no-preview" as const }] };
    const partial = data({ sync: { at: NOW - 4 * MIN, ok: true, skipped } });
    expect(macLine(partial, NOW)).toEqual({ text: "Your Mac's last sync was partial", value: "2 files left out", tone: "warn" });
    expect(lastSync(partial)).toBe("partial");
    expect(lastSync(data({ sync: { at: NOW, ok: true, skipped: { count: 0, files: [] } } }))).toBe("clean");
    expect(lastSync(data({ sync: { at: NOW, ok: true } }))).toBe("clean");
    expect(lastSync(data({ sync: { at: NOW, ok: false } }))).toBe("failed");
    expect(lastSync(data({}))).toBeNull();
  });

  it("puts a failure and a quiet Mac ahead of a partial sync", () => {
    const skipped = { count: 1, files: [{ path: "a.docx", reason: "no-preview" as const }] };
    expect(macLine(data({ sync: { at: NOW - 4 * MIN, ok: true, skipped }, night: { at: NOW - MIN, ok: false } }), NOW)?.tone).toBe("bad");
    expect(macLine(data({ sync: { at: NOW - 30 * 60 * MIN, ok: true, skipped } }), NOW)?.text).toBe("Your Mac last synced");
  });

  it("says why each file was left out", () => {
    expect(
      [
        { path: "a", reason: "too-big" as const },
        { path: "b", reason: "no-room" as const },
        { path: "c", reason: "unreadable" as const, kept: true },
        { path: "d", reason: "unreadable" as const },
        { path: "e", reason: "no-preview" as const },
      ].map(skipWhy)
    ).toEqual([
      "Over 50 MB, so it isn't uploaded",
      "No room left in the 1 GB of storage",
      "The Mac couldn't read it; Study shows its last version",
      "The Mac couldn't read it",
      "Wouldn't convert for a preview; it opens as a download",
    ]);
  });

  it("says nothing before the Mac has", () => {
    expect([macLine(null, NOW), macLine(data({}), NOW)]).toEqual([null, null]);
  });

  it("says how long ago in words that fit a line", () => {
    expect([ago(20_000), ago(4 * MIN), ago(150 * MIN), ago(26 * 60 * MIN), ago(80 * 60 * MIN)]).toEqual(["just now", "4 min ago", "2 h ago", "yesterday", "3 days ago"]);
  });
});
