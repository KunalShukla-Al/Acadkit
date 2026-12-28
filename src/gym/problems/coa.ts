import type { MachineKind } from "../asm";
import type { AsmProblem } from "../types";

const ABOUT: Record<MachineKind, string> = {
  "0": "Zero-address (stack) machine. PUSH A, POP X, and ADD, SUB, MUL, DIV on the top two values.",
  "1": "One-address machine. It has only the accumulator: LOAD A, STORE X, and ADD, SUB, MUL, DIV with one place.",
  "2": "Two-address machine, such as MOV R1, A and ADD R1, B, which puts R1 + B in R1.",
  "3": "Three-address machine, such as ADD R1, A, B, which puts A + B in R1.",
  "load-store": "Load/store (RISC) machine. Only LOAD R1, A and STORE X, R1 use memory. ADD R3, R1, R2 works on registers.",
};
const STARTER: Record<MachineKind, string> = { "0": "PUSH A\n", "1": "LOAD A\n", "2": "MOV R1, A\n", "3": "", "load-store": "LOAD R1, A\n" };

const m = (p: Omit<AsmProblem, "lang" | "starter" | "result" | "unit" | "ask"> & { formula: string; note?: string; result?: string }): AsmProblem => {
  const { formula, note, result = "X", ...rest } = p;
  return { ...rest, result, unit: 2, lang: "asm", starter: STARTER[p.machine], ask: `Evaluate ${formula}. ${ABOUT[p.machine]}${note ? ` ${note}` : ""}` };
};

const ABCD = [{ A: 2, B: 3, C: 4, D: 5 }, { A: 10, B: -4, C: 7, D: 1 }];
const FIVE = [{ A: 20, B: 4, C: 30, D: 2, E: 5, F: 4, G: 5 }, { A: 7, B: 9, C: 50, D: 3, E: 6, F: 8, G: 2 }];
const RP = [{ R: 6, P: 4, E: 3, K: 2, B: 5, L: 18, G: 3, S: 7 }, { R: 1, P: 8, E: 2, K: 9, B: 1, L: 20, G: 4, S: 0 }];
const MNO = [{ M: 10, N: 4, O: 5, P: 3, Q: 2 }, { M: 7, N: -1, O: 3, P: 2, Q: 2 }];
const POLY = [{ X: 3 }, { X: -4 }, { X: 0 }];

const SUM = "X = (A + B) * (C + D)";
const LONG = "X = (A - B) * (((C - D * E) / F) / G)";
const Z = "Z = (R + P) * E + K * B - L / G - S";
const ORDER = "Order matters in SUB and DIV: the value pushed first is on the left.";

export const COA: AsmProblem[] = [
  m({
    id: "coa-sum0", title: "(A + B) × (C + D), zero-address", papers: 4, machine: "0", formula: SUM, tests: ABCD,
    answer: "PUSH A\nPUSH B\nADD\nPUSH C\nPUSH D\nADD\nMUL\nPOP X\n",
    hints: ["Write it in postfix first: A B + C D + *.", "Each letter becomes a PUSH, and each sign an instruction with nothing after it.", "At the end the answer is alone on the stack. POP X stores it."],
    exam: "8 instructions. Only PUSH and POP carry an address.",
  }),
  m({
    id: "coa-sum1", title: "(A + B) × (C + D), one-address", papers: 4, machine: "1", formula: SUM, tests: ABCD, note: "Use T for a value you need later.",
    answer: "LOAD A\nADD B\nSTORE T\nLOAD C\nADD D\nMUL T\nSTORE X\n",
    hints: ["LOAD A, then ADD B leaves A + B in the accumulator.", "The next LOAD wipes it out, so STORE T first.", "Work out C + D, MUL T, and STORE X."],
    exam: "7 instructions, and a temporary place T in memory.",
  }),
  m({
    id: "coa-sum2", title: "(A + B) × (C + D), two-address", papers: 4, machine: "2", formula: SUM, tests: ABCD,
    answer: "MOV R1, A\nADD R1, B\nMOV R2, C\nADD R2, D\nMUL R1, R2\nMOV X, R1\n",
    hints: ["Copy A into R1 and add B to it. Do the same for C and D in R2.", "Multiply R1 by R2, then MOV X, R1."],
    exam: "6 instructions. One place is both a source and the destination, so copy a value first if you want to keep it.",
  }),
  m({
    id: "coa-sum3", title: "(A + B) × (C + D), three-address", papers: 4, machine: "3", formula: SUM, tests: ABCD,
    answer: "ADD R1, A, B\nADD R2, C, D\nMUL X, R1, R2\n",
    hints: ["One instruction can add two values from memory and put the result in a register.", "Three instructions are enough."],
    exam: "3 instructions, the shortest program, with the longest instructions.",
  }),
  m({
    id: "coa-sumrisc", title: "(A + B) × (C + D), load/store", papers: 4, machine: "load-store", formula: SUM, tests: ABCD,
    answer: "LOAD R1, A\nLOAD R2, B\nLOAD R3, C\nLOAD R4, D\nADD R1, R1, R2\nADD R3, R3, R4\nMUL R1, R1, R3\nSTORE X, R1\n",
    hints: ["First load all four values into registers.", "Then do the arithmetic on registers only, and STORE at the end."],
    exam: "8 instructions. Each is short and quick, which suits a pipeline.",
  }),
  m({
    id: "coa-diff0", title: "(A − B) × (C − D), zero-address", papers: 1, machine: "0", formula: "X = (A - B) * (C - D)", tests: ABCD, note: ORDER,
    answer: "PUSH A\nPUSH B\nSUB\nPUSH C\nPUSH D\nSUB\nMUL\nPOP X\n",
    hints: ["Postfix: A B - C D - *.", "PUSH A, PUSH B, SUB gives A - B."],
  }),
  m({
    id: "coa-diff1", title: "(A − B) × (C − D), one-address", papers: 1, machine: "1", formula: "X = (A - B) * (C - D)", tests: ABCD,
    answer: "LOAD A\nSUB B\nSTORE T\nLOAD C\nSUB D\nMUL T\nSTORE X\n",
    hints: ["It has the same shape as the sum, with SUB.", "SUB B means accumulator - B."],
  }),
  m({
    id: "coa-long0", title: "(A − B) × (C − D × E) ÷ F ÷ G, zero-address", papers: 2, machine: "0", formula: LONG, tests: FIVE, note: ORDER,
    answer: "PUSH A\nPUSH B\nSUB\nPUSH C\nPUSH D\nPUSH E\nMUL\nSUB\nPUSH F\nDIV\nPUSH G\nDIV\nMUL\nPOP X\n",
    hints: ["Postfix: A B - C D E * - F / G / *.", "C waits on the stack while D * E is worked out, and then SUB gives C - D * E."],
  }),
  m({
    id: "coa-long1", title: "(A − B) × (C − D × E) ÷ F ÷ G, one-address", papers: 2, machine: "1", formula: LONG, tests: FIVE, note: "Use T1 and T2 for values you need later.",
    answer: "LOAD D\nMUL E\nSTORE T1\nLOAD C\nSUB T1\nDIV F\nDIV G\nSTORE T1\nLOAD A\nSUB B\nMUL T1\nSTORE X\n",
    hints: ["Begin with the innermost part, D * E, and STORE it.", "Then LOAD C, SUB T1, and divide by F and by G.", "Store that, work out A - B, and multiply."],
    exam: "Begin with what is on the right of a minus sign or a division, because the accumulator is always the left side.",
  }),
  m({
    id: "coa-long2", title: "(A − B) × (C − D × E) ÷ F ÷ G, two-address", papers: 2, machine: "2", formula: LONG, tests: FIVE,
    answer: "MOV R1, A\nSUB R1, B\nMOV R2, D\nMUL R2, E\nMOV R3, C\nSUB R3, R2\nDIV R3, F\nDIV R3, G\nMUL R1, R3\nMOV X, R1\n",
    hints: ["Keep A - B in R1 and D * E in R2.", "C - D * E needs its own register: MOV R3, C and then SUB R3, R2."],
  }),
  m({
    id: "coa-long3", title: "(A − B) × (C − D × E) ÷ F ÷ G, three-address", papers: 2, machine: "3", formula: LONG, tests: FIVE,
    answer: "SUB R1, A, B\nMUL R2, D, E\nSUB R2, C, R2\nDIV R2, R2, F\nDIV R2, R2, G\nMUL X, R1, R2\n",
    hints: ["There are six signs in the formula, so six instructions.", "SUB R2, C, R2 gives C - R2, with the order kept."],
  }),
  m({
    id: "coa-z0", title: "(R + P) × E + K × B − L ÷ G − S, zero-address", papers: 1, machine: "0", formula: Z, tests: RP, note: ORDER, result: "Z",
    answer: "PUSH R\nPUSH P\nADD\nPUSH E\nMUL\nPUSH K\nPUSH B\nMUL\nADD\nPUSH L\nPUSH G\nDIV\nSUB\nPUSH S\nSUB\nPOP Z\n",
    hints: ["Postfix: R P + E * K B * + L G / - S -.", "Signs of equal rank go from left to right, so subtract L / G first and S last."],
  }),
  m({
    id: "coa-z1", title: "(R + P) × E + K × B − L ÷ G − S, one-address", papers: 1, machine: "1", formula: Z, tests: RP, result: "Z",
    answer: "LOAD K\nMUL B\nSTORE T1\nLOAD L\nDIV G\nSTORE T2\nLOAD R\nADD P\nMUL E\nADD T1\nSUB T2\nSUB S\nSTORE Z\n",
    hints: ["Work out K * B and L / G first, and store them as T1 and T2.", "Then go straight through from R: ADD P, MUL E, ADD T1, SUB T2, SUB S."],
  }),
  m({
    id: "coa-z2", title: "(R + P) × E + K × B − L ÷ G − S, two-address", papers: 1, machine: "2", formula: Z, tests: RP, result: "Z",
    answer: "MOV R1, R\nADD R1, P\nMUL R1, E\nMOV R2, K\nMUL R2, B\nADD R1, R2\nMOV R3, L\nDIV R3, G\nSUB R1, R3\nSUB R1, S\nMOV Z, R1\n",
    hints: ["Build the answer in R1, and use R2 and R3 for K * B and L / G.", "R alone is a place in memory. R1, R2 and R3 are the registers."],
  }),
  m({
    id: "coa-z3", title: "(R + P) × E + K × B − L ÷ G − S, three-address", papers: 1, machine: "3", formula: Z, tests: RP, result: "Z",
    answer: "ADD R1, R, P\nMUL R1, R1, E\nMUL R2, K, B\nADD R1, R1, R2\nDIV R3, L, G\nSUB R1, R1, R3\nSUB Z, R1, S\n",
    hints: ["Seven signs, so seven instructions.", "The last one can put its result straight into Z."],
  }),
  m({
    id: "coa-zrisc", title: "(R + P) × E + K × B − L ÷ G − S, load/store", papers: 1, machine: "load-store", formula: Z, tests: RP, result: "Z",
    answer: "LOAD R1, R\nLOAD R2, P\nLOAD R3, E\nLOAD R4, K\nLOAD R5, B\nLOAD R6, L\nLOAD R7, G\nLOAD R8, S\nADD R1, R1, R2\nMUL R1, R1, R3\nMUL R4, R4, R5\nADD R1, R1, R4\nDIV R6, R6, R7\nSUB R1, R1, R6\nSUB R1, R1, R8\nSTORE Z, R1\n",
    hints: ["Eight values, so eight LOADs.", "Then seven instructions on registers, and one STORE."],
    exam: "16 instructions, against 7 on the three-address machine. That is the usual comparison question.",
  }),
  m({
    id: "coa-mno1", title: "(M + N × O) ÷ (P × Q), one-address", papers: 1, machine: "1", formula: "X = (M + N * O) / (P * Q)", tests: MNO, note: "Use T for a value you need later.",
    answer: "LOAD P\nMUL Q\nSTORE T\nLOAD N\nMUL O\nADD M\nDIV T\nSTORE X\n",
    hints: ["The bottom part must be ready before you divide, so begin with P * Q and store it.", "N * O + M is the same as M + N * O, so nothing else needs storing."],
  }),
  m({
    id: "coa-poly1", title: "x² + 2x + 3, one-address", papers: 1, machine: "1", formula: "Y = X * X + 2 * X + 3", tests: POLY, result: "Y", note: "Write a plain number as #2.",
    answer: "LOAD X\nADD #2\nMUL X\nADD #3\nSTORE Y\n",
    hints: ["x² + 2x + 3 is the same as (x + 2)x + 3. That needs no temporary place.", "LOAD X, ADD #2, MUL X, ADD #3."],
    exam: "Taking x out like this is Horner's rule. It uses one multiplication in place of two.",
  }),
  m({
    id: "coa-poly2", title: "x² + 2x + 3, two-address", papers: 1, machine: "2", formula: "Y = X * X + 2 * X + 3", tests: POLY, result: "Y", note: "Write a plain number as #2.",
    answer: "MOV R1, X\nADD R1, #2\nMUL R1, X\nADD R1, #3\nMOV Y, R1\n",
    hints: ["Use (x + 2)x + 3.", "Copy X into R1 first, so that X keeps its value for the MUL."],
  }),
  m({
    id: "coa-poly3", title: "x² + 2x + 3, three-address", papers: 1, machine: "3", formula: "Y = X * X + 2 * X + 3", tests: POLY, result: "Y", note: "Write a plain number as #2.",
    answer: "ADD R1, X, #2\nMUL R1, R1, X\nADD Y, R1, #3\n",
    hints: ["Use (x + 2)x + 3, which is three signs and three instructions."],
  }),
];
