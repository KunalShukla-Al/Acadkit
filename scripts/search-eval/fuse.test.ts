import { describe, expect, it } from "vitest";
import { fuseHits } from "./fuse.ts";

const p = (key: string, i = 0, similarity = 0.9) => ({ file_key: key, chunk_index: i, page: 1, content: key, similarity });

describe("fuseHits", () => {
  it("puts a passage both lists hold above one only either holds", () => {
    const fused = fuseHits([p("a"), p("b")], [p("c"), p("b")], { k: 60 });
    expect(fused.map((h) => h.file_key)).toEqual(["b", "a", "c"]);
  });

  it("keeps the cosine from meaning, and none for a passage only terms found", () => {
    const fused = fuseHits([p("a", 0, 0.8)], [p("t")]);
    expect(fused.find((h) => h.file_key === "a")?.similarity).toBe(0.8);
    expect(fused.find((h) => h.file_key === "t")?.similarity).toBeNull();
  });

  it("weighs exact terms as asked, and keeps the limit", () => {
    expect(fuseHits([p("a")], [p("t")], { termWeight: 0.5 })[0].file_key).toBe("a");
    expect(fuseHits([p("a")], [p("t")], { termWeight: 2 })[0].file_key).toBe("t");
    expect(fuseHits([p("a"), p("b"), p("c")], [], { limit: 2 })).toHaveLength(2);
  });
});
