/**
 * @vitest-environment happy-dom
 *
 * The reports worth keeping are the ones the old path threw away: a
 * crash before sign-in (error_log is `to authenticated`, so the insert
 * is rejected) and anything that wasn't a render error.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { blockedSource, buildReport, fileReport } from "@/lib/crashLog";
import { RELEASE } from "@/lib/release";

const { insert } = vi.hoisted(() => ({ insert: vi.fn(async () => ({ error: null })) }));
vi.mock("@/lib/supabase", () => ({ supabase: { from: () => ({ insert }) } }));

describe("buildReport", () => {
  it("keeps the message and stack, bounded", () => {
    const err = new Error("x".repeat(5000));
    const r = buildReport(err, "at <Thing>");
    expect(r.message.length).toBeLessThanOrEqual(1000);
    expect(r.stack.length).toBeLessThanOrEqual(4000);
    expect(r.component_stack).toBe("at <Thing>");
  });

  /**
   * An unhandled rejection is usually rejected with a string, not an
   * Error - the old boundary-only path never saw these at all, and
   * reading .message off a string would have logged undefined.
   */
  it("survives being handed something that isn't an Error", () => {
    const r = buildReport("boom");
    expect(r.message).toBe("boom");
    expect(r.stack).toBeTypeOf("string");
  });

  it("records where it happened", () => {
    expect(buildReport(new Error("e")).url).toBe(location.pathname);
  });

  /** Without it a crash can't be tied to the deploy that caused it. */
  it("records which build it happened in", () => {
    expect(buildReport(new Error("e")).release).toBe(RELEASE);
  });

  /**
   * localStorage throws rather than returning null when storage is
   * disabled. On the crash path that would turn one crash into two.
   */
  it("still produces a report when storage is unavailable", () => {
    expect(() => buildReport(new Error("e"))).not.toThrow();
    expect(buildReport(new Error("e")).device_id).toBeNull();
  });
});

describe("fileReport", () => {
  beforeEach(() => {
    insert.mockClear();
    localStorage.clear();
  });

  it("sends a crash from an ordinary page", async () => {
    await fileReport({ ...buildReport(new Error("e")), url: "/marks" });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  /** The tracker stays on the device, and an error's text can quote an entry. */
  it("drops a crash on the tracker, and keeps none of it for later", async () => {
    await fileReport({ ...buildReport(new Error('Unexpected token in "bored after class"')), url: "/tracker/day/2026-12-12" });
    await fileReport({ ...buildReport(new Error("e")), url: "/tracker" });
    expect(insert).not.toHaveBeenCalled();
    expect(localStorage.getItem("acadkit:pending-crashes")).toBeNull();
  });
});

describe("blockedSource", () => {
  it("keeps the origin of what the policy blocked and drops its path", () => {
    expect(blockedSource("https://evil.example/steal?pin=1234")).toBe("https://evil.example");
    expect(blockedSource("wss://x.supabase.co/realtime/v1")).toBe("wss://x.supabase.co");
  });

  it("names a scheme or a keyword as it is", () => {
    expect(blockedSource("data:image/png;base64,AAAA")).toBe("data:");
    expect(blockedSource("blob:https://acadkit.vercel.app/1234")).toBe("blob:");
    expect(blockedSource("inline")).toBe("inline");
    expect(blockedSource("eval")).toBe("eval");
    expect(blockedSource("")).toBe("inline");
  });
});
