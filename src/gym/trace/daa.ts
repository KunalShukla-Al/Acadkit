import { bin, choose, Dice, dist, far, INF, letter, list, num, range, set, sum, word, yes, type Drill, type Figure, type Row } from "./kit";

type Edge = [number, number, number];

/** Six corners in a ring, with weights that never tie, so a spanning tree has one right order. */
export function network(d: Dice, n = 6, extra = 3): { edges: Edge[]; figure: Figure } {
  const weights = d.distinct(n + extra, 1, 20);
  const pairs = d.shuffle(range(0, n - 1).flatMap((i) => range(i + 1, n - 1).map((j) => [i, j] as const)).filter(([i, j]) => j - i !== 1 && j - i !== n - 1));
  const edges = [...range(0, n - 1).map((i) => [Math.min(i, (i + 1) % n), Math.max(i, (i + 1) % n)] as const), ...pairs.slice(0, extra)].map(([i, j], k): Edge => [i, j, weights[k]]);
  return { edges, figure: ring(n, edges) };
}
export function ring(n: number, edges: Edge[], directed = false): Figure {
  return {
    directed,
    nodes: range(0, n - 1).map((i) => ({ id: letter(i), x: 50 + 40 * Math.cos((2 * Math.PI * i) / n - Math.PI / 2 - Math.PI / n), y: 50 + 40 * Math.sin((2 * Math.PI * i) / n - Math.PI / 2 - Math.PI / n) })),
    edges: edges.map(([a, b, w]) => ({ a: letter(a), b: letter(b), note: w ? String(w) : undefined })),
  };
}
const near = (n: number, edges: Edge[]) => range(0, n - 1).map((i) => edges.flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : [])).sort((x, y) => x - y));
const matrix = (m: number[][], names = range(1, m.length).map(String)) => ({ head: ["", ...names], rows: m.map((r, i) => ({ name: names[i], cells: r.map(far) })) });

export const DAA: Drill[] = [
  {
    id: "daa-insertion",
    unit: 1,
    title: "Insertion sort, pass by pass",
    papers: 8,
    rule: "Pass i takes the key from place i + 1, moves every larger number before it one place right, and drops the key in the gap.",
    make(d) {
      const a = d.until(() => {
        const t = d.distinct(6, 2, 60);
        return t.filter((v, i) => i && v < t[i - 1]).length >= 2 && t;
      });
      const ask = `Sort ${a.join(" ")} with insertion sort. Write the array after each pass.`;
      const b = [...a];
      const rows = range(1, 5).map((i): Row => {
        const key = b[i];
        let j = i;
        for (; j > 0 && b[j - 1] > key; j--) b[j] = b[j - 1];
        b[j] = key;
        return { name: `Pass ${i}`, cells: [num(key), num(i - j), list(b)], why: i === j ? `${key} is already larger than everything before it, so nothing moves.` : `${b.slice(j + 1, i + 1).join(", ")} ${i - j === 1 ? "is" : "are"} larger than ${key}, so ${i - j === 1 ? "it moves" : "they move"} right.` };
      });
      return { ask, grids: [{ head: ["", "Key", "Numbers moved", "Array after the pass"], rows }] };
    },
  },
  {
    id: "daa-merge",
    unit: 2,
    title: "Merge sort, merge by merge",
    papers: 6,
    rule: "Split at the middle (the left half gets the extra one), sort the left half fully, then the right, then merge them.",
    make(d) {
      const n = d.pick([6, 7, 8]);
      const a = d.distinct(n, 2, 90);
      const rows: Row[] = [];
      const go = (lo: number, hi: number): number[] => {
        if (lo === hi) return [a[lo]];
        const mid = Math.floor((lo + hi) / 2);
        const x = go(lo, mid);
        const y = go(mid + 1, hi);
        const z = [...x, ...y].sort((p, q) => p - q);
        rows.push({ name: `Merge ${rows.length + 1}`, cells: [`${lo + 1} to ${hi + 1}`, list(z)], why: `${x.join(" ")} and ${y.join(" ")} merge, the smaller front number first each time.` });
        return z;
      };
      go(0, n - 1);
      return { ask: `Sort ${a.join(" ")} with merge sort. For each merge, in the order it happens, write the sorted part it makes.`, grids: [{ head: ["", "Places", "Sorted part"], rows }] };
    },
  },
  {
    id: "daa-quick",
    unit: 2,
    title: "Quick sort, first element as pivot",
    papers: 12,
    rule: "i moves right to a number larger than the pivot, j moves left to one that isn't. While i is before j, swap them and go on. Then swap the pivot with the number at j. Sort the left part first.",
    make(d) {
      const { a, rows } = d.until(() => {
        const a = d.distinct(7, 2, 90);
        const b = [...a];
        const rows: Row[] = [];
        const go = (lo: number, hi: number) => {
          if (lo >= hi) return;
          const p = b[lo];
          let i = lo;
          let j = hi + 1;
          let swaps = 0;
          for (;;) {
            do i++;
            while (i <= hi && b[i] <= p);
            do j--;
            while (b[j] > p);
            if (i >= j) break;
            [b[i], b[j]] = [b[j], b[i]];
            swaps++;
          }
          [b[lo], b[j]] = [b[j], b[lo]];
          rows.push({ name: `${lo + 1} to ${hi + 1}`, cells: [num(p), num(j + 1), list(b)], why: `${swaps ? `${swaps} ${swaps === 1 ? "swap" : "swaps"}, then` : "No swaps before"} ${p} goes to place ${j + 1}: smaller numbers are left of it, larger ones right.` });
          go(lo, j - 1);
          go(j + 1, hi);
        };
        go(0, 6);
        return rows.length <= 5 && { a, rows };
      });
      return { ask: `Sort ${a.join(" ")} with quick sort. After each partition, write the pivot, the place it lands in, and the whole array.`, grids: [{ head: ["Part", "Pivot", "Lands in place", "Whole array"], rows }] };
    },
  },
  {
    id: "daa-bsearch",
    unit: 2,
    title: "Binary search",
    rule: "Places count from 1. mid = (low + high) / 2, rounded down.",
    make(d) {
      const { a, key, steps } = d.until(() => {
        const n = d.int(11, 15);
        const a = d.distinct(n, 3, 99).sort((x, y) => x - y);
        const key = d.next() < 0.7 ? d.pick(a) : d.pick(range(4, 98).filter((v) => !a.includes(v)));
        const steps: [number, number, number][] = [];
        for (let lo = 1, hi = n; lo <= hi; ) {
          const mid = Math.floor((lo + hi) / 2);
          steps.push([lo, hi, mid]);
          if (a[mid - 1] === key) break;
          if (a[mid - 1] < key) lo = mid + 1;
          else hi = mid - 1;
        }
        return steps.length >= 3 && { a, key, steps };
      });
      const at = a.indexOf(key) + 1;
      return {
        ask: `Look for ${key} in the sorted list.`,
        given: [{ grid: { head: ["Place", ...a.map((_, i) => String(i + 1))], rows: [{ name: "Number", cells: a.map(String) }] } }],
        grids: [
          { head: ["", "low", "high", "mid", "Number there", "Next"], rows: steps.map(([lo, hi, mid], i) => ({ name: `Look ${i + 1}`, cells: [num(lo), num(hi), num(mid), num(a[mid - 1]), choose(a[mid - 1] === key ? "found" : a[mid - 1] < key ? "go right" : "go left", ["go left", "go right", "found"])] })) },
          { rows: [{ name: "Its place (0 if it isn't there)", cells: [num(at)], why: at ? undefined : "low passed high, so nothing is left to look in." }] },
        ],
      };
    },
  },
  {
    id: "daa-maxsub",
    unit: 2,
    title: "Maximum subarray, by divide and conquer",
    papers: 4,
    rule: "Split into two halves of four. The answer is the best of the left half, the right half, and a run that crosses the middle.",
    make(d) {
      const best = (a: number[]) => Math.max(...a.flatMap((_, i) => range(i, a.length - 1).map((j) => sum(a.slice(i, j + 1)))));
      const a = d.until(() => {
        const t = d.ints(8, -9, 12);
        return !t.includes(0) && t.filter((v) => v < 0).length >= 3 && t.filter((v) => v > 0).length >= 3 && t;
      });
      const [l, r] = [a.slice(0, 4), a.slice(4)];
      const arm = (x: number[]) => Math.max(...range(1, 4).map((k) => sum(x.slice(0, k))));
      const left = arm([...l].reverse());
      const right = arm(r);
      const all = [best(l), best(r), left + right];
      return {
        ask: `Find the largest sum of neighbours in ${a.join(", ")}.`,
        grids: [
          {
            head: ["", "Sum"],
            rows: [
              { name: `Best inside ${l.join(", ")}`, cells: [num(all[0])] },
              { name: `Best inside ${r.join(", ")}`, cells: [num(all[1])] },
              { name: "Best run going left from the middle", cells: [num(left)], why: "It has to include the number just left of the middle." },
              { name: "Best run going right from the middle", cells: [num(right)], why: "It has to include the number just right of the middle." },
              { name: "Best run crossing the middle", cells: [num(left + right)], why: `${left} + ${right}.` },
              { name: "Answer", cells: [num(Math.max(...all))], why: `The largest of ${all.join(", ")}.` },
            ],
          },
        ],
      };
    },
  },
  {
    id: "daa-strassen",
    unit: 2,
    title: "Strassen's method, 2 × 2",
    papers: 4,
    rule: "M1 = (A11 + A22)(B11 + B22), M2 = (A21 + A22) B11, M3 = A11 (B12 − B22), M4 = A22 (B21 − B11), M5 = (A11 + A12) B22, M6 = (A21 − A11)(B11 + B12), M7 = (A12 − A22)(B21 + B22).",
    make(d) {
      const [a, b, c, e] = d.ints(4, 1, 9);
      const [p, q, r, s] = d.ints(4, 1, 9);
      const m = [(a + e) * (p + s), (c + e) * p, a * (q - s), e * (r - p), (a + b) * s, (c - a) * (p + q), (b - e) * (r + s)];
      const why = [`(${a} + ${e})(${p} + ${s})`, `(${c} + ${e}) × ${p}`, `${a} × (${q} − ${s})`, `${e} × (${r} − ${p})`, `(${a} + ${b}) × ${s}`, `(${c} − ${a})(${p} + ${q})`, `(${b} − ${e})(${r} + ${s})`];
      return {
        ask: "Multiply A by B with Strassen's seven products.",
        given: [{ grid: { title: "A", rows: [{ cells: [a, b].map(String) }, { cells: [c, e].map(String) }] } }, { grid: { title: "B", rows: [{ cells: [p, q].map(String) }, { cells: [r, s].map(String) }] } }],
        grids: [
          { title: "The seven products", rows: m.map((v, i) => ({ name: `M${i + 1}`, cells: [num(v)], why: `${why[i]}.` })) },
          {
            title: "The answer",
            rows: [
              { name: "C11", cells: [num(a * p + b * r)], why: "M1 + M4 − M5 + M7." },
              { name: "C12", cells: [num(a * q + b * s)], why: "M3 + M5." },
              { name: "C21", cells: [num(c * p + e * r)], why: "M2 + M4." },
              { name: "C22", cells: [num(c * q + e * s)], why: "M1 − M2 + M3 + M6." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "daa-huffman",
    unit: 3,
    title: "Huffman coding",
    papers: 7,
    rule: "Join the two smallest each time. A letter's code is as long as its depth in the tree.",
    make(d) {
      const { f, rows, depth } = d.until(() => {
        const f = d.distinct(6, 3, 48);
        let pool = f.map((v, i) => ({ v, in: [i] }));
        const depth = f.map(() => 0);
        const rows: Row[] = [];
        while (pool.length > 1) {
          pool.sort((x, y) => x.v - y.v);
          if (new Set(pool.map((x) => x.v)).size < pool.length) return null;
          const [x, y, ...rest] = pool;
          for (const i of [...x.in, ...y.in]) depth[i]++;
          rows.push({ name: `Join ${rows.length + 1}`, cells: [num(x.v), num(y.v), num(x.v + y.v)], why: rest.length ? `Now there are ${[...rest.map((r) => r.v), x.v + y.v].sort((p, q) => p - q).join(", ")}.` : "This is the root." });
          pool = [...rest, { v: x.v + y.v, in: [...x.in, ...y.in] }];
        }
        return { f, rows, depth };
      });
      const bits = sum(f.map((v, i) => v * depth[i]));
      return {
        ask: "Build the Huffman tree for these letters, then find the length of the coded message.",
        given: [{ grid: { head: ["Letter", ...f.map((_, i) => letter(i))], rows: [{ name: "Times it occurs", cells: f.map(String) }] } }],
        grids: [
          { title: "Building the tree", head: ["", "Smallest", "Next smallest", "Joined"], rows },
          { title: "Bits in each code", head: ["", ...f.map((_, i) => letter(i))], rows: [{ name: "Length", cells: depth.map((v) => num(v)) }] },
          { rows: [{ name: "Bits in the whole message", cells: [num(bits)], why: `${f.map((v, i) => `${v} × ${depth[i]}`).join(" + ")}.` }, { name: "Average bits for a letter", cells: [num(bits / sum(f), 2)], why: `${bits} ÷ ${sum(f)}.` }] },
        ],
      };
    },
  },
  {
    id: "daa-fknap",
    unit: 3,
    title: "Fractional knapsack",
    papers: 4,
    rule: "Take items by profit per kilogram, largest first. The last one may be cut.",
    make(d) {
      const { w, p, cap, order } = d.until(() => {
        const w = d.distinct(4, 3, 18);
        const p = w.map((x) => x * d.int(2, 9) + d.int(0, x - 1));
        const cap = Math.round(sum(w) * 0.6);
        const order = range(0, 3).sort((x, y) => p[y] / w[y] - p[x] / w[x]);
        const r = order.map((i) => p[i] / w[i]);
        return r.every((v, i) => !i || r[i - 1] - v > 0.05) && w[order[0]] < cap && { w, p, cap, order };
      });
      let left = cap;
      const took = w.map(() => 0);
      for (const i of order) {
        took[i] = Math.min(1, left / w[i]);
        left -= took[i] * w[i];
      }
      const total = sum(p.map((v, i) => v * took[i]));
      return {
        ask: `The bag holds ${cap} kg. Find the largest profit when items can be cut.`,
        given: [{ grid: { head: ["Item", "1", "2", "3", "4"], rows: [{ name: "Weight", cells: w.map(String) }, { name: "Profit", cells: p.map(String) }] } }],
        grids: [
          { head: ["Item", "1", "2", "3", "4"], rows: [{ name: "Profit per kg", cells: w.map((x, i) => num(p[i] / x, 2)) }, { name: "Part taken (0 to 1)", cells: took.map((x) => num(x, 3)), why: `Take them in the order ${order.map((i) => i + 1).join(", ")} until ${cap} kg is reached.` }] },
          { rows: [{ name: "Total profit", cells: [num(total, 2)] }] },
        ],
      };
    },
  },
  {
    id: "daa-01knap",
    unit: 3,
    title: "0/1 knapsack table",
    papers: 7,
    rule: "Row i may use the first i items. Each box is the larger of two numbers: the box above, or the item's profit plus the box in the row above that is the item's weight further left.",
    make(d) {
      const { w, p, cap, pick } = d.until(() => {
        const w = d.distinct(4, 1, 6);
        const p = d.distinct(4, 2, 15);
        const cap = d.int(6, 8);
        const sets = range(1, 15).map((m) => range(0, 3).filter((i) => (m >> i) & 1)).filter((s) => sum(s.map((i) => w[i])) <= cap);
        const top = Math.max(...sets.map((s) => sum(s.map((i) => p[i]))));
        const best = sets.filter((s) => sum(s.map((i) => p[i])) === top);
        return best.length === 1 && best[0].length >= 2 && { w, p, cap, pick: best[0] };
      });
      const t = [Array(cap + 1).fill(0) as number[]];
      for (const i of range(0, 3)) t.push(range(0, cap).map((c) => Math.max(t[i][c], c >= w[i] ? p[i] + t[i][c - w[i]] : 0)));
      return {
        ask: `The bag holds ${cap} kg, and each item is taken whole or not at all. Fill the table.`,
        given: [{ grid: { head: ["Item", "1", "2", "3", "4"], rows: [{ name: "Weight", cells: w.map(String) }, { name: "Profit", cells: p.map(String) }] } }],
        grids: [
          { head: ["Items", ...range(0, cap).map(String)], rows: t.map((r, i) => (i ? { name: `1 to ${i}`, cells: r.map((v, c) => (c ? num(v) : "0")), why: `Item ${i} weighs ${w[i - 1]} and gives ${p[i - 1]}, so it can matter from column ${w[i - 1]} on.` } : { name: "none", cells: r.map(String) })) },
          { rows: [{ name: "Largest profit", cells: [num(t[4][cap])] }, { name: "Items taken", cells: [set(pick.map((i) => i + 1))], why: "From the last box go up. Where the number changes, that row's item was taken." }] },
        ],
      };
    },
  },
  {
    id: "daa-kruskal",
    unit: 3,
    title: "Kruskal's minimum spanning tree",
    papers: 5,
    rule: "Look at the edges from the lightest up. Take one unless it makes a cycle, and stop when every corner is joined.",
    make(d) {
      const { edges, figure } = network(d);
      const group = range(0, 5);
      const rows: Row[] = [];
      let total = 0;
      let taken = 0;
      for (const [a, b, w] of [...edges].sort((x, y) => x[2] - y[2])) {
        const joins = group[a] !== group[b];
        if (joins) {
          const from = group[b];
          for (const i of range(0, 5)) if (group[i] === from) group[i] = group[a];
          total += w;
          taken++;
        }
        rows.push({ name: `Edge ${rows.length + 1}`, cells: [set([letter(a), letter(b)]), num(w), yes(joins)], why: joins ? undefined : `${letter(a)} and ${letter(b)} are already joined, so this would make a cycle.` });
        if (taken === 5) break;
      }
      return { ask: "Find the minimum spanning tree with Kruskal's method.", given: [{ figure }], grids: [{ head: ["", "Edge", "Weight", "Taken"], rows }, { rows: [{ name: "Weight of the tree", cells: [num(total)] }] }] };
    },
  },
  {
    id: "daa-prim",
    unit: 3,
    title: "Prim's minimum spanning tree",
    papers: 5,
    rule: "Start at A. Each time take the lightest edge from the tree to a corner outside it.",
    make(d) {
      const { edges, figure } = network(d);
      const inside = new Set([0]);
      let total = 0;
      const rows: Row[] = [];
      while (inside.size < 6) {
        const out = edges.filter(([a, b]) => inside.has(a) !== inside.has(b)).sort((x, y) => x[2] - y[2]);
        const [a, b, w] = out[0];
        const fresh = inside.has(a) ? b : a;
        const from = fresh === a ? b : a;
        inside.add(fresh);
        total += w;
        rows.push({ name: `Step ${rows.length + 1}`, cells: [word(letter(fresh)), num(w), num(total)], why: `It joins ${letter(from)}. The other edges leaving the tree weigh ${out.slice(1).map((e) => e[2]).join(", ") || "nothing: there are none"}.` });
      }
      return { ask: "Find the minimum spanning tree with Prim's method, starting at A.", given: [{ figure }], grids: [{ head: ["", "Corner added", "Edge's weight", "Total so far"], rows }] };
    },
  },
  {
    id: "daa-mcm",
    unit: 3,
    title: "Matrix chain multiplication",
    papers: 4,
    rule: "m[i, j] is the smallest of m[i, k] + m[k + 1, j] + p(i − 1) × p(k) × p(j), over the places k where the chain can be split.",
    make(d) {
      const { p, m, s } = d.until(() => {
        const p = d.distinct(5, 2, 12).map((v) => v * 5);
        const m = Array.from({ length: 5 }, () => Array(5).fill(0) as number[]);
        const s = Array.from({ length: 5 }, () => Array(5).fill(0) as number[]);
        for (const len of [2, 3, 4])
          for (const i of range(1, 5 - len)) {
            const j = i + len - 1;
            const costs = range(i, j - 1).map((k) => m[i][k] + m[k + 1][j] + p[i - 1] * p[k] * p[j]);
            m[i][j] = Math.min(...costs);
            if (costs.filter((c) => c === m[i][j]).length > 1) return null;
            s[i][j] = i + costs.indexOf(m[i][j]);
          }
        return { p, m, s };
      });
      const show = (i: number, j: number): string => (i === j ? `A${i}` : `(${show(i, s[i][j])} ${show(s[i][j] + 1, j)})`);
      const rows = [2, 3, 4].flatMap((len) =>
        range(1, 5 - len).map((i): Row => {
          const j = i + len - 1;
          return { name: `m[${i}, ${j}]`, cells: [num(m[i][j]), num(s[i][j])], why: range(i, j - 1).map((k) => `k = ${k} gives ${m[i][k] + m[k + 1][j] + p[i - 1] * p[k] * p[j]}`).join(", ") + "." };
        })
      );
      rows[5].why += ` The best order is ${show(1, 4)}.`;
      return { ask: `Find the fewest multiplications for A1 A2 A3 A4, where ${range(1, 4).map((i) => `A${i} is ${p[i - 1]} × ${p[i]}`).join(", ")}.`, grids: [{ head: ["", "Multiplications", "k"], rows }] };
    },
  },
  {
    id: "daa-lcs",
    unit: 3,
    title: "Longest common subsequence",
    papers: 6,
    rule: "If the two letters match, take the box diagonally up-left plus 1. If not, take the larger of the box above and the box to the left.",
    make(d) {
      const { x, y, t } = d.until(() => {
        const x = range(1, 5).map(() => letter(d.int(0, 3)));
        const y = range(1, 6).map(() => letter(d.int(0, 3)));
        const t = Array.from({ length: 6 }, () => Array(7).fill(0) as number[]);
        for (const i of range(1, 5)) for (const j of range(1, 6)) t[i][j] = x[i - 1] === y[j - 1] ? t[i - 1][j - 1] + 1 : Math.max(t[i - 1][j], t[i][j - 1]);
        return t[5][6] >= 3 && t[5][6] <= 4 && { x, y, t };
      });
      const inside = (s: string[], a: string[]) => s.reduce((at, c) => (at < 0 ? -1 : a.indexOf(c, at) + 1 || -1), 0) >= 0;
      const all = [...new Set(range(1, 31).map((m) => x.filter((_, i) => (m >> i) & 1)).filter((s) => s.length === t[5][6] && inside(s, y)).map((s) => s.join("")))];
      return {
        ask: `Find the longest common subsequence of ${x.join("")} and ${y.join("")}.`,
        grids: [
          { head: ["", "–", ...y], rows: t.map((r, i) => (i ? { name: x[i - 1], cells: r.map((v, j) => (j ? num(v) : "0")) } : { name: "–", cells: r.map(String) })) },
          { rows: [{ name: "Its length", cells: [num(t[5][6])] }, { name: "One of them", cells: [word(all[0], ...all.slice(1))], why: all.length > 1 ? `Any of ${all.join(", ")}.` : "Follow the matches back from the last box." }] },
        ],
      };
    },
  },
  {
    id: "daa-obst",
    unit: 3,
    title: "Optimal binary search tree",
    papers: 6,
    rule: "C[i, j] is the smallest of C[i, r − 1] + C[r + 1, j] over the roots r, plus all the frequencies from i to j.",
    make(d) {
      const { f, c, root } = d.until(() => {
        const f = d.distinct(4, 1, 12);
        const c = Array.from({ length: 6 }, () => Array(6).fill(0) as number[]);
        const root = Array.from({ length: 6 }, () => Array(6).fill(0) as number[]);
        for (const len of [1, 2, 3, 4])
          for (const i of range(1, 5 - len)) {
            const j = i + len - 1;
            const costs = range(i, j).map((r) => (r > i ? c[i][r - 1] : 0) + (r < j ? c[r + 1][j] : 0) + sum(f.slice(i - 1, j)));
            c[i][j] = Math.min(...costs);
            if (costs.filter((v) => v === c[i][j]).length > 1) return null;
            root[i][j] = i + costs.indexOf(c[i][j]);
          }
        return { f, c, root };
      });
      return {
        ask: `Keys 1, 2, 3, 4 are searched ${f.join(", ")} times. Find the cheapest binary search tree.`,
        grids: [
          {
            head: ["", "Cost", "Root"],
            rows: [2, 3, 4].flatMap((len) =>
              range(1, 5 - len).map((i): Row => {
                const j = i + len - 1;
                return { name: `C[${i}, ${j}]`, cells: [num(c[i][j]), num(root[i][j])], why: `The frequencies add ${sum(f.slice(i - 1, j))}. ${range(i, j).map((r) => `Root ${r} costs ${(r > i ? c[i][r - 1] : 0) + (r < j ? c[r + 1][j] : 0) + sum(f.slice(i - 1, j))}`).join(", ")}.` };
              })
            ),
          },
        ],
        given: [{ text: `C[i, i] is the key's own frequency: ${f.map((v, i) => `C[${i + 1}, ${i + 1}] = ${v}`).join(", ")}.` }],
      };
    },
  },
  {
    id: "daa-queens",
    unit: 4,
    title: "N-queens: the next row",
    papers: 9,
    rule: "Two queens attack each other in the same column, or when their rows and columns differ by the same amount.",
    make(d) {
      const n = 6;
      const q = d.until(() => {
        const t = d.distinct(3, 1, n);
        return t.every((c, i) => t.every((e, j) => i === j || Math.abs(c - e) !== Math.abs(i - j))) && t;
      });
      const why = range(1, n).map((c) => ({ col: q.includes(c), diag: q.some((e, i) => Math.abs(e - c) === 3 - i) }));
      const safe = range(1, n).filter((c) => !why[c - 1].col && !why[c - 1].diag);
      const opts = ["safe", "same column", "same diagonal"];
      return {
        ask: `Queens stand in the first three rows of a ${n} × ${n} board, in columns ${q.join(", ")}. Check every column of row 4.`,
        given: [{ grid: { head: ["", ...range(1, n).map(String)], rows: range(1, 4).map((r) => ({ name: `Row ${r}`, cells: range(1, n).map((c) => (q[r - 1] === c ? "Q" : r === 4 ? "?" : "·")) })) } }],
        grids: [
          {
            head: ["", "Row 4"],
            rows: range(1, n).map((c): Row => {
              const w = why[c - 1];
              const by = q.map((e, i) => (e === c ? `the queen in row ${i + 1} is in this column` : Math.abs(e - c) === 3 - i ? `the queen in row ${i + 1} is ${3 - i} away both ways` : "")).filter(Boolean);
              return { name: `Column ${c}`, cells: [choose(w.col ? opts[1] : w.diag ? opts[2] : opts[0], opts, ...(w.col && w.diag ? [opts[2]] : []))], why: by.length ? `${by.join(", and ")}.`.replace(/^t/, "T") : undefined };
            }),
          },
          { rows: [{ name: "Column tried first in row 4 (0 to go back to row 3)", cells: [num(safe[0] ?? 0)], why: safe.length ? undefined : "No column is safe, so the queen in row 3 moves on." }] },
        ],
      };
    },
  },
  {
    id: "daa-subset",
    unit: 4,
    title: "Sum of subsets, by backtracking",
    papers: 5,
    rule: "Try taking each number first, then leaving it. Stop at a box whose sum is too big, or that can't reach the target with all that is left.",
    make(d) {
      const opts = ["go on", "too big", "can't reach", "found"];
      const { w, m, rows } = d.until(() => {
        const w = d.distinct(4, 2, 15).sort((x, y) => x - y);
        const m = sum(w.filter(() => d.next() < 0.5));
        const rows: Row[] = [];
        const go = (i: number, s: number): boolean => {
          if (i === 4) return false;
          for (const take of [true, false]) {
            const t = s + (take ? w[i] : 0);
            const r = sum(w.slice(i + 1));
            const end = t === m ? 3 : t > m ? 1 : t + r < m ? 2 : 0;
            rows.push({ name: `${w[i]}: ${take ? "take" : "leave"}`, cells: [num(t), num(r), choose(opts[end], opts)], why: end === 1 ? `${t} is more than ${m}.` : end === 2 ? `Even with all that is left it is ${t + r}.` : undefined });
            if (end === 3 || (end === 0 && go(i + 1, t))) return true;
          }
          return false;
        };
        return m > 0 && go(0, 0) && rows.length >= 6 && rows.length <= 11 && { w, m, rows };
      });
      return { ask: `Find the first subset of {${w.join(", ")}} that adds to ${m}. The rows are the boxes of the tree, in the order they are visited.`, grids: [{ head: ["Choice", "Sum so far", "Left to use", "Then"], rows }] };
    },
  },
  {
    id: "daa-tsp",
    unit: 4,
    title: "Travelling salesman: the first bound",
    papers: 7,
    rule: "Take each row's smallest number away from the row, then each column's smallest from the column. All that is taken away adds to the bound.",
    make(d) {
      const { m, rm, a, cm, b } = d.until(() => {
        const m = range(0, 3).map((i) => range(0, 3).map((j) => (i === j ? Infinity : d.int(3, 25))));
        const rm = m.map((r) => Math.min(...r));
        const a = m.map((r, i) => r.map((v) => v - rm[i]));
        const cm = range(0, 3).map((j) => Math.min(...a.map((r) => r[j])));
        const b = a.map((r) => r.map((v, j) => v - cm[j]));
        return cm.filter(Boolean).length >= 1 && { m, rm, a, cm, b };
      });
      const names = range(0, 3).map(letter);
      return {
        ask: "Reduce the cost matrix, and find the lower bound at the root of the branch and bound tree.",
        given: [{ grid: { title: "Costs", ...matrix(m, names) } }],
        grids: [
          { title: "Smallest in each row", head: names, rows: [{ cells: rm.map((v) => num(v)) }] },
          { title: "After the rows", head: ["", ...names], rows: a.map((r, i) => ({ name: names[i], cells: r.map((v) => (v === Infinity ? INF : num(v))) })) },
          { title: "Smallest in each column", head: names, rows: [{ cells: cm.map((v) => num(v)) }] },
          { title: "After the columns", head: ["", ...names], rows: b.map((r, i) => ({ name: names[i], cells: r.map((v) => (v === Infinity ? INF : num(v))) })) },
          { rows: [{ name: "Lower bound", cells: [num(sum(rm) + sum(cm))], why: `${rm.join(" + ")} from the rows, ${cm.join(" + ")} from the columns.` }] },
        ],
      };
    },
  },
  {
    id: "daa-floyd",
    unit: 4,
    title: "Floyd–Warshall",
    papers: 4,
    rule: "Step k asks if going through corner k is shorter: D[i, j] = min(D[i, j], D[i, k] + D[k, j]). Row k and column k can't change. Write ∞ as inf.",
    make(d) {
      const { w, steps } = d.until(() => {
        const w = range(0, 3).map((i) => range(0, 3).map((j) => (i === j ? 0 : d.next() < 0.62 ? d.int(1, 12) : Infinity)));
        const steps = [w];
        let changes = 0;
        for (const k of range(0, 3)) {
          const p = steps[k];
          const q = p.map((r, i) => r.map((v, j) => Math.min(v, p[i][k] + p[k][j])));
          changes += q.flat().filter((v, i) => v !== p.flat()[i]).length;
          steps.push(q);
        }
        return changes >= 5 && steps[4].flat().every(Number.isFinite) && { w, steps };
      });
      const edges = w.flatMap((r, i) => r.flatMap((v, j): Edge[] => (i !== j && Number.isFinite(v) ? [[i, j, v]] : [])));
      return {
        ask: "Find the shortest distance between every two corners.",
        given: [{ grid: { title: "D0, the edges", ...matrix(w) } }, { text: `${edges.length} one-way edges. Row i, column j is the edge from i to j.` }],
        grids: range(1, 4).map((k) => ({
          title: `D${k}, through ${k}`,
          head: ["", "1", "2", "3", "4"],
          rows: steps[k].map((r, i) => {
            const better = r.flatMap((v, j) => (v !== steps[k - 1][i][j] ? [`${i + 1} to ${j + 1} is now ${steps[k - 1][i][k - 1]} + ${steps[k - 1][k - 1][j]}`] : []));
            return { name: String(i + 1), cells: r.map((v, j) => (i === j || i === k - 1 || j === k - 1 ? far(v) : dist(v))), why: better.length ? `${better.join(", ")}.` : undefined };
          }),
        })),
      };
    },
  },
  {
    id: "daa-bfs",
    unit: 4,
    title: "Breadth first search",
    papers: 2,
    rule: "Start at A. Take the front of the queue, then add its unvisited neighbours in alphabetical order. A corner counts as visited once it is in the queue.",
    make(d) {
      const { edges } = network(d, 7, 2);
      const drop = d.int(0, 6);
      const kept = edges.filter((_, i) => i !== drop).map(([a, b]): Edge => [a, b, 0]);
      const to = near(7, kept);
      const queue = [0];
      const seen = new Set(queue);
      const rows: Row[] = [];
      while (queue.length) {
        const v = queue.shift()!;
        const fresh = to[v].filter((x) => !seen.has(x));
        for (const x of fresh) seen.add(x);
        queue.push(...fresh);
        rows.push({ name: `Step ${rows.length + 1}`, cells: [word(letter(v)), queue.length ? list(queue.map(letter)) : set([])], why: fresh.length ? `${fresh.map(letter).join(" and ")} ${fresh.length > 1 ? "are" : "is"} new.` : `Every neighbour of ${letter(v)} has been seen.` });
      }
      return { ask: "Visit the graph breadth first from A. Write none for an empty queue.", given: [{ figure: ring(7, kept) }], grids: [{ head: ["", "Visited", "Queue after"], rows }] };
    },
  },
  {
    id: "daa-dfs",
    unit: 4,
    title: "Depth first search",
    papers: 2,
    rule: "Start at A. Go to the first unvisited neighbour in alphabetical order, and step back when there is none.",
    make(d) {
      const { edges } = network(d, 7, 2);
      const kept = edges.map(([a, b]): Edge => [a, b, 0]);
      const to = near(7, kept);
      const seen: number[] = [];
      const rows: Row[] = [];
      const go = (v: number, path: number[]) => {
        seen.push(v);
        rows.push({ name: `Visit ${seen.length}`, cells: [word(letter(v)), list([...path, v].map(letter))] });
        for (const x of to[v]) if (!seen.includes(x)) go(x, [...path, v]);
      };
      go(0, []);
      return { ask: "Visit the graph depth first from A. After each visit write the path from A that the search is holding.", given: [{ figure: ring(7, kept) }], grids: [{ head: ["", "Visited", "Path held"], rows }] };
    },
  },
  {
    id: "daa-rk",
    unit: 5,
    title: "Rabin–Karp",
    papers: 9,
    rule: "Each window's hash is its number modulo q. A hash that matches when the digits don't is a spurious hit.",
    make(d) {
      const opts = ["no match", "spurious hit", "match"];
      const { t, p, q, rows } = d.until(() => {
        const t = d.ints(9, 1, 9).join("");
        const at = d.int(1, 6);
        const p = t.slice(at, at + 2);
        const q = d.pick([7, 11, 13]);
        const rows = range(0, 7).map((i): Row => {
          const win = t.slice(i, i + 2);
          const same = Number(win) % q === Number(p) % q;
          return { name: `Shift ${i}`, cells: [win, num(Number(win) % q), choose(win === p ? opts[2] : same ? opts[1] : opts[0], opts)] };
        });
        const n = rows.filter((r) => (r.cells[2] as { want: string }).want === opts[1]).length;
        return n >= 1 && n <= 3 && { t, p, q, rows };
      });
      return {
        ask: `Look for ${p} in ${t} with q = ${q}.`,
        grids: [
          { rows: [{ name: `Hash of ${p}`, cells: [num(Number(p) % q)] }] },
          { head: ["", "Window", "Hash", "Result"], rows },
          { rows: [{ name: "Spurious hits", cells: [num(rows.filter((r) => (r.cells[2] as { want: string }).want === opts[1]).length)] }] },
        ],
      };
    },
  },
  {
    id: "daa-hiring",
    unit: 5,
    title: "The hiring problem",
    papers: 1,
    rule: "Interview everyone in order. Hire each one who is better than all before, and let the last one go.",
    make(d) {
      const s = d.distinct(7, 30, 99);
      const [ci, ch] = [d.pick([100, 200, 500]), d.pick([2000, 5000, 8000])];
      let best = 0;
      let hired = 0;
      const rows = s.map((v, i): Row => {
        const up = v > best;
        const was = best;
        if (up) {
          best = v;
          hired++;
        }
        return { name: `Person ${i + 1}, scores ${v}`, cells: [yes(up), num(hired)], why: up ? undefined : `${was} is still the best.` };
      });
      const h = sum(range(1, 7).map((i) => 1 / i));
      return {
        ask: `An interview costs ${ci} and a hire costs ${ch}. Follow the seven people in this order.`,
        grids: [{ head: ["", "Hired", "Hires so far"], rows }, { rows: [{ name: "Total cost", cells: [num(7 * ci + hired * ch)], why: `7 × ${ci} + ${hired} × ${ch}.` }, { name: "Hires expected in a random order", cells: [num(h, 2)], why: "1 + 1/2 + 1/3 + … + 1/7, which is about ln 7 plus a little." }] }],
      };
    },
  },
  {
    id: "daa-cover",
    unit: 5,
    title: "Vertex cover, approximate",
    papers: 3,
    rule: "Take the first edge left in the list, put both its ends in the cover, and cross out every edge that touches them.",
    make(d) {
      const { edges, rows, cover, best } = d.until(() => {
        const edges = d.shuffle(network(d, 6, 2).edges).map(([a, b]): Edge => [a, b, 0]);
        let left = [...edges];
        const cover: number[] = [];
        const rows: Row[] = [];
        while (left.length) {
          const [a, b] = left[0];
          cover.push(a, b);
          left = left.filter(([x, y]) => ![x, y].some((v) => v === a || v === b));
          rows.push({ name: `Pick ${rows.length + 1}`, cells: [set([letter(a), letter(b)]), set(cover.map(letter))], why: left.length ? `Still there: ${left.map(([x, y]) => letter(x) + letter(y)).join(", ")}.` : "No edge is left." });
        }
        const best = Math.min(...range(0, 63).filter((m) => edges.every(([a, b]) => (m >> a) & 1 || (m >> b) & 1)).map((m) => sum([...bin(m, 6)].map(Number))));
        return cover.length > best && { edges, rows, cover, best };
      });
      return {
        ask: `Find a vertex cover for the edges, taken in this order: ${edges.map(([a, b]) => letter(a) + letter(b)).join(", ")}.`,
        given: [{ figure: ring(6, edges) }],
        grids: [{ head: ["", "Edge", "Cover so far"], rows }, { rows: [{ name: "Size of this cover", cells: [num(cover.length)] }, { name: "Size of the smallest cover", cells: [num(best)], why: `The method never gives more than twice this: ${cover.length} is at most ${2 * best}.` }] }],
      };
    },
  },
];
