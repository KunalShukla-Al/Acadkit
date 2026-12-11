import { describe, expect, it, vi } from "vitest";
import { handleSearch, type Caller } from "./handler.ts";
import { MAX_BODY_BYTES } from "./request.ts";

const post = (body: unknown, headers: Record<string, string> = { Authorization: "Bearer token" }) =>
  new Request("https://fn.test/study-search", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers });

function setup({ owns = true, error = null as { message: string } | null } = {}) {
  const embed = vi.fn(async () => [0.1, 0.2]);
  const nearest = vi.fn<Caller["nearest"]>(async () => ({ data: error ? null : [{ file_key: "1111/blobs/a.pdf" }], error }));
  const caller: Caller = { owns: vi.fn(async () => owns), nearest };
  return { embed, nearest, deps: { embed, asCaller: () => caller } };
}

describe("handleSearch", () => {
  it("answers the owner with the nearest passages, among every file or the scope's", async () => {
    const { deps, nearest } = setup();
    const res = await handleSearch(post({ query: "deadlock", device_id: "1111", limit: 24 }), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ results: [{ file_key: "1111/blobs/a.pdf" }] });
    expect(nearest).toHaveBeenLastCalledWith("1111", [0.1, 0.2], 24, undefined);
    await handleSearch(post({ query: "deadlock", device_id: "1111", keys: ["1111/blobs/a.pdf"] }), deps);
    expect(nearest).toHaveBeenLastCalledWith("1111", [0.1, 0.2], 12, ["1111/blobs/a.pdf"]);
  });

  it("refuses a signed-out request, another account's PIN, and too big a body, all before embedding", async () => {
    const signedOut = setup();
    expect((await handleSearch(post({ query: "x", device_id: "1111" }, {}), signedOut.deps)).status).toBe(401);
    const stranger = setup({ owns: false });
    expect((await handleSearch(post({ query: "x", device_id: "2222" }), stranger.deps)).status).toBe(403);
    const flood = setup();
    expect((await handleSearch(post("x".repeat(MAX_BODY_BYTES + 1)), flood.deps)).status).toBe(413);
    for (const s of [signedOut, stranger, flood]) {
      expect(s.embed).not.toHaveBeenCalled();
      expect(s.nearest).not.toHaveBeenCalled();
    }
  });

  it("answers no passages as an empty list, and hides the database's error text", async () => {
    const none = setup();
    none.nearest.mockResolvedValueOnce({ data: null, error: null });
    expect(await (await handleSearch(post({ query: "quantum", device_id: "1111" }), none.deps)).json()).toEqual({ results: [] });
    const broken = setup({ error: { message: 'relation "study_chunks" does not exist' } });
    const res = await handleSearch(post({ query: "x", device_id: "1111" }), broken.deps);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "search failed" });
  });

  it("answers the browser's preflight and refuses other methods", async () => {
    const { deps } = setup();
    expect((await handleSearch(new Request("https://fn.test/study-search", { method: "OPTIONS" }), deps)).headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect((await handleSearch(new Request("https://fn.test/study-search"), deps)).status).toBe(405);
  });
});
