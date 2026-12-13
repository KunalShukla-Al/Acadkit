import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pyqNote, questionText, readPaperbank } from "./paperbank.mjs";

describe("paperbank", () => {
  it("reads each folder's file, with paths as the manifest writes them", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "pb-"));
    await mkdir(path.join(root, "_src"));
    await writeFile(
      path.join(root, "_src", "acadkit_paperbank.json"),
      JSON.stringify({
        files: { "AI/07_PYQs/End_Sem/May_2025.pdf": { status: "current", kind: "end_sem", read: { quality: "fair" } } },
        questions: [
          { file: "AI/07_PYQs/End_Sem/May_2025.pdf", kind: "end_sem", text: "Explain A*.", options: [] },
          { file: "AI/07_PYQs/CT/key.pdf", kind: "ct", text: "Answer key text", options: [] },
        ],
        prereqs: [{ course: "21CSC206T", unit: 2, needs: [] }],
      })
    );
    const pb = await readPaperbank([{ root, prefix: "SRM_Sem4/" }], { log: () => {} });
    expect(pb.files.get("SRM_Sem4/AI/07_PYQs/End_Sem/May_2025.pdf")).toMatchObject({ status: "current", quality: "fair" });
    expect([...pb.questions.keys()]).toEqual(["SRM_Sem4/AI/07_PYQs/End_Sem/May_2025.pdf"]);
    expect(pb.prereqs).toHaveLength(1);
  });

  it("takes every paper the checked dataset has, class tests included, over the export", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "pb-"));
    await mkdir(path.join(root, "_src", "pyq_dataset"), { recursive: true });
    await writeFile(
      path.join(root, "_src", "acadkit_paperbank.json"),
      JSON.stringify({
        files: { "AI/End_Sem/May_2025.pdf": { status: "current", kind: "end_sem", read: { quality: "fair" } } },
        questions: [{ file: "AI/End_Sem/May_2025.pdf", kind: "end_sem", text: "Explain A* (as read).", options: [] }],
      })
    );
    const papers = [
      "subject\tpaper\tkind\ttest\tsession\tdate\tset\tscope\tchoice\tfile\tnote",
      "AI\tai-es-2025-05\tend\t\tMay 2025\t2025-05\t-\tmain\t\tAI/End_Sem/May_2025.pdf\t",
      "AI\tai-ft3-1\tct\tFT-III\t\t2025-04-03\tSet A\tmain\t\tAI/CT/FT3.pdf\ttyped from the scan",
      "AI\tai-ft3-2\tct\tFT-III\t\t2025-04-03\tSet B\tsibling\t\tAI/CT/FT3.pdf\ttyped from the scan",
    ].join("\n");
    const questions = [
      "subject\tpaper\tslot\tmarks\ttopic\ttype\ttext\tpage",
      "AI\tai-es-2025-05\tB21a\t12\tai_astar\tT\tExplain A* search.\t2",
      'AI\tai-ft3-1\tB11\t5\tai_minimax\tT\t"Trace ""minimax"" on the tree."\t1',
      "AI\tai-ft3-2\tB11\t5\tai_csp\tT\tSolve SEND+MORE=MONEY.\t3",
    ].join("\n");
    await writeFile(path.join(root, "_src", "pyq_dataset", "papers.tsv"), papers);
    await writeFile(path.join(root, "_src", "pyq_dataset", "questions.tsv"), questions);

    const pb = await readPaperbank([{ root, prefix: "" }], { log: () => {} });
    expect(pb.files.get("AI/End_Sem/May_2025.pdf")).toEqual({ status: "current", quality: "fair", year: 2025, kind: "end_sem" });
    expect(pb.files.get("AI/CT/FT3.pdf")).toEqual({ status: "current", quality: null, year: 2025, kind: "ct" });
    expect(pb.questions.get("AI/End_Sem/May_2025.pdf")).toEqual(["Explain A* search."]);
    expect(pb.questions.get("AI/CT/FT3.pdf")).toEqual(['Trace "minimax" on the tree.', "Solve SEND+MORE=MONEY."]);
  });

  it("is empty without a file", async () => {
    const pb = await readPaperbank([{ root: await mkdtemp(path.join(tmpdir(), "pb-")), prefix: "" }], { log: () => {} });
    expect(pb.files.size + pb.questions.size + pb.prereqs.length).toBe(0);
  });

  it("notes only what is unusual about a paper", () => {
    expect(pyqNote({ status: "current", quality: "good" })).toBeNull();
    expect(pyqNote({ status: "old", quality: "poor" })).toEqual({ status: "old", quality: "poor" });
  });

  it("writes MCQ options after the question", () => {
    expect(questionText({ text: "Var(X)?", options: ["1", "2", "", "4"] })).toBe("Var(X)? (A) 1 (B) 2 (C) 4");
  });
});
