import { describe, expect, it } from "vitest";
import { leftOut, savedPath, serverUploadLines, syncNotes, type UploadRecord } from "./uploadPhases";

const now = Date.parse("2026-12-06T12:00:00Z");
const up = (over: Partial<UploadRecord>): UploadRecord => ({ id: "u1", path: "DBMS/notes.pdf", key: "1234/inbox/x/notes.pdf", size: 10, status: "pending", ...over });

describe("serverUploadLines", () => {
  it("calls a pending upload sent, not saved", () => {
    const [line] = serverUploadLines([up({})], new Set(), now, false);
    expect(line.phase).toBe("waiting");
    expect(line.text).toMatch(/^Sent · waiting for your Mac/);
    expect(line.text).not.toMatch(/saving|saved/i);
  });

  it("says when the Mac has been away", () => {
    expect(serverUploadLines([up({})], new Set(), now, true)[0].text).toMatch(/away/);
  });

  it("keeps a saved upload until the synced list has it", () => {
    const done = up({ status: "done", note: "saved", done_at: "2026-12-06T11:50:00Z" });
    expect(serverUploadLines([done], new Set(), now, false)[0]).toMatchObject({ phase: "saved", path: "DBMS/notes.pdf" });
    expect(serverUploadLines([done], new Set(["DBMS/notes.pdf"]), now, false)).toEqual([]);
  });

  it("follows a rename to the name the Mac chose", () => {
    const done = up({ status: "done", note: "saved as DBMS/notes (2).pdf", done_at: "2026-12-06T11:50:00Z" });
    const [line] = serverUploadLines([done], new Set(["DBMS/notes.pdf"]), now, false);
    expect(line.path).toBe("DBMS/notes (2).pdf");
    expect(line.text).toContain("notes (2).pdf");
  });

  it("gives the Mac's reason for a skip, for a day", () => {
    const skipped = up({ status: "skipped", note: "outside the study folder", done_at: "2026-12-06T08:00:00Z" });
    expect(serverUploadLines([skipped], new Set(), now, false)[0]).toMatchObject({ phase: "skipped", text: "Your Mac didn't save it: outside the study folder" });
    expect(serverUploadLines([{ ...skipped, done_at: "2026-12-04T08:00:00Z" }], new Set(), now, false)).toEqual([]);
  });
});

describe("savedPath", () => {
  it("is the requested path unless the Mac renamed it", () => {
    expect(savedPath({ path: "a.pdf", note: "saved" })).toBe("a.pdf");
    expect(savedPath({ path: "a.pdf", note: "saved as a (2).pdf" })).toBe("a (2).pdf");
  });
});

describe("sync notes", () => {
  const skipped = [
    { path: "OS/scan.pdf", reason: "unreadable" as const, kept: true },
    { path: "OS/deck.pptx", reason: "no-preview" as const },
    { path: "OS/video.mp4", reason: "too-big" as const, size: 80_000_000 },
    { path: "OS/lost.pdf", reason: "unreadable" as const },
  ];

  it("marks a kept old copy as stale and a file without a preview", () => {
    const notes = syncNotes(skipped);
    expect(notes.get("OS/scan.pdf")).toMatch(/^Stale/);
    expect(notes.get("OS/deck.pptx")).toMatch(/^No preview/);
    expect(notes.has("OS/video.mp4")).toBe(false);
  });

  it("lists what never reached Study, with why", () => {
    expect(leftOut(skipped, new Set(["OS/scan.pdf", "OS/deck.pptx"])).map((f) => f.path)).toEqual(["OS/video.mp4", "OS/lost.pdf"]);
    expect(leftOut(skipped, new Set())[0].text).toBe("Not on Study: over 50 MB, so it isn't uploaded");
  });
});
