import { describe, expect, it } from "vitest";
import { formatRolling, rollColumns } from "./rolling";

const rolled = (to: string, from: string | null) =>
  rollColumns(to, from)
    .map((c) => (c.rolled ? `${c.was ?? "_"}>${c.char}` : c.char))
    .join(" ");

describe("rollColumns", () => {
  it("rolls nothing the first time", () => {
    expect(rolled("82", null)).toBe("8 2");
  });

  it("rolls only the digits that changed, ones under ones", () => {
    expect(rolled("83", "82")).toBe("8 2>3");
    expect(rolled("100", "99")).toBe("_>1 9>0 9>0");
    expect(rolled("9", "10")).toBe("0>9");
  });

  it("lines decimals up at the point", () => {
    expect(rolled("10.25", "9.5")).toBe("_>1 9>0 . 5>2 _>5");
  });

  it("never rolls the point or a unit", () => {
    expect(rollColumns("9.5%", "9%").find((c) => c.char === ".")?.rolled).toBe(false);
  });

  it("keys whole digits by place, so a new leading digit leaves the ones in their column", () => {
    expect(rollColumns("10", "9").map((c) => c.key)).toEqual(["i1", "i0"]);
  });
});

describe("formatRolling", () => {
  it("keeps fixed places, trims them, or shows the number as it is", () => {
    expect(formatRolling(82.46, 0)).toBe("82");
    expect(formatRolling(18.5, 2)).toBe("18.50");
    expect(formatRolling(18.5, 2, true)).toBe("18.5");
    expect(formatRolling(8.65)).toBe("8.65");
  });
});
