import { describe, expect, it } from "vitest";
import { unify } from "./ai";
import { pipeline } from "./coa";
import { closure, conflicts, keysOf, orders } from "./dbms";
import { asks, Dice, range, right, sum, type Drill, type Grid, type Sheet } from "./kit";
import { AI } from "./ai";
import { COA } from "./coa";
import { DAA } from "./daa";
import { DBMS } from "./dbms";
import { area, PS } from "./ps";

const ALL = [...DAA, ...DBMS, ...AI, ...COA, ...PS];
const SEEDS = range(1, 60);
const find = (id: string) => ALL.find((x) => x.id === id)!;
/** The answer in a row, by the row's name. */
const wants = (s: Sheet, row: string | RegExp, grid?: number): string[] => {
  const rows = (grid === undefined ? s.grids : [s.grids[grid]]).flatMap((g) => g.rows);
  const r = rows.find((x) => (typeof row === "string" ? x.name === row : row.test(x.name ?? "")));
  if (!r) throw new Error(`No row ${row}`);
  return r.cells.map((c) => (typeof c === "string" ? c : c.want));
};
const column = (g: Grid, i: number) => g.rows.map((r) => (typeof r.cells[i] === "string" ? (r.cells[i] as string) : (r.cells[i] as { want: string }).want));
const nums = (text: string) => (text.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const each = (id: string, check: (s: Sheet) => void) => {
  for (const seed of SEEDS) check(find(id).make(new Dice(seed)));
};
const given = (s: Sheet, i = 0) => (s.given![i] as { grid: Grid }).grid;
const text = (s: Sheet, i = 0) => (s.given![i] as { text: string }).text;
const figure = (s: Sheet) => (s.given!.find((g) => "figure" in g) as { figure: { edges: { a: string; b: string; note?: string }[]; nodes: { id: string; note?: string }[] } }).figure;

describe("every sheet", () => {
  it("has its own id, and a unit from 1 to 5", () => {
    expect(new Set(ALL.map((x) => x.id)).size).toBe(ALL.length);
    for (const x of ALL) expect(x.unit >= 1 && x.unit <= 5 && x.rule.length > 20).toBe(true);
  });
  it.each(ALL.map((x) => [x.id, x] as [string, Drill]))("%s: its own answers are right, and blanks aren't", (_id, drill) => {
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const s = drill.make(new Dice(seed));
      const list = asks(s);
      expect(list.length).toBeGreaterThan(2);
      for (const { ask } of list) {
        expect(right(ask, ask.want), JSON.stringify(ask)).toBe(true);
        expect(right(ask, ""), JSON.stringify(ask)).toBe(false);
        expect(ask.want).not.toMatch(/NaN|undefined|Infinity/);
        if (ask.options) expect(ask.options).toContain(ask.want);
      }
      for (const g of s.grids) for (const r of g.rows) {
        if (g.head) expect(r.cells.length + (r.name !== undefined && g.head.length > r.cells.length ? 1 : 0)).toBe(g.head.length);
        expect(r.why ?? "").not.toMatch(/NaN|undefined|Infinity/);
      }
      expect(JSON.stringify(s)).toBe(JSON.stringify(drill.make(new Dice(seed))));
      seen.add(JSON.stringify(s));
    }
    // New numbers really are new.
    expect(seen.size).toBeGreaterThan(20);
  });
});

describe("marking", () => {
  const ask = (want: string, as: Parameters<typeof right>[0]["as"], more = {}) => ({ want, as, ...more });
  it("reads numbers the ways they are written", () => {
    for (const t of ["0.25", ".25", "1/4", " 0.250 ", "+0.25"]) expect(right(ask("0.25", "num"), t), t).toBe(true);
    expect(right(ask("-3", "num"), "−3")).toBe(true);
    expect(right(ask("1200", "num"), "1,200")).toBe(true);
    for (const t of ["", "x", "0.2.5", "25"]) expect(right(ask("0.25", "num"), t), t).toBe(false);
  });
  it("reads lists and sets however they are divided", () => {
    for (const t of ["3 1 2", "3,1,2", "[3, 1, 2]", "3 → 1 → 2", "3-1-2"]) expect(right(ask("3 1 2", "list"), t), t).toBe(true);
    expect(right(ask("3 1 2", "list"), "1 2 3")).toBe(false);
    expect(right(ask("-3 1", "list"), "-3, 1")).toBe(true);
    for (const t of ["A B", "b,a", "{A, B}", "AB"]) expect(right(ask("A B", "set"), t), t).toBe(true);
    expect(right(ask("A B", "set"), "A")).toBe(false);
    expect(right(ask("T1 T2", "list"), "T1 → T2")).toBe(true);
    expect(right(ask("AC, AB", "keys"), "ab, ca")).toBe(true);
    expect(right(ask("AC", "keys"), "a, c")).toBe(false);
  });
  it("reads infinity and bits", () => {
    for (const t of ["∞", "inf", "INF", "infinity"]) expect(right(ask("∞", "text"), t), t).toBe(true);
    expect(right(ask("-∞", "text"), "-inf")).toBe(true);
    expect(right(ask("-∞", "text"), "inf")).toBe(false);
    expect(right(ask("0101", "bits"), "01 01")).toBe(true);
    expect(right(ask("0101", "bits"), "101")).toBe(false);
    expect(right(ask("101", "frac"), "10100000")).toBe(true);
  });
});

describe("algorithms, worked another way", () => {
  it("sorts end sorted", () => {
    for (const id of ["daa-insertion", "daa-merge", "daa-quick"])
      each(id, (s) => {
        const a = nums(s.ask.split(" with ")[0]);
        const cols = column(s.grids[0], s.grids[0].rows[0].cells.length - 1);
        expect(nums(cols[cols.length - 1])).toEqual([...a].sort((x, y) => x - y));
      });
  });
  it("the largest subarray", () => each("daa-maxsub", (s) => {
    const a = nums(s.ask);
    let [best, now] = [-Infinity, 0];
    for (const v of a) best = Math.max(best, (now = Math.max(now, 0) + v));
    expect(Number(wants(s, "Answer")[0])).toBe(best);
  }));
  it("0/1 knapsack", () => each("daa-01knap", (s) => {
    const cap = nums(s.ask)[0];
    const [w, p] = given(s).rows.map((r) => r.cells.map(Number));
    const all = range(0, 15).map((m) => range(0, 3).filter((i) => (m >> i) & 1)).filter((t) => sum(t.map((i) => w[i])) <= cap);
    expect(Number(wants(s, "Largest profit")[0])).toBe(Math.max(...all.map((t) => sum(t.map((i) => p[i])))));
    const took = nums(wants(s, "Items taken")[0]).map((i) => i - 1);
    expect(sum(took.map((i) => p[i]))).toBe(Number(wants(s, "Largest profit")[0]));
  }));
  it("Kruskal and Prim agree on the least of all spanning trees", () => {
    const least = (s: Sheet) => {
      const e = figure(s).edges.map((x) => [x.a, x.b, Number(x.note)] as const);
      let best = Infinity;
      for (let m = 0; m < 2 ** e.length; m++) {
        const pick = e.filter((_, i) => (m >> i) & 1);
        if (pick.length !== 5) continue;
        const seen = new Set(["A"]);
        for (let i = 0; i < 5; i++) for (const [a, b] of pick) if (seen.has(a) || seen.has(b)) seen.add(a).add(b);
        if (seen.size === 6) best = Math.min(best, sum(pick.map((x) => x[2])));
      }
      return best;
    };
    each("daa-kruskal", (s) => expect(Number(wants(s, "Weight of the tree")[0])).toBe(least(s)));
    each("daa-prim", (s) => expect(Number(column(s.grids[0], 2)[4])).toBe(least(s)));
  });
  it("matrix chain and LCS", () => {
    each("daa-mcm", (s) => {
      const p = nums(s.ask.split("where")[1].replace(/A\d/g, "")).filter((_, i) => i % 2 === 0 || i === 7);
      const go = (i: number, j: number): number => (i === j ? 0 : Math.min(...range(i, j - 1).map((k) => go(i, k) + go(k + 1, j) + p[i - 1] * p[k] * p[j])));
      expect(Number(wants(s, "m[1, 4]")[0])).toBe(go(1, 4));
    });
    each("daa-lcs", (s) => {
      const [x, y] = s.ask.match(/\b[A-D]{5,6}\b/g)!;
      const go = (i: number, j: number): number => (i < 0 || j < 0 ? 0 : x[i] === y[j] ? go(i - 1, j - 1) + 1 : Math.max(go(i - 1, j), go(i, j - 1)));
      expect(Number(wants(s, "Its length")[0])).toBe(go(4, 5));
      expect(wants(s, "One of them")[0]).toHaveLength(go(4, 5));
    });
  });
  it("Strassen gives the ordinary product through M1 to M7", () => each("daa-strassen", (s) => {
    const m = [0, ...column(s.grids[0], 0).map(Number)];
    expect(column(s.grids[1], 0).map(Number)).toEqual([m[1] + m[4] - m[5] + m[7], m[3] + m[5], m[2] + m[4], m[1] - m[2] + m[3] + m[6]]);
  }));
  it("Huffman: no prefix code is shorter", () => each("daa-huffman", (s) => {
    const f = given(s).rows[0].cells.map(Number);
    const len = column({ rows: s.grids[1].rows[0].cells.map((c) => ({ cells: [c] })) }, 0).map(Number);
    expect(sum(len.map((l) => 2 ** -l))).toBe(1);
    const pool = [...f];
    let cost = 0;
    while (pool.length > 1) {
      pool.sort((a, b) => a - b);
      const j = pool.shift()! + pool.shift()!;
      cost += j;
      pool.push(j);
    }
    expect(Number(wants(s, "Bits in the whole message")[0])).toBe(cost);
  }));
  it("the TSP bound is never more than the best tour", () => each("daa-tsp", (s) => {
    const m = given(s).rows.map((r) => r.cells.map((c) => (c === "∞" ? Infinity : Number(c))));
    const tours = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]].map(([a, b, c]) => m[0][a] + m[a][b] + m[b][c] + m[c][0]);
    expect(Number(wants(s, "Lower bound")[0])).toBeLessThanOrEqual(Math.min(...tours));
  }));
  it("subset sums, and Rabin–Karp's hits", () => {
    each("daa-subset", (s) => {
      const target = nums(s.ask.split("adds to")[1])[0];
      const g = s.grids[0].rows;
      expect(Number((g[g.length - 1].cells[0] as { want: string }).want)).toBe(target);
    });
    each("daa-rk", (s) => {
      const [p, t] = s.ask.match(/\d+/g)!;
      expect(column(s.grids[1], 2).flatMap((r, i) => (r === "match" ? [i] : []))).toEqual(range(0, 7).filter((i) => t.startsWith(p, i)));
    });
  });
});

describe("AI, worked another way", () => {
  const cheapest = (s: Sheet) => {
    const e = figure(s).edges;
    const go = (n: string): number => (n === "G" ? 0 : Math.min(Infinity, ...e.filter((x) => x.a === n).map((x) => Number(x.note) + go(x.b))));
    return go("S");
  };
  it("uniform cost and A* find the cheapest path", () => {
    for (const id of ["ai-ucs", "ai-astar"]) each(id, (s) => expect(Number(wants(s, "Its cost")[0])).toBe(cheapest(s)));
  });
  it("every path follows the graph's edges", () => {
    for (const id of ["ai-bfs", "ai-dfs", "ai-ucs", "ai-greedy", "ai-astar"])
      each(id, (s) => {
        const p = wants(s, "Path")[0].split(" ");
        expect([p[0], p[p.length - 1]]).toEqual(["S", "G"]);
        for (const [i, n] of p.slice(1).entries()) expect(figure(s).edges.some((e) => e.a === p[i] && e.b === n)).toBe(true);
      });
  });
  it("breadth first takes the fewest edges", () => each("ai-bfs", (s) => {
    const e = figure(s).edges;
    let [now, steps] = [new Set(["S"]), 0];
    for (; !now.has("G"); steps++) now = new Set(e.filter((x) => now.has(x.a)).map((x) => x.b));
    expect(wants(s, "Path")[0].split(" ")).toHaveLength(steps + 1);
  }));
  it("alpha-beta gives minimax's value", () => {
    const value = (s: Sheet) => {
      const v = figure(s).nodes.filter((n) => n.id.startsWith("#")).map((n) => Number(n.note));
      const pair = (a: number[], f: (...x: number[]) => number) => range(0, a.length / 2 - 1).map((i) => f(a[2 * i], a[2 * i + 1]));
      return pair(pair(pair(v, Math.max), Math.min), Math.max)[0];
    };
    each("ai-minimax", (s) => expect(Number(wants(s, "A (MAX)")[0])).toBe(value(s)));
    each("ai-alphabeta", (s) => expect(Number(wants(s, "Value of the tree")[0])).toBe(value(s)));
  });
  it("unifies, and refuses what can't be", () => {
    expect(unify(["x", "Mary"], ["John", "y"])).toEqual({ x: "John", y: "Mary" });
    expect(unify(["x", "x"], ["John", "y"])).toEqual({ x: "John", y: "John" });
    expect(unify(["y", "f(y)"], ["John", "x"])).toEqual({ y: "John", x: "f(John)" });
    expect(unify(["x", "x"], ["John", "Mary"])).toMatch(/John and Mary/);
    expect(unify(["x", "y"], ["f(x)", "John"])).toMatch(/contains x/);
    expect(unify(["John"], ["f(x)"])).toMatch(/can't/);
  });
  it("colours no two neighbours alike", () => each("ai-colour", (s) => {
    const c = Object.fromEntries(column(s.grids[0], 0).map((v, i) => ["ABCDE"[i], v]));
    for (const e of figure(s).edges) expect(c[e.a]).not.toBe(c[e.b]);
  }));
});

describe("computer architecture, worked another way", () => {
  const val = (b: string) => parseInt(b, 2) - (b[0] === "1" ? 2 ** b.length : 0);
  it("the registers end holding the answer", () => {
    each("coa-booth", (s) => {
      const rows = s.grids[1].rows;
      const [a, q] = wants({ ...s, grids: [{ rows: [rows[4]] }] }, "Step 5").slice(2, 4);
      expect(val(a + q)).toBe(Number(wants(s, "Product in decimal")[0]));
    });
    each("coa-seqmul", (s) => {
      const [, a, q] = wants(s, "Step 4");
      expect(parseInt(a + q, 2)).toBe(Number(wants(s, "Product in decimal")[0]));
    });
    for (const id of ["coa-restoring", "coa-nonrestoring"])
      each(id, (s) => {
        const [n, m] = nums(s.ask);
        const last = wants(s, "Step 4");
        expect(parseInt(last[last.length - 1], 2)).toBe(Math.floor(n / m));
        expect([Number(wants(s, "Quotient")[0]) * m + Number(wants(s, "Remainder")[0])]).toEqual([n]);
        const a = val(last[last.length - 2]);
        expect(a < 0 ? a + m : a).toBe(n % m);
      });
  });
  it("bit pairs add up to the product", () => each("coa-bitpair", (s) => {
    const [m, q] = nums(s.ask);
    expect(sum(column(s.grids[0], 2).map(Number))).toBe(m * q);
    expect(sum(column(s.grids[0], 1).map((v, i) => Number(v) * 4 ** i))).toBe(q);
  }));
  it("look-ahead and carry-save sums", () => {
    each("coa-cla", (s) => {
      const [a, b] = s.ask.match(/[01]{4}/g)!.map((x) => parseInt(x, 2));
      const c0 = Number(/C0 = (\d)/.exec(s.ask)![1]);
      expect(parseInt(wants(s, /^Carry out/)[0], 2)).toBe(a + b + c0);
      expect(parseInt([...column(s.grids[0], 3)].reverse().join(""), 2)).toBe((a + b + c0) % 16);
    });
    each("coa-csa", (s) => expect(parseInt(wants(s, /^S \+/)[0], 2)).toBe(sum(s.ask.match(/[01]{4}/g)!.map((x) => parseInt(x, 2)))));
  });
  it("IEEE fields rebuild the number", () => each("coa-ieee", (s) => {
    const v = nums(s.ask)[0];
    const bits = parseInt(wants(s, /hex/)[0], 16).toString(2).padStart(32, "0");
    const f = wants(s, /^Fraction/)[0].padEnd(23, "0");
    expect(bits).toBe(wants(s, "Sign bit")[0] + wants(s, /^Exponent/)[0] + f);
    expect((v < 0 ? -1 : 1) * (1 + parseInt(f, 2) / 2 ** 23) * 2 ** Number(wants(s, "e")[0])).toBe(v);
  }));
  it("stalls: a register is read no earlier than it is written", () => {
    expect(pipeline([[], []])).toEqual([[1, 2, 3, 4, 5], [2, 3, 4, 5, 6]]);
    expect(pipeline([[], [0]])[1]).toEqual([2, 5, 6, 7, 8]);
    expect(pipeline([[], [], [0]])[2]).toEqual([3, 5, 6, 7, 8]);
    each("coa-hazard", (s) => {
      const t = s.grids[0].rows.map((_, i) => column({ rows: s.grids[0].rows[i].cells.map((c) => ({ cells: [c] })) }, 0).map(Number));
      for (const [i, r] of t.entries()) for (let j = 1; j < 5; j++) {
        expect(r[j]).toBeGreaterThan(r[j - 1]);
        if (i) expect(r[j]).toBeGreaterThan(t[i - 1][j]);
      }
    });
  });
  it("page faults", () => each("coa-lru", (s) => {
    const refs = nums(s.ask);
    const lru = s.ask.includes("LRU");
    let faults = 0;
    const came = new Map<number, number>();
    for (const [i, p] of refs.entries()) {
      if (!came.has(p)) {
        faults++;
        if (came.size === 3) came.delete([...came].sort((a, b) => a[1] - b[1])[0][0]);
        came.set(p, i);
      } else if (lru) came.set(p, i);
    }
    expect(Number(wants(s, "Page faults")[0])).toBe(faults);
  }));
});

describe("databases, worked another way", () => {
  const fdsOf = (t: string) => t.split("\n").map((l) => l.split(" → ") as [string, string]);
  it("keys are keys, and nothing smaller is", () => {
    expect(closure("A", [["A", "B"], ["B", "C"]])).toBe("ABC");
    expect(keysOf("ABCD", [["AB", "C"], ["C", "D"], ["D", "A"]])).toEqual(["AB", "BC", "BD"]);
    each("dbms-keys", (s) => {
      const fds = fdsOf(text(s));
      for (const k of wants(s, "Candidate keys")[0].split(", ")) {
        expect(closure(k, fds)).toBe("ABCDE");
        for (const c of k) expect(closure(k.replace(c, ""), fds)).not.toBe("ABCDE");
      }
    });
  });
  it("normal forms, by the definitions", () => each("dbms-nf", (s) => {
    const fds = fdsOf(text(s));
    const keys = keysOf("ABCDE", fds);
    const prime = new Set(keys.join(""));
    const whole = (x: string) => closure(x, fds) === "ABCDE";
    const parts = range(1, 30).map((m) => [..."ABCDE"].filter((_, i) => (m >> i) & 1).join(""));
    const reaches = (x: string) => [...closure(x, fds)].filter((c) => !x.includes(c));
    const bcnf = parts.every((x) => whole(x) || !reaches(x).length);
    const third = parts.every((x) => whole(x) || reaches(x).every((c) => prime.has(c)));
    const second = parts.every((x) => !keys.some((k) => k !== x && [...x].every((c) => k.includes(c))) || reaches(x).every((c) => prime.has(c)));
    expect(wants(s, "R is in")[0]).toBe(bcnf ? "BCNF" : third ? "3NF" : second ? "2NF" : "1NF");
  }));
  it("a lossless split joins back to the same rows", () => {
    // The chase, on two rows: they agree on the common attributes, and the dependencies make others agree.
    each("dbms-lossless", (s) => {
      const [r1, r2] = [...s.ask.matchAll(/R[12]\(([^)]*)\)/g)].map((m) => m[1].replace(/, /g, ""));
      const row = (r: string, n: number) => Object.fromEntries([..."ABCDE"].map((c) => [c, r.includes(c) ? 0 : n]));
      const [a, b] = [row(r1, 1), row(r2, 2)];
      for (let i = 0; i < 9; i++)
        for (const [l, r] of fdsOf(text(s))) if ([...l].every((c) => a[c] === b[c])) for (const c of r) a[c] = b[c] = Math.min(a[c], b[c]);
      const all = [a, b].some((x) => Object.values(x).every((v) => v === 0));
      expect(wants(s, "The split is lossless")[0]).toBe(all ? "yes" : "no");
    });
  });
  it("a kept dependency follows from those of the two parts alone", () => {
    let split = 0;
    each("dbms-lossless", (s) => {
      const parts = [...s.ask.matchAll(/R[12]\(([^)]*)\)/g)].map((m) => m[1].replace(/, /g, ""));
      const fds = fdsOf(text(s));
      // Every dependency that holds inside a part, from every set of its attributes.
      const own = parts.flatMap((p) =>
        range(1, 2 ** p.length - 1).map((bits): [string, string] => {
          const left = [...p].filter((_, i) => bits & (1 << i)).join("");
          return [left, [...closure(left, fds)].filter((c) => p.includes(c)).join("")];
        }),
      );
      s.grids[1].rows.forEach((r, i) => {
        const [left, right] = fds[i];
        const reach = closure(left, own);
        const kept = [...right].every((c) => reach.includes(c));
        expect((r.cells[0] as { want: string }).want, `${s.ask} ${r.name}`).toBe(kept ? "yes" : "no");
        if (kept && !parts.some((p) => [...left + right].every((c) => p.includes(c)))) split++;
      });
    });
    expect(split).toBeGreaterThan(0);
  });
  it("a serial order gives every read the same writer", () => each("dbms-serial", (s) => {
    const ops = [...s.ask.matchAll(/([RW])(\d)\(([AB])\)/g)].map((m) => ({ w: m[1] === "W", t: Number(m[2]), x: m[3] }));
    const same = (o: number[]) => {
      const e = conflicts(ops);
      const f = conflicts(o.flatMap((t) => ops.filter((p) => p.t === t)));
      return JSON.stringify(e) === JSON.stringify(f);
    };
    const all = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]].filter(same);
    expect(wants(s, "Conflict serializable")[0]).toBe(all.length ? "yes" : "no");
    if (all.length) expect([wants(s, /^Serial order/)[0]]).toEqual(all.map((o) => o.map((t) => `T${t}`).join(" ")));
    expect(orders(3, [[1, 2], [2, 1]])).toEqual([]);
  }));
});

describe("statistics, worked another way", () => {
  it("areas match the printed table", () => {
    for (const [z, a] of [[0.5, 0.1915], [1, 0.3413], [1.64, 0.4495], [1.96, 0.475], [2.33, 0.4901], [3, 0.4987]]) expect(area(z)).toBeCloseTo(a, 4);
  });
  it("probabilities add up", () => {
    each("ps-bayes", (s) => expect(sum(column(s.grids[0], 3).map(Number))).toBeCloseTo(1, 3));
    each("ps-binom", (s) => {
      const [m, v] = nums(s.ask);
      const [q, p, n] = ["q", "p", "n"].map((r) => Number(wants(s, r)[0]));
      expect([n * p, n * p * q].map((x) => x.toFixed(3))).toEqual([m, v].map((x) => x.toFixed(3)));
      expect(q + p).toBeCloseTo(1, 6);
    });
  });
  it("a density integrates to 1, with its mean and variance", () => each("ps-pdf", (s) => {
    const a = nums(s.ask.split("< x <")[1])[0];
    const k = Number(wants(s, "k")[0]);
    const f = s.ask.includes("−") ? (x: number) => k * x * (a - x) : s.ask.includes("x²") ? (x: number) => k * x * x : (x: number) => k * x;
    const all = (g: (x: number) => number) => sum(range(0, 1999).map((i) => g(((i + 0.5) * a) / 2000) * (a / 2000)));
    expect(all(f)).toBeCloseTo(1, 1);
    const m = all((x) => x * f(x));
    expect(Math.abs(m - Number(wants(s, "E(X)")[0]))).toBeLessThan(0.02);
    expect(Math.abs(all((x) => x * x * f(x)) - m * m - Number(wants(s, "Variance")[0]))).toBeLessThan(0.05);
  }));
  it("correlation from deviations, and slopes that multiply to r²", () => each("ps-corr", (s) => {
    const g = given(s);
    const [x, y] = [g.head!.slice(1).map(Number), g.rows[0].cells.map(Number)];
    const [mx, my] = [sum(x) / 5, sum(y) / 5];
    const r = sum(x.map((v, i) => (v - mx) * (y[i] - my))) / Math.sqrt(sum(x.map((v) => (v - mx) ** 2)) * sum(y.map((v) => (v - my) ** 2)));
    expect(Number(wants(s, "r")[0])).toBeCloseTo(r, 3);
    expect(Number(wants(s, "Slope of y on x")[0]) * Number(wants(s, "Slope of x on y")[0])).toBeCloseTo(r * r, 1);
  }));
  it("ANOVA from the group means", () => {
    each("ps-anova1", (s) => {
      const a = [0, 1, 2].map((j) => given(s).rows.map((r) => Number(r.cells[j])));
      const m = a.map((c) => sum(c) / 4);
      const g = sum(m) / 3;
      const [between, within] = [4 * sum(m.map((v) => (v - g) ** 2)), sum(a.flatMap((c, j) => c.map((v) => (v - m[j]) ** 2)))];
      expect(Number(wants(s, "Between columns")[0])).toBeCloseTo(between, 1);
      expect(Number(wants(s, "Error")[0])).toBeCloseTo(within, 1);
      expect(Number(wants(s, "F")[0])).toBeCloseTo(between / 2 / (within / 9), 1);
    });
    each("ps-anova2", (s) => {
      const a = given(s).rows.map((r) => r.cells.map(Number));
      const g = sum(a.flat()) / 12;
      const [rm, cm] = [a.map((r) => sum(r) / 4), range(0, 3).map((j) => sum(a.map((r) => r[j])) / 3)];
      const e = sum(a.flatMap((r, i) => r.map((v, j) => (v - rm[i] - cm[j] + g) ** 2)));
      expect(Number(wants(s, "Error")[0])).toBeCloseTo(e, 1);
      expect(Number(wants(s, "Workers")[0])).toBeCloseTo(4 * sum(rm.map((v) => (v - g) ** 2)), 1);
    });
  });
  it("χ² for a 2 × 2 table, by the short formula", () => each("ps-chiind", (s) => {
    const [[a, b], [c, d]] = given(s).rows.map((r) => r.cells.map(Number));
    const n = a + b + c + d;
    expect(Number(wants(s, "χ²")[0])).toBeCloseTo((n * (a * d - b * c) ** 2) / ((a + b) * (c + d) * (a + c) * (b + d)), 2);
  }));
  it("rank correlation is the correlation of the ranks, nearly", () => each("ps-rank", (s) => {
    const [x, y] = [column(s.grids[0], 0).map(Number), column(s.grids[0], 1).map(Number)];
    expect(sum(x)).toBe(28);
    const r = sum(x.map((v, i) => (v - 4) * (y[i] - 4))) / Math.sqrt(sum(x.map((v) => (v - 4) ** 2)) * sum(y.map((v) => (v - 4) ** 2)));
    expect(Math.abs(r - Number(wants(s, "ρ")[0]))).toBeLessThan(0.03);
  }));
});
