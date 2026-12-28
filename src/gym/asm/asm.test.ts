import { describe, expect, it } from "vitest";
import { runAsm } from "./index";

const vars = { A: 2, B: 3, C: 4, D: 5 };
const X = (kind: Parameters<typeof runAsm>[0], src: string) => {
  const r = runAsm(kind, src, vars);
  expect(r.error).toBeUndefined();
  return r.memory.X;
};

describe("the small machines", () => {
  it("take the result first or last", () => {
    expect(X("3", "ADD R1, A, B\nADD R2, C, D\nMUL X, R1, R2")).toBe(45);
    expect(X("3", "Add A, B, R1\nAdd C, D, R2\nMul R1, R2, X")).toBe(45);
    expect(X("2", "MOV R1, A\nSUB R1, B\nMOV X, R1")).toBe(-1);
    expect(X("2", "Move A, R1\nSubtract B, R1\nMove R1, X")).toBe(-1);
    expect(X("load-store", "LOAD R1, A\nLOAD R2, B\nSUB R3, R1, R2\nSTORE R3, X")).toBe(-1);
  });

  it("keep the order of a subtraction on the stack", () => {
    expect(X("0", "PUSH A\nPUSH B\nSUB\nPOP X")).toBe(-1);
  });

  it("say what a machine doesn't have", () => {
    const text = (kind: Parameters<typeof runAsm>[0], src: string) => runAsm(kind, src, vars).error?.text;
    expect(text("0", "PUSH A\nADD")).toBe("ADD takes the top two values, and the stack has 1");
    expect(text("1", "LOAD R1")).toContain("only the accumulator");
    expect(text("load-store", "ADD R1, A, B")).toContain("Only LOAD and STORE touch memory");
    expect(text("2", "MOV R1, A\nDIV R1, #0")).toBe("This divides by zero");
    expect(text("3", "JUMP A")).toContain("no instruction JUMP");
  });

  it("don't let a program change the values it is given", () => {
    expect(runAsm("1", "LOAD A\nSTORE B", vars).error?.line).toBe(2);
  });
});
