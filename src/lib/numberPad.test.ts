import { describe, expect, it } from "vitest";
import { applyKey } from "@/lib/numberPad";

describe("a number pad key", () => {
  it("types a score, point and all", () => {
    const typed = (["1", "2", ".", "5"] as const).reduce((v, k) => applyKey(v, k), "");
    expect(typed).toBe("12.5");
  });

  it("starts a bare point at zero, and takes one point only", () => {
    expect(applyKey("", ".")).toBe("0.");
    expect(applyKey("4.5", ".")).toBe("4.5");
  });

  it("replaces a lone zero instead of leading with it", () => {
    expect(applyKey("0", "7")).toBe("7");
    expect(applyKey("0", ".")).toBe("0.");
  });

  it("deletes the last character, and stops at six", () => {
    expect(applyKey("12.5", "back")).toBe("12.");
    expect(applyKey("", "back")).toBe("");
    expect(applyKey("100.25", "1")).toBe("100.25");
  });
});
