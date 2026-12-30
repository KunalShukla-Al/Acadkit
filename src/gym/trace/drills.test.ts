import { describe, expect, it } from "vitest";
import { unify } from "./ai";
import { closure, conflicts, keysOf, orders } from "./dbms";
import { asks, Dice, range, right, sum, type Drill, type Grid, type Sheet } from "./kit";
import { AI } from "./ai";
import { DAA } from "./daa";
import { DBMS } from "./dbms";
import { DIP, huffman } from "./dip";
import { area, PS } from "./ps";

const ALL = [...DAA, ...DBMS, ...AI, ...DIP, ...PS];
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

describe("image processing, worked another way", () => {
  /** A given grid of pixels. */
  const image = (s: Sheet) => given(s).rows.map((r) => r.cells.map(Number));
  const one = (s: Sheet, row: string | RegExp, grid?: number) => Number(wants(s, row, grid)[0]);
  /** Every pixel of an image whose histogram is `n`, darkest first. */
  const spread = (n: number[]) => n.flatMap((c, level) => Array<number>(c).fill(level));

  it("sizes, from the bytes back", () => each("dip-size", (s) => {
    const [m, n, k, k2] = nums(s.ask);
    expect(Number(wants(s, "Size in KB")[0]) * 8192).toBeCloseTo(m * n * k, -2);
    expect(wants(s, "Grey levels").map((v) => Math.log2(Number(v)))).toEqual([k, k2]);
    const [first, after] = wants(s, "Size in bytes").map(Number);
    expect(one(s, "Compression ratio")).toBeCloseTo(first / after, 1);
  }));
  it("distances, by counting steps", () => each("dip-distance", (s) => {
    const [x, y, a, b] = nums(s.ask);
    const walk = (diagonal: boolean) => {
      let [i, j, n] = [x, y, 0];
      for (; i !== a || j !== b; n++) {
        const down = i !== a;
        if (down) i += Math.sign(a - i);
        if (j !== b && (diagonal || !down)) j += Math.sign(b - j);
      }
      return n;
    };
    expect(one(s, /D4/)).toBe(walk(false));
    expect(one(s, /D8/)).toBe(walk(true));
    expect(one(s, /^Euclidean/) ** 2).toBeCloseTo((x - a) ** 2 + (y - b) ** 2, 0);
  }));
  it("HSI goes back to RGB", () => each("dip-hsi", (s) => {
    const rgb = nums(s.ask).slice(0, 3);
    const [h, sat, i] = [/^H in/, "S", "I"].map((r) => one(s, r));
    const sector = Math.floor(h / 120);
    const t = ((h - 120 * sector) * Math.PI) / 180;
    const low = i * (1 - sat);
    const high = i * (1 + (sat * Math.cos(t)) / Math.cos(Math.PI / 3 - t));
    const back = [[high, 3 * i - low - high, low], [low, high, 3 * i - low - high], [3 * i - low - high, low, high]][sector];
    for (const [c, v] of rgb.entries()) expect(Math.abs(back[c] - v)).toBeLessThan(0.02);
  }));
  it("the DFT goes back to the pixels", () => each("dip-dft", (s) => {
    const f = nums(s.ask.split("=")[1]);
    const F = s.grids[0].rows.map((r) => r.cells.map((c) => Number((c as { want: string }).want)));
    for (const x of range(0, 3)) {
      const back = sum(F.map(([re, im], u) => re * Math.cos((Math.PI * u * x) / 2) - im * Math.sin((Math.PI * u * x) / 2))) / 4;
      expect(back).toBeCloseTo(f[x], 6);
    }
    expect(one(s, /^Average/)).toBeCloseTo(sum(f) / 4, 2);
  }));
  it("point transformations", () => each("dip-points", (s) => {
    const [t, g] = nums(s.ask).slice(-2);
    for (const r of s.grids[0].rows) {
      const [neg, cut, power, top] = r.cells.map((c) => Number((c as { want: string }).want));
      const v = Number(r.name);
      expect(neg + v).toBe(255);
      expect(cut === 255).toBe(v >= t);
      const from = (x: number) => 255 * (Math.max(0, x) / 255) ** (1 / g);
      expect(from(power - 0.5) <= v && v <= from(power + 0.5)).toBe(true);
      expect(top).toBe(Number(v.toString(2).padStart(8, "0")[0]));
      expect(power > v).toBe(wants(s, /^This/)[0] === "brighter");
    }
  }));
  it("equalization, pixel by pixel", () => each("dip-histeq", (s) => {
    const n = column(s.grids[0], 0).map(Number);
    const all = spread(n);
    expect(all.length).toBe(100);
    const to = (v: number) => Math.round((7 * all.filter((x) => x <= v).length) / 100);
    expect(column(s.grids[0], 3).map(Number)).toEqual(range(0, 7).map(to));
    const after = all.map(to);
    expect(wants(s, "Pixels").map(Number)).toEqual(range(0, 7).map((z) => after.filter((x) => x === z).length));
  }));
  it("specification, pixel by pixel", () => each("dip-match", (s) => {
    const [a, b] = [0, 2].map((i) => spread(column(s.grids[0], i).map(Number)));
    const place = (all: number[], v: number) => Math.round((7 * all.filter((x) => x <= v).length) / all.length);
    expect([a.length, b.length]).toEqual([64, 64]);
    const z = column(s.grids[1], 0).map(Number);
    for (const r of range(0, 7)) {
      expect(place(b, z[r])).toBeGreaterThanOrEqual(place(a, r));
      if (z[r]) expect(place(b, z[r] - 1)).toBeLessThan(place(a, r));
    }
  }));
  it("smoothing: one pass of 1 2 1 each way is the weighted mask", () => each("dip-smooth", (s) => {
    const g = image(s);
    for (const r of s.grids[0].rows) {
      const [i, j] = nums(r.name!).map((v) => v - 1);
      const [all, box, , weighted, median] = r.cells.map((c) => Number((c as { want: string }).want));
      const w = g.slice(i - 1, i + 2).map((x) => x.slice(j - 1, j + 2));
      const across = w.map((x) => (x[0] + 2 * x[1] + x[2]) / 4);
      expect(weighted).toBeCloseTo((across[0] + 2 * across[1] + across[2]) / 4, 1);
      expect(box * 9).toBeCloseTo(all, 0);
      const flat = w.flat();
      expect(flat.filter((v) => v < median).length).toBeLessThanOrEqual(4);
      expect(flat.filter((v) => v > median).length).toBeLessThanOrEqual(4);
    }
  }));
  it("sharpening and edges, with the masks", () => each("dip-sharpen", (s) => {
    const g = image(s).flat();
    const mask = (m: number[]) => sum(m.map((v, i) => v * g[i]));
    expect(one(s, "∇²f")).toBe(mask([0, 1, 0, 1, -4, 1, 0, 1, 0]));
    expect(one(s, /^Sharpened/)).toBe(mask([0, -1, 0, -1, 5, -1, 0, -1, 0]));
    const [gx, gy] = [mask([-1, -2, -1, 0, 0, 0, 1, 2, 1]), mask([-1, 0, 1, -2, 0, 2, -1, 0, 1])];
    expect([one(s, "gx"), one(s, "gy")]).toEqual([gx, gy]);
    expect(wants(s, "The edge runs")[0]).toBe(Math.abs(gx) > Math.abs(gy) ? "left to right" : "top to bottom");
  }));
  it("order statistics", () => each("dip-order", (s) => {
    const w = image(s).flat();
    const [cut] = nums(s.ask).slice(-1);
    const left = [...w];
    while (left.length > 9 - cut) for (const f of [Math.min, Math.max]) left.splice(left.indexOf(f(...left)), 1);
    expect(one(s, "Alpha-trimmed mean")).toBeCloseTo(sum(left) / left.length, 1);
    expect(one(s, "Midpoint") * 2).toBe(one(s, "Max filter") + one(s, "Min filter"));
    expect(w.filter((v) => v < one(s, "Median")).length).toBeLessThanOrEqual(4);
    expect(w.filter((v) => v > one(s, "Median")).length).toBeLessThanOrEqual(4);
  }));
  it("means of a noisy window", () => each("dip-means", (s) => {
    const w = nums(s.ask.split(".")[0]);
    const contra = (q: number) => sum(w.map((v) => v ** (q + 1))) / sum(w.map((v) => v ** q));
    expect(one(s, "Arithmetic mean")).toBeCloseTo(contra(0), 1);
    expect(one(s, "Harmonic mean")).toBeCloseTo(contra(-1), 1);
    expect(one(s, "Contraharmonic mean, Q = 1")).toBeCloseTo(contra(1), 1);
    // The right sign lands nearer the pixels that aren't noise.
    const clean = sum(w.filter((v) => v !== 200 && v !== 1)) / 4;
    const better = Math.abs(contra(-1.5) - clean) < Math.abs(contra(1.5) - clean) ? "negative" : "positive";
    expect(wants(s, /^The Q/)[0]).toBe(better);
  }));
  it("the Wiener filter is the inverse filter, held back", () => each("dip-wiener", (s) => {
    const K = nums(s.ask)[0];
    for (const r of s.grids[0].rows) {
      const [h, g, inverse, , wiener] = r.cells.map((c) => Number(typeof c === "string" ? c : c.want));
      expect(Math.abs(inverse * h - g)).toBeLessThan(0.01);
      expect(Math.abs(wiener - inverse / (1 + K / h ** 2))).toBeLessThan(0.02);
    }
  }));
  it("LBP: the bits rebuild the comparison", () => each("dip-lbp", (s) => {
    const g = image(s);
    const code = one(s, "LBP code");
    const round = [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0], [1, 0]];
    for (const [k, [i, j]] of round.entries()) expect(Math.floor(code / 2 ** (7 - k)) % 2 === 1).toBe(g[i][j] >= g[1][1]);
  }));
  it("co-occurrence, from the list of pairs", () => each("dip-glcm", (s) => {
    const pairs = image(s).flatMap((r) => r.slice(1).map((v, i) => `${r[i]}${v}`));
    const t = s.grids[0].rows.map((r) => r.cells.map((c) => Number((c as { want: string }).want)));
    for (const i of range(0, 2)) for (const j of range(0, 2)) expect(t[i][j]).toBe(pairs.filter((p) => p === `${i}${j}`).length);
    expect(one(s, "Contrast")).toBeCloseTo(sum(pairs.map((p) => (Number(p[0]) - Number(p[1])) ** 2)) / pairs.length, 2);
    expect(one(s, "Energy")).toBeCloseTo(sum(pairs.map((p) => pairs.filter((q) => q === p).length)) / pairs.length ** 2, 2);
  }));
  it("Huffman: the lengths fill the tree, and no other lengths do better", () => {
    expect(huffman([40, 30, 20, 10])).toBeNull();
    expect(huffman([50, 25, 15, 10])).toBeNull();
    expect(huffman([45, 30, 15, 10])).toEqual([1, 2, 3, 3]);
    const full: number[][] = [];
    const fill = (a: number[]) => {
      const used = sum(a.map((l) => 2 ** -l));
      if (a.length === 5) return void (used === 1 && full.push(a));
      for (const l of range(1, 4)) if (used + 2 ** -l <= 1) fill([...a, l]);
    };
    fill([]);
    each("dip-huffman", (s) => {
      const p = column(s.grids[0], 0).map(Number);
      const len = column(s.grids[0], 1).map(Number);
      expect(sum(p)).toBeCloseTo(1, 9);
      expect(sum(len.map((l) => 2 ** -l))).toBe(1);
      const cost = (a: number[]) => sum(a.map((l, i) => l * p[i]));
      expect(cost(len)).toBeCloseTo(Math.min(...full.map(cost)), 9);
      const [L, H] = [one(s, /^Average/), one(s, /^Entropy/)];
      expect(H <= L && L < H + 1).toBe(true);
      expect(Math.abs((100 * H) / L - one(s, /^Efficiency/))).toBeLessThan(0.2);
    });
  });
  it("runs and errors both give the row back", () => each("dip-predict", (s) => {
    const row = image(s)[0];
    const runs = s.grids[0].rows.flatMap((r) => {
      const [v, n] = r.cells.map((c) => Number((c as { want: string }).want));
      return Array<number>(n).fill(v);
    });
    expect(runs).toEqual(row);
    const e = nums(wants(s, /^Errors/)[0]);
    expect(e.map((_, i) => sum(e.slice(0, i + 1)))).toEqual(row);
  }));
  it("PCA: the variance along the first direction is the larger eigenvalue", () => each("dip-pca", (s) => {
    const [X, Y] = given(s).rows.map((r) => r.cells.map(Number));
    const slope = one(s, /^Slope/);
    const along = X.map((x, i) => (x + slope * Y[i]) / Math.hypot(1, slope));
    const mean = sum(along) / 5;
    const big = one(s, "Larger eigenvalue");
    expect(Math.abs(sum(along.map((v) => (v - mean) ** 2)) / 4 / big - 1)).toBeLessThan(0.01);
    expect(one(s, "Smaller eigenvalue") + big).toBeCloseTo(one(s, /^var\(X\)/) + one(s, /^var\(Y\)/), 1);
  }));
  it("a CNN's sizes, by counting the places a filter fits", () => each("dip-cnn", (s) => {
    const [w, , ch, n1, f, , p, , , n2, f2] = nums(s.ask);
    const places = (size: number, f: number, step: number) => range(0, size).filter((at) => at % step === 0 && at + f <= size).length;
    const a = places(w + 2 * p, f, 1);
    const b = places(a, 2, 2);
    const c = places(b, f2, 1);
    const last = places(c, 2, 2);
    expect(column(s.grids[0], 0).map(Number)).toEqual([a, b, c, last]);
    expect(column(s.grids[0], 2).map(Number)).toEqual([n1 * f * f * ch + n1, 0, n2 * f2 * f2 * n1 + n2, 0]);
    expect(one(s, "Values going in")).toBe(last * last * n2);
  }));
  it("overlaps, by counting squares", () => each("dip-iou", (s) => {
    const [a, b] = [...s.ask.matchAll(/\((\d+), (\d+), (\d+), (\d+)\)/g)].map((m) => m.slice(1).map(Number));
    const squares = (q: number[]) => new Set(range(q[0], q[2] - 1).flatMap((x) => range(q[1], q[3] - 1).map((y) => `${x},${y}`)));
    const [A, B] = [squares(a), squares(b)];
    const both = [...A].filter((q) => B.has(q)).length;
    const either = new Set([...A, ...B]).size;
    expect(one(s, "Area covered together")).toBe(either);
    expect(one(s, "IoU")).toBeCloseTo(both / either, 2);
    expect(wants(s, "Box B is")[0]).toBe(both / either > nums(s.ask).slice(-1)[0] ? "removed" : "kept");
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
