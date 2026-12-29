import { choose, Dice, far, fix, list, num, range, set, sum, word, yes, type Cell, type Drill, type Figure, type Row } from "./kit";

interface Graph {
  names: string[];
  cost: Record<string, Record<string, number>>;
  h: Record<string, number>;
  figure: (h?: boolean) => Figure;
}
const PLACES: Record<string, [number, number]> = { S: [6, 50], A: [30, 14], B: [30, 86], C: [56, 14], D: [54, 52], E: [58, 88], G: [94, 50] };
const ROADS = ["SA", "SB", "AC", "AD", "BD", "BE", "AB", "CG", "DG", "EG", "CD", "DE", "SD"];

/** A one-way graph from S to G, with an h that never says more than the true cost, even from one node to the next. */
function graph(d: Dice): Graph {
  const names = Object.keys(PLACES);
  return d.until(() => {
    const kept = ROADS.filter((_, i) => i < 2 || d.next() < 0.75);
    const cost: Graph["cost"] = Object.fromEntries(names.map((n) => [n, {}]));
    for (const r of kept) cost[r[0]][r[1]] = d.int(1, 9);
    const far = Object.fromEntries(names.map((n) => [n, n === "G" ? 0 : Infinity]));
    for (let i = 0; i < 7; i++) for (const a of names) for (const b in cost[a]) far[a] = Math.min(far[a], cost[a][b] + far[b]);
    if (!names.every((n) => Number.isFinite(far[n])) || names.some((n) => n !== "S" && !names.some((m) => n in cost[m]))) return null;
    const h = Object.fromEntries(names.map((n) => [n, n === "G" ? 0 : Math.max(1, Math.round(far[n] * (0.55 + 0.45 * d.next())))]));
    if (names.some((a) => Object.keys(cost[a]).some((b) => h[a] > cost[a][b] + h[b]))) return null;
    return {
      names,
      cost,
      h,
      figure: (withH) => ({ directed: true, nodes: names.map((n) => ({ id: n, x: PLACES[n][0], y: PLACES[n][1], note: withH ? `h ${h[n]}` : undefined })), edges: kept.map((r) => ({ a: r[0], b: r[1], note: String(cost[r[0]][r[1]]) })) }),
    };
  });
}

interface Taken {
  n: string;
  g: number;
  open: string[];
}
/** Takes the node with the smallest `by` each time, keeping the cheapest way to each. Nothing when two tie. */
function search(m: Graph, by: (n: string, g: number) => number): { taken: Taken[]; path: string[]; cost: number } | null {
  const g: Record<string, number> = { S: 0 };
  const from: Record<string, string> = {};
  let open = ["S"];
  const closed = new Set<string>();
  const taken: Taken[] = [];
  while (open.length) {
    const keys = open.map((n) => by(n, g[n]));
    const low = Math.min(...keys);
    if (keys.filter((k) => k === low).length > 1) return null;
    const n = open[keys.indexOf(low)];
    open = open.filter((x) => x !== n);
    closed.add(n);
    if (n !== "G")
      for (const x of Object.keys(m.cost[n]).sort()) {
        const c = g[n] + m.cost[n][x];
        if (closed.has(x) || (open.includes(x) && g[x] <= c)) continue;
        g[x] = c;
        from[x] = n;
        if (!open.includes(x)) open.push(x);
      }
    taken.push({ n, g: g[n], open: [...open] });
    if (n === "G") break;
  }
  const path = ["G"];
  while (path[0] !== "S") path.unshift(from[path[0]]);
  return { taken, path, cost: g.G };
}
const goodSearch = (d: Dice, by: (m: Graph) => (n: string, g: number) => number, least: number) =>
  d.until(() => {
    const m = graph(d);
    const s = search(m, by(m));
    return s && s.taken.length >= least && s.path.length >= 3 && { m, s };
  });
const ending = (path: string[], cost: number): Row[] => [
  { name: "Path", cells: [list(path)] },
  { name: "Its cost", cells: [num(cost)] },
];

/** A tree of MAX, MIN and MAX over eight leaves. */
const TREE: Record<string, { x: number; y: number; kids: string[]; max: boolean }> = {
  A: { x: 50, y: 8, kids: ["B", "C"], max: true },
  B: { x: 26, y: 36, kids: ["D", "E"], max: false },
  C: { x: 74, y: 36, kids: ["F", "G"], max: false },
  D: { x: 14, y: 64, kids: ["1", "2"], max: true },
  E: { x: 38, y: 64, kids: ["3", "4"], max: true },
  F: { x: 62, y: 64, kids: ["5", "6"], max: true },
  G: { x: 86, y: 64, kids: ["7", "8"], max: true },
};
const treeFigure = (leaves: number[]): Figure => ({
  nodes: [...Object.entries(TREE).map(([id, n]) => ({ id, x: n.x, y: n.y, note: n.max ? "MAX" : "MIN" })), ...leaves.map((v, i) => ({ id: `#${i + 1}`, x: 8 + i * 12, y: 93, note: String(v), box: true }))],
  edges: Object.entries(TREE).flatMap(([id, n]) => n.kids.map((k) => ({ a: id, b: /\d/.test(k) ? `#${k}` : k }))),
});

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const board = (b: string) => [0, 3, 6].map((i) => [...b.slice(i, i + 3)].map((c) => (c === "." ? "·" : c)).join(" ")).join("\n");

const tiles = (s: string) => [0, 3, 6].map((i) => [...s.slice(i, i + 3)].map((c) => (c === "0" ? "·" : c)).join(" ")).join("\n");
const GOAL = "123804765";
const MOVES: [string, number, number][] = [["up", -1, 0], ["down", 1, 0], ["left", 0, -1], ["right", 0, 1]];
const slides = (s: string) =>
  MOVES.flatMap(([name, dr, dc]) => {
    const z = s.indexOf("0");
    const [r, c] = [Math.floor(z / 3) + dr, (z % 3) + dc];
    if (r < 0 || r > 2 || c < 0 || c > 2) return [];
    const t = [...s];
    [t[z], t[r * 3 + c]] = [t[r * 3 + c], t[z]];
    return [{ name, to: t.join("") }];
  });
const misplaced = (s: string) => [...s].filter((c, i) => c !== "0" && c !== GOAL[i]).length;
const manhattan = (s: string) => sum([...s].map((c, i) => (c === "0" ? 0 : Math.abs(Math.floor(i / 3) - Math.floor(GOAL.indexOf(c) / 3)) + Math.abs((i % 3) - (GOAL.indexOf(c) % 3)))));

/** The most general unifier of two lists of arguments, or why there is none. */
export function unify(a: string[], b: string[]): Record<string, string> | string {
  const got: Record<string, string> = {};
  const isVar = (s: string) => /^[xyz]$/.test(s);
  const put = (s: string): string => s.replace(/\b[xyz]\b/g, (v) => (v in got ? put(got[v]) : v));
  const one = (p: string, q: string): string | null => {
    const [s, t] = [put(p), put(q)];
    if (s === t) return null;
    if (isVar(s) || isVar(t)) {
      const [v, w] = isVar(s) ? [s, t] : [t, s];
      if (new RegExp(`\\b${v}\\b`).test(w)) return `${v} would have to hold ${w}, which contains ${v} itself.`;
      got[v] = w;
      return null;
    }
    if (s.startsWith("f(") && t.startsWith("f(")) return one(s.slice(2, -1), t.slice(2, -1));
    return `${s} and ${t} can't be made the same.`;
  };
  for (const [i, p] of a.entries()) {
    const no = one(p, b[i]);
    if (no) return no;
  }
  return Object.fromEntries(Object.keys(got).map((v) => [v, put(v)]));
}

const T = (v: boolean) => choose(v ? "T" : "F", ["T", "F"]);
type World = { P: boolean; Q: boolean; R: boolean };
const WORLDS: World[] = range(0, 7).map((i) => ({ P: !(i & 4), Q: !(i & 2), R: !(i & 1) }));
const PARTS: [string, (w: World) => boolean][] = [
  ["P → Q", (w) => !w.P || w.Q],
  ["Q → R", (w) => !w.Q || w.R],
  ["P → R", (w) => !w.P || w.R],
  ["P ∨ Q", (w) => w.P || w.Q],
  ["Q ∨ R", (w) => w.Q || w.R],
  ["¬P ∨ R", (w) => !w.P || w.R],
  ["¬Q", (w) => !w.Q],
  ["¬R", (w) => !w.R],
  ["P", (w) => w.P],
  ["Q", (w) => w.Q],
  ["R", (w) => w.R],
  ["¬P", (w) => !w.P],
  ["P ∧ R", (w) => w.P && w.R],
  ["Q ↔ R", (w) => w.Q === w.R],
];

const CSP_PLACES: [number, number][] = [[20, 20], [20, 78], [50, 48], [80, 20], [80, 78]];

export const AI: Drill[] = [
  {
    id: "ai-bfs",
    unit: 2,
    title: "Breadth first search",
    papers: 11,
    rule: "OPEN is a queue. Take the front node, and stop if it is G. If not, add its successors in alphabetical order at the back, unless they have been in OPEN before.",
    make(d) {
      const m = graph(d);
      const open = ["S"];
      const from: Record<string, string> = { S: "" };
      const rows: Row[] = [];
      for (;;) {
        const n = open.shift()!;
        if (n !== "G") for (const x of Object.keys(m.cost[n]).sort()) if (!(x in from)) {
          from[x] = n;
          open.push(x);
        }
        rows.push({ name: `Step ${rows.length + 1}`, cells: [word(n), open.length ? list(open) : set([])] });
        if (n === "G") break;
      }
      const path = ["G"];
      while (from[path[0]]) path.unshift(from[path[0]]);
      return { ask: "Search from S to G, breadth first. Write none for an empty OPEN.", given: [{ figure: { ...m.figure(), edges: m.figure().edges.map(({ a, b }) => ({ a, b })) } }], grids: [{ head: ["", "Taken out", "OPEN after"], rows }, { rows: [{ name: "Path", cells: [list(path)], why: "Breadth first finds a path with the fewest edges." }] }] };
    },
  },
  {
    id: "ai-dfs",
    unit: 2,
    title: "Depth first search",
    papers: 7,
    rule: "OPEN is a stack, written with its top first. Take the top node, and stop if it is G. If not, put its unvisited successors on top, so the alphabetically first is taken next. A node already in OPEN moves up.",
    make(d) {
      const m = graph(d);
      let open = ["S"];
      const from: Record<string, string> = { S: "" };
      const done = new Set<string>();
      const rows: Row[] = [];
      for (;;) {
        const n = open.shift()!;
        done.add(n);
        if (n !== "G") {
          const next = Object.keys(m.cost[n]).sort().filter((x) => !done.has(x));
          for (const x of next) from[x] = n;
          open = [...next, ...open.filter((x) => !next.includes(x))];
        }
        rows.push({ name: `Step ${rows.length + 1}`, cells: [word(n), open.length ? list(open) : set([])] });
        if (n === "G") break;
      }
      const path = ["G"];
      while (from[path[0]]) path.unshift(from[path[0]]);
      return { ask: "Search from S to G, depth first. Write none for an empty OPEN.", given: [{ figure: { ...m.figure(), edges: m.figure().edges.map(({ a, b }) => ({ a, b })) } }], grids: [{ head: ["", "Taken out", "OPEN after, top first"], rows }, { rows: [{ name: "Path", cells: [list(path)], why: "Depth first takes the first path it meets, which may not be the best." }] }] };
    },
  },
  {
    id: "ai-ucs",
    unit: 2,
    title: "Uniform cost search",
    papers: 8,
    rule: "Take the node with the smallest g, the cost so far. Keep only the cheapest way to each node, and stop when G is taken out.",
    make(d) {
      const { m, s } = goodSearch(d, () => (_n, g) => g, 5);
      return { ask: "Search from S to G by uniform cost.", given: [{ figure: m.figure() }], grids: [{ head: ["", "Taken out", "g", "Nodes in OPEN after"], rows: s.taken.map((t, i) => ({ name: `Step ${i + 1}`, cells: [word(t.n), num(t.g), set(t.open)] })) }, { rows: ending(s.path, s.cost) }] };
    },
  },
  {
    id: "ai-greedy",
    unit: 2,
    title: "Best first search",
    papers: 2,
    rule: "Take the node with the smallest h, whatever it cost to reach. Stop when G is taken out.",
    make(d) {
      const { m, s } = d.until(() => {
        const m = graph(d);
        if (new Set(Object.values(m.h)).size < 7) return null;
        // The first way found to a node is kept: this search doesn't look at costs.
        const from: Record<string, string> = { S: "" };
        let open = ["S"];
        const taken: { n: string; open: string[] }[] = [];
        for (;;) {
          const n = [...open].sort((a, b) => m.h[a] - m.h[b])[0];
          open = open.filter((x) => x !== n);
          if (n !== "G") for (const x of Object.keys(m.cost[n]).sort()) if (!(x in from)) {
          from[x] = n;
          open.push(x);
        }
          taken.push({ n, open: [...open] });
          if (n === "G") break;
        }
        const path = ["G"];
        while (from[path[0]]) path.unshift(from[path[0]]);
        return taken.length >= 3 && { m, s: { taken, path, cost: sum(path.slice(1).map((x, i) => m.cost[path[i]][x])) } };
      });
      const best = search(m, (_n, g) => g + 0.001 * m.h[_n]);
      return { ask: "Search from S to G, best first.", given: [{ figure: m.figure(true) }], grids: [{ head: ["", "Taken out", "h", "Nodes in OPEN after"], rows: s.taken.map((t, i) => ({ name: `Step ${i + 1}`, cells: [word(t.n), num(m.h[t.n]), set(t.open)] })) }, { rows: ending(s.path, s.cost).map((r, i) => (i && best ? { ...r, why: best.cost < s.cost ? `The best path costs ${best.cost}. Best first can miss it, because it never looks at g.` : "Here it is also the best path, which best first doesn't promise." } : r)) }] };
    },
  },
  {
    id: "ai-astar",
    unit: 2,
    title: "A* search",
    papers: 8,
    rule: "Take the node with the smallest f = g + h. Keep only the cheapest way to each node, and stop when G is taken out.",
    make(d) {
      const { m, s } = goodSearch(d, (m) => (n, g) => g + m.h[n], 4);
      return { ask: "Search from S to G with A*.", given: [{ figure: m.figure(true) }], grids: [{ head: ["", "Taken out", "g", "h", "f", "Nodes in OPEN after"], rows: s.taken.map((t, i) => ({ name: `Step ${i + 1}`, cells: [word(t.n), num(t.g), num(m.h[t.n]), num(t.g + m.h[t.n]), set(t.open)] })) }, { rows: ending(s.path, s.cost).map((r, i) => (i ? { ...r, why: "h never says more than the true cost here, so A* finds the best path." } : r)) }] };
    },
  },
  {
    id: "ai-puzzle",
    unit: 2,
    title: "8-puzzle: choosing a move",
    papers: 5,
    rule: "Moving a tile costs 1. h1 counts tiles out of place, h2 adds how far each tile is from its place (across plus down), and the gap isn't counted. A* takes the smallest f = g + h2.",
    make(d) {
      const { s, g, next, best } = d.until(() => {
        let s = GOAL;
        const seen = new Set([s]);
        for (let i = d.int(5, 8); i > 0; i--) {
          const to = slides(s).filter((x) => !seen.has(x.to));
          if (!to.length) return null;
          s = d.pick(to).to;
          seen.add(s);
        }
        const next = slides(s);
        const f = next.map((x) => manhattan(x.to));
        const low = Math.min(...f);
        return next.length >= 3 && f.filter((v) => v === low).length === 1 && { s, g: d.int(1, 4), next, best: next[f.indexOf(low)] };
      });
      return {
        ask: `This board was reached in ${g} ${g === 1 ? "move" : "moves"}. Work out h1, h2 and f for each board one move further, and choose.`,
        given: [{ grid: { head: ["Now", "Goal"], rows: [{ cells: [tiles(s), tiles(GOAL)] }] } }],
        grids: [
          { head: ["The gap moves", "Board", "h1", "h2", "f"], rows: next.map((x) => ({ name: x.name, cells: [tiles(x.to), num(misplaced(x.to)), num(manhattan(x.to)), num(g + 1 + manhattan(x.to))], why: `g is ${g + 1} here.` })) },
          { rows: [{ name: "A* takes the board with the gap moved", cells: [choose(best.name, next.map((x) => x.name))] }] },
        ],
      };
    },
  },
  {
    id: "ai-tictac",
    unit: 1,
    title: "Tic-tac-toe: judging a board",
    papers: 2,
    rule: "e = lines still open for X − lines still open for O. A line is open for X when it holds no O. X is MAX, so X wants the largest e.",
    make(d) {
      const { start, boards, e } = d.until(() => {
        const at = d.distinct(4, 0, 8);
        const start = [..."........."].map((_, i) => (i === at[0] || i === at[1] ? "X" : i === at[2] || i === at[3] ? "O" : ".")).join("");
        const free = d.shuffle(range(0, 8).filter((i) => start[i] === ".")).slice(0, 3);
        const boards = free.map((i) => start.slice(0, i) + "X" + start.slice(i + 1));
        const open = (b: string, no: string) => LINES.filter((l) => l.every((i) => b[i] !== no)).length;
        if (boards.some((b) => LINES.some((l) => l.every((i) => b[i] === "X")))) return null;
        const e = boards.map((b) => [open(b, "O"), open(b, "X")]);
        const v = e.map(([x, o]) => x - o);
        return v.filter((x) => x === Math.max(...v)).length === 1 && { start, boards, e };
      });
      const v = e.map(([x, o]) => x - o);
      return {
        ask: "It is X's turn. Judge the three boards X could make, and choose.",
        given: [{ grid: { head: ["Now"], rows: [{ cells: [board(start)] }] } }],
        grids: [{ head: ["", "Board", "Open for X", "Open for O", "e"], rows: boards.map((b, i) => ({ name: `Move ${i + 1}`, cells: [board(b), num(e[i][0]), num(e[i][1]), num(v[i])] })) }, { rows: [{ name: "X plays move", cells: [num(v.indexOf(Math.max(...v)) + 1)] }] }],
      };
    },
  },
  {
    id: "ai-minimax",
    unit: 3,
    title: "Minimax",
    papers: 12,
    rule: "Work from the leaves up. A MAX node takes the largest value under it, a MIN node the smallest.",
    make(d) {
      const leaves = d.until(() => {
        const t = d.ints(8, -9, 15);
        const v = (n: string): number => (/\d/.test(n) ? t[Number(n) - 1] : Math[TREE[n].max ? "max" : "min"](...TREE[n].kids.map(v)));
        return v("B") !== v("C") && t;
      });
      const v = (n: string): number => (/\d/.test(n) ? leaves[Number(n) - 1] : Math[TREE[n].max ? "max" : "min"](...TREE[n].kids.map(v)));
      return {
        ask: "Find the value of every node, and MAX's move from A.",
        given: [{ figure: treeFigure(leaves) }],
        grids: [{ head: ["", "Value"], rows: ["D", "E", "F", "G", "B", "C", "A"].map((n) => ({ name: `${n} (${TREE[n].max ? "MAX" : "MIN"})`, cells: [num(v(n))], why: `The ${TREE[n].max ? "larger" : "smaller"} of ${TREE[n].kids.map(v).join(" and ")}.` })) }, { rows: [{ name: "MAX moves to", cells: [choose(v("B") > v("C") ? "B" : "C", ["B", "C"])] }] }],
      };
    },
  },
  {
    id: "ai-alphabeta",
    unit: 3,
    title: "Alpha-beta pruning",
    papers: 15,
    rule: "Go left to right. α is the best MAX can already be sure of, β the best MIN can. Stop at a node as soon as α ≥ β, and give back the value found so far. Write inf for ∞, and cut for a node that is never reached.",
    make(d) {
      const run = (leaves: number[]) => {
        const seen: string[] = [];
        const at: Record<string, { a: number; b: number; v: number; stop: boolean }> = {};
        const go = (n: string, a: number, b: number): number => {
          if (/\d/.test(n)) {
            seen.push(n);
            return leaves[Number(n) - 1];
          }
          at[n] = { a, b, v: 0, stop: false };
          const { max, kids } = TREE[n];
          let v = max ? -Infinity : Infinity;
          for (const [i, k] of kids.entries()) {
            v = Math[max ? "max" : "min"](v, go(k, a, b));
            if (max) a = Math.max(a, v);
            else b = Math.min(b, v);
            if (a >= b) {
              at[n].stop = i < kids.length - 1;
              break;
            }
          }
          return (at[n].v = v);
        };
        go("A", -Infinity, Infinity);
        return { at, cut: range(1, 8).filter((i) => !seen.includes(String(i))) };
      };
      const leaves = d.until(() => {
        const t = d.distinct(8, -9, 15);
        const n = run(t).cut.length;
        return n >= 1 && (n >= 2 || d.next() < 0.3) && t;
      });
      const { at, cut } = run(leaves);
      const end = (v: number): Cell => (Number.isFinite(v) ? num(v) : word(far(v)));
      const gone = () => word("cut", "-", "x", "pruned", "none");
      return {
        ask: "Search this tree with alpha-beta. For each node write α and β on the way in, and the value it gives back.",
        given: [{ figure: treeFigure(leaves) }],
        grids: [
          {
            head: ["", "α going in", "β going in", "Value"],
            rows: ["A", "B", "D", "E", "C", "F", "G"].map((n): Row => {
              const x = at[n];
              const name = `${n} (${TREE[n].max ? "MAX" : "MIN"})`;
              if (!x) return { name, cells: [gone(), gone(), gone()], why: `C already has a value no larger than α, so G can't change A's choice.` };
              return { name, cells: [end(x.a), end(x.b), num(x.v)], why: x.stop ? `It stops early: ${TREE[n].max ? `α becomes ${x.v}, and β is ${far(x.b)}` : `β becomes ${x.v}, and α is ${far(x.a)}`}.` : undefined };
            }),
          },
          { rows: [{ name: "Leaves never looked at (their numbers)", cells: [set(cut)] }, { name: "Value of the tree", cells: [num(at.A.v)], why: "Minimax gives the same value. Pruning only saves work." }] },
        ],
      };
    },
  },
  {
    id: "ai-colour",
    unit: 3,
    title: "Map colouring with forward checking",
    papers: 4,
    rule: "Colour the regions in alphabetical order with the first colour left: R, then G, then B. After each one, take its colour away from every neighbour that has none yet.",
    make(d) {
      const n = 5;
      const pairs = d.until(() => {
        const all = range(0, 4).flatMap((i) => range(i + 1, 4).map((j) => [i, j] as const)).filter(([i, j]) => !(i === 0 && j === 4) && !(i === 1 && j === 3));
        const kept = all.filter(() => d.next() < 0.8);
        if (kept.length < 5 || range(0, 4).some((i) => !kept.some((e) => e.includes(i as never)))) return null;
        const dom = range(0, 4).map(() => ["R", "G", "B"]);
        for (const i of range(0, 4)) {
          if (!dom[i].length) return null;
          for (const [a, b] of kept) if (a === i) dom[b] = dom[b].filter((c) => c !== dom[i][0]);
        }
        return kept;
      });
      const names = [..."ABCDE"];
      const dom = names.map(() => ["R", "G", "B"]);
      const rows = range(0, n - 1).map((i): Row => {
        const c = dom[i][0];
        const hit = pairs.filter(([a, b]) => a === i && dom[b].includes(c)).map(([, b]) => b);
        for (const b of hit) dom[b] = dom[b].filter((x) => x !== c);
        return { name: `Colour ${names[i]}`, cells: [choose(c, ["R", "G", "B"]), ...range(1, n - 1).map((j) => (j <= i ? "·" : set(dom[j])))], why: hit.length ? `${c} goes from ${hit.map((b) => names[b]).join(" and ")}.` : undefined };
      });
      return { ask: "Joined regions need different colours. Write the colours still possible for each region after every step.", given: [{ figure: { nodes: names.map((id, i) => ({ id, x: CSP_PLACES[i][0], y: CSP_PLACES[i][1] })), edges: pairs.map(([a, b]) => ({ a: names[a], b: names[b] })) } }], grids: [{ head: ["", "Colour", "B can be", "C can be", "D can be", "E can be"], rows }] };
    },
  },
  {
    id: "ai-truth",
    unit: 4,
    title: "Entailment by truth table",
    papers: 7,
    rule: "KB entails a sentence when the sentence is true in every row where all of KB is true.",
    make(d) {
      const { kb, q, holds } = d.until(() => {
        const [a, b, q] = d.shuffle(PARTS).slice(0, 3);
        const rows = WORLDS.filter((w) => a[1](w) && b[1](w));
        const holds = rows.every((w) => q[1](w));
        return a[0].length > 2 && rows.length >= 1 && rows.length <= 4 && !WORLDS.every((w) => q[1](w) === a[1](w) || q[1](w) === b[1](w)) && holds === d.next() < 0.6 && { kb: [a, b], q, holds };
      });
      const bad = WORLDS.find((w) => kb.every((k) => k[1](w)) && !q[1](w));
      const show = (w: World) => (["P", "Q", "R"] as const).map((v) => `${v} is ${w[v] ? "T" : "F"}`).join(", ");
      return {
        ask: `KB holds ${kb[0][0]} and ${kb[1][0]}. Does it entail ${q[0]}?`,
        grids: [
          { head: ["P Q R", kb[0][0], kb[1][0], "KB", q[0]], rows: WORLDS.map((w) => ({ name: [w.P, w.Q, w.R].map((v) => (v ? "T" : "F")).join(" "), cells: [T(kb[0][1](w)), T(kb[1][1](w)), T(kb.every((k) => k[1](w))), T(q[1](w))] })) },
          { rows: [{ name: `KB entails ${q[0]}`, cells: [choose(holds ? "yes" : "no", ["yes", "no"])], why: bad ? `When ${show(bad)}, KB is true and ${q[0]} is false.` : "In every row where KB is T, it is T too." }] },
        ],
      };
    },
  },
  {
    id: "ai-unify",
    unit: 4,
    title: "Unification",
    papers: 11,
    rule: "Match the arguments from left to right, putting each value in place everywhere before going on. x, y and z are variables. It fails when two different constants meet, when a constant meets a function, or when a variable would hold itself. Write each variable's final value, or - when it has none or the pair fails.",
    make(d) {
      const { pairs, got } = d.until(() => {
        const term = (deep: boolean): string => {
          const r = d.next();
          return r < 0.45 ? d.pick(["x", "y", "z"]) : r < 0.75 || !deep ? d.pick(["John", "Mary", "Ram"]) : `f(${term(false)})`;
        };
        const pairs = range(1, 4).map(() => {
          const name = d.pick(["Knows", "Likes", "Parent"]);
          return [0, 1].map(() => ({ name, args: [term(true), term(true)] }));
        });
        if (pairs.some(([a, b]) => a.args.join() === b.args.join() || ![...a.args, ...b.args].some((s) => /\b[xyz]\b/.test(s)))) return null;
        const got = pairs.map(([a, b]) => unify(a.args, b.args));
        const ok = got.filter((g) => typeof g !== "string").length;
        // A value that is itself a variable could be written either way round.
        const clear = got.every((g) => typeof g === "string" || Object.values(g).every((v) => !/\b[xyz]\b/.test(v)));
        return clear && ok >= 2 && ok <= 3 && got.some((g) => typeof g !== "string" && Object.keys(g).length > 1) && { pairs, got };
      });
      const say = (p: { name: string; args: string[] }) => `${p.name}(${p.args.join(", ")})`;
      return {
        ask: "Unify each pair.",
        grids: [
          {
            head: ["", "Unifies", "x", "y", "z"],
            rows: pairs.map(([a, b], i): Row => {
              const g = got[i];
              const of = (v: string) => (typeof g !== "string" && g[v] ? word(g[v]) : word("-", "none", "fail", "fails"));
              return { name: `${say(a)}\n${say(b)}`, cells: [yes(typeof g !== "string"), of("x"), of("y"), of("z")], why: typeof g === "string" ? g : undefined };
            }),
          },
        ],
      };
    },
  },
  {
    id: "ai-bayes",
    unit: 4,
    title: "Bayes' rule for a diagnosis",
    papers: 1,
    rule: "Multiply each cause's probability by how likely it makes the sign. Divide each product by their total.",
    make(d) {
      const p = d.pick([[0.6, 0.3, 0.1], [0.5, 0.3, 0.2], [0.7, 0.2, 0.1], [0.4, 0.35, 0.25]]);
      const l = d.distinct(3, 1, 18).map((v) => v / 20);
      const j = p.map((v, i) => v * l[i]);
      const all = sum(j);
      const names = ["Flu", "Cold", "Allergy"];
      return {
        ask: "A patient has a fever. How likely is each cause?",
        grids: [
          { head: ["", "P(cause)", "P(fever given cause)", "Product", "P(cause given fever)"], rows: names.map((n, i) => ({ name: n, cells: [fix(p[i]), fix(l[i]), num(j[i], 4), num(j[i] / all, 3)], why: `${fix(j[i])} ÷ ${fix(all)}.` })) },
          { rows: [{ name: "P(fever)", cells: [num(all, 4)], why: "The products added up." }, { name: "Most likely cause", cells: [choose(names[j.indexOf(Math.max(...j))], names)] }] },
        ],
      };
    },
  },
  {
    id: "ai-cf",
    unit: 4,
    title: "Certainty factors",
    rule: "AND takes the smallest certainty, OR the largest. A rule gives that times its own factor. Two rules for the same thing combine as x + y × (1 − x).",
    make(d) {
      const [a, b, c, e] = d.distinct(4, 3, 9).map((v) => v / 10);
      const [r1, r2] = d.distinct(2, 5, 9).map((v) => v / 10);
      const x = Math.min(a, b) * r1;
      const y = Math.max(c, e) * r2;
      return {
        ask: `Rule 1: if A and B then H (${r1}). Rule 2: if C or D then H (${r2}). The certainties are A ${a}, B ${b}, C ${c}, D ${e}. How certain is H?`,
        grids: [
          {
            head: ["", "Certainty"],
            rows: [
              { name: "A and B", cells: [num(Math.min(a, b), 2)] },
              { name: "H from rule 1", cells: [num(x, 3)], why: `${Math.min(a, b)} × ${r1}.` },
              { name: "C or D", cells: [num(Math.max(c, e), 2)] },
              { name: "H from rule 2", cells: [num(y, 3)], why: `${Math.max(c, e)} × ${r2}.` },
              { name: "H from both", cells: [num(x + y * (1 - x), 3)], why: `${fix(x)} + ${fix(y)} × (1 − ${fix(x)}).` },
            ],
          },
        ],
      };
    },
  },
];
