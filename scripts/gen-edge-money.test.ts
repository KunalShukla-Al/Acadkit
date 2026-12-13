/** The push function can't import packages/core, so it carries a bundled copy of Money's rules. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OUT, bundle } from "./gen-edge-money.mjs";

describe("generated edge money", () => {
  it("is the current bundle of packages/core/src/money.ts", async () => {
    expect(readFileSync(OUT, "utf8"), "run node scripts/gen-edge-money.mjs").toBe(await bundle());
  });
});
