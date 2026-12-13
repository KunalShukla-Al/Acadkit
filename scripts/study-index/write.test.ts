import { describe, expect, it } from "vitest";
import { writeChunks } from "./write.mjs";

type Res = { error: { message: string; code?: string } | null; status: number };
const ok: Res = { error: null, status: 201 };
const dropped: Res = { error: { message: "TypeError: fetch failed", code: "" }, status: 0 };
const refused: Res = { error: { message: "invalid byte sequence", code: "22021" }, status: 400 };

/** A study_chunks table that answers inserts from `script` in order, and logs every call. */
function fakeTable(script: Res[]) {
  const calls: string[] = [];
  const supabase = {
    from: () => ({
      delete: () => ({ eq: () => ({ eq: async () => (calls.push("delete"), ok) }) }),
      insert: async (rows: unknown[]) => (calls.push(`insert ${rows.length}`), script.shift() ?? ok),
    }),
  };
  return { supabase, calls };
}

const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ chunk_index: i }));
const noWait = { sleep: async () => {} };

describe("writeChunks", () => {
  it("clears the file, then inserts in batches of 100", async () => {
    const { supabase, calls } = fakeTable([]);
    expect(await writeChunks(supabase, "1234", "k", rows(250), noWait)).toBeNull();
    expect(calls).toEqual(["delete", "insert 100", "insert 100", "insert 50"]);
  });

  it("writes the whole file again after a dropped connection", async () => {
    const { supabase, calls } = fakeTable([ok, dropped]);
    expect(await writeChunks(supabase, "1234", "k", rows(150), noWait)).toBeNull();
    expect(calls).toEqual(["delete", "insert 100", "insert 50", "delete", "delete", "insert 100", "insert 50"]);
  });

  it("gives up after the last pause, leaving no half-written file", async () => {
    const { supabase, calls } = fakeTable([dropped, dropped, dropped]);
    const err = await writeChunks(supabase, "1234", "k", rows(10), { ...noWait, pauses: [1, 1] });
    expect(err?.message).toBe("TypeError: fetch failed");
    expect(calls).toEqual(["delete", "insert 10", "delete", "delete", "insert 10", "delete", "delete", "insert 10", "delete"]);
  });

  it("returns a refusal at once: trying again won't change the data", async () => {
    const { supabase, calls } = fakeTable([refused]);
    const err = await writeChunks(supabase, "1234", "k", rows(10), noWait);
    expect(err?.code).toBe("22021");
    expect(calls).toEqual(["delete", "insert 10", "delete"]);
  });
});
