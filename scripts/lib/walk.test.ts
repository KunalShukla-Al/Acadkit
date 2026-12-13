import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { walk } from "./walk.mjs";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "walk-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function put(rel: string) {
  await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await writeFile(path.join(root, rel), "x");
}

describe("walk", () => {
  it("keeps study files and leaves build assets on the Mac", async () => {
    for (const rel of [
      "DBMS/10_Project/Stage_1B/Report.docx",
      "DBMS/10_Project/Stage_1B/fonts/Inter-Bold.ttf",
      "DBMS/10_Project/Stage_0/theme/fonts/inter.woff2",
      "DBMS/10_Project/Stage_0/theme/AcadKit.css",
      "DBMS/10_Project/Stage_1B.zip",
      "DBMS/10_Project/Stage_0/_theme/AcadKit.css",
      "DBMS/_src/notes.md",
      "DBMS/.DS_Store",
      "DBMS/~$Report.docx",
    ]) {
      await put(rel);
    }
    expect((await walk(root)).sort()).toEqual([
      "DBMS/10_Project/Stage_0/theme/AcadKit.css",
      "DBMS/10_Project/Stage_1B/Report.docx",
    ]);
  });
});
