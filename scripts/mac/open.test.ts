import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openFromPhone, openTarget } from "./open.mjs";

let home: string;
let study: string;
let next: string;

beforeAll(() => {
  home = mkdtempSync(path.join(tmpdir(), "acadkit-open-"));
  study = path.join(home, "SRM_Sem3");
  next = path.join(home, "SRM_Sem4");
  mkdirSync(path.join(study, "OS"), { recursive: true });
  mkdirSync(path.join(next, "COA"), { recursive: true });
  writeFileSync(path.join(study, "OS", "u1.pdf"), "notes");
  writeFileSync(path.join(next, "COA", "u1.pdf"), "next term");
  writeFileSync(path.join(home, "secret.txt"), "not the study folder's");
  symlinkSync(home, path.join(study, "OS", "out"));
});
afterAll(() => rmSync(home, { recursive: true, force: true }));

const env = () => ({ STUDY_DIR: study, STUDY_NEXT_DIR: next });

describe("openTarget", () => {
  it("finds a file in the study folder, and in next semester's by its prefix", () => {
    expect(openTarget("OS/u1.pdf", env(), home)).toEqual({ full: path.join(study, "OS", "u1.pdf") });
    expect(openTarget("SRM_Sem4/COA/u1.pdf", env(), home)).toEqual({ full: path.join(next, "COA", "u1.pdf") });
  });

  it("refuses anything that leaves the folder, through .. or a link", () => {
    expect(openTarget("../secret.txt", env(), home).error).toBeTruthy();
    expect(openTarget("OS/out/secret.txt", env(), home)).toEqual({ error: "a link that leads outside the study folder" });
  });

  it("says when the file has gone, or is a folder", () => {
    expect(openTarget("OS/gone.pdf", env(), home)).toEqual({ error: "not in the study folder any more" });
    expect(openTarget("OS", env(), home)).toEqual({ error: "not a file" });
  });
});

describe("openFromPhone", () => {
  it("opens the file with macOS's open, and logs it", () => {
    const runs: string[][] = [];
    const lines: string[] = [];
    const run = (cmd: string, args: string[]) => (runs.push([cmd, ...args]), {});
    openFromPhone("OS/u1.pdf", env(), { log: (l: string) => lines.push(l), run, home } as never);
    expect(runs).toEqual([["/usr/bin/open", path.join(study, "OS", "u1.pdf")]]);
    expect(lines).toEqual(["opened OS/u1.pdf"]);
  });

  it("runs nothing for a path it refuses", () => {
    const runs: string[][] = [];
    const lines: string[] = [];
    openFromPhone("../secret.txt", env(), { log: (l: string) => lines.push(l), run: (c: string, a: string[]) => (runs.push([c, ...a]), {}), home } as never);
    expect(runs).toEqual([]);
    expect(lines[0]).toMatch(/^can't open \.\.\/secret\.txt: /);
  });
});
