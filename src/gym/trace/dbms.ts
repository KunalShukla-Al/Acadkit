import { choose, Dice, list, num, range, set, word, yes, type Ask, type Drill, type Row } from "./kit";

type Fd = [string, string];
const show = ([a, b]: Fd) => `${a} → ${b}`;
const letters = (s: Iterable<string>) => [...new Set(s)].sort().join("");
const has = (all: string, part: string) => [...part].every((c) => all.includes(c));
export function closure(of: string, fds: Fd[]): string {
  let now = letters(of);
  for (let was = ""; was !== now; ) {
    was = now;
    for (const [a, b] of fds) if (has(now, a)) now = letters(now + b);
  }
  return now;
}

/** What the attributes reach when each step looks at one part of a split relation. */
function inside(of: string, parts: string[], fds: Fd[]): string {
  let got = of;
  for (let before = ""; before !== got; ) {
    before = got;
    for (const part of parts) got = letters(got + [...closure([...got].filter((c) => part.includes(c)).join(""), fds)].filter((c) => part.includes(c)).join(""));
  }
  return got;
}
const subsets = (s: string) => range(1, 2 ** s.length - 1).map((m) => [...s].filter((_, i) => (m >> i) & 1).join("")).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
export function keysOf(all: string, fds: Fd[]): string[] {
  const keys: string[] = [];
  for (const s of subsets(all)) if (!keys.some((k) => has(s, k)) && closure(s, fds) === all) keys.push(s);
  return keys;
}
const attrs = (s: string): Ask => ({ ...set([...s]), or: [] });
function someFds(d: Dice, all: string, n: number): Fd[] {
  return d.until(() => {
    const fds = range(1, n).map((): Fd => {
      const left = letters(d.shuffle([...all]).slice(0, d.next() < 0.6 ? 1 : 2));
      const right = letters(d.shuffle([...all].filter((c) => !left.includes(c))).slice(0, d.next() < 0.7 ? 1 : 2));
      return [left, right];
    });
    return new Set(fds.map((f) => f[0])).size === n && fds;
  });
}

const NF = ["1NF", "2NF", "3NF", "BCNF"];
/** The highest normal form each dependency allows, and why. */
export function normalForm(all: string, fds: Fd[], keys: string[]): { fd: Fd; superkey: boolean; prime: boolean; nf: number }[] {
  const prime = letters(keys.join(""));
  return fds.map((fd) => {
    const superkey = closure(fd[0], fds) === all;
    const allPrime = has(prime, fd[1]);
    // Part of a key deciding a non-prime attribute breaks 2NF.
    const part = keys.some((k) => k !== fd[0] && has(k, fd[0]));
    return { fd, superkey, prime: allPrime, nf: superkey ? 3 : allPrime ? 2 : part ? 0 : 1 };
  });
}

interface Op {
  t: number;
  w: boolean;
  x: string;
}
const op = (o: Op) => `${o.w ? "W" : "R"}${o.t}(${o.x})`;
export function conflicts(ops: Op[]): [number, number][] {
  const out = new Map<string, [number, number]>();
  for (const [i, a] of ops.entries()) for (const b of ops.slice(i + 1)) if (a.t !== b.t && a.x === b.x && (a.w || b.w)) out.set(`${a.t}${b.t}`, [a.t, b.t]);
  return [...out.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
/** Every order of the nodes that keeps to the edges; none when there is a cycle. */
export function orders(n: number, edges: [number, number][]): number[][] {
  const go = (left: number[]): number[][] => (left.length ? left.filter((v) => !edges.some(([a, b]) => b === v && left.includes(a))).flatMap((v) => go(left.filter((x) => x !== v)).map((r) => [v, ...r])) : [[]]);
  return go(range(1, n));
}

export const DBMS: Drill[] = [
  {
    id: "dbms-closure",
    unit: 4,
    title: "Closure of a set of attributes",
    papers: 1,
    rule: "Start with the attributes themselves. In each round go down the list once, and add the right side of every dependency whose left side you already have. Stop after a round that adds nothing.",
    make(d) {
      const all = "ABCDEF";
      const { fds, of, rounds } = d.until(() => {
        const fds = someFds(d, all, 5);
        const of = letters(d.shuffle([...all]).slice(0, d.int(1, 2)));
        const rounds: string[] = [];
        for (let now = of; ; ) {
          const was = now;
          for (const [a, b] of fds) if (has(now, a)) now = letters(now + b);
          rounds.push(now);
          if (now === was) break;
        }
        return rounds.length >= 3 && { fds, of, rounds };
      });
      const end = rounds[rounds.length - 1];
      return {
        ask: `R(${[...all].join(", ")}) has these dependencies. Find ${of}+.`,
        given: [{ text: fds.map(show).join("\n") }],
        grids: [
          { head: ["", "Attributes held after it"], rows: rounds.map((r, i) => ({ name: `Round ${i + 1}`, cells: [attrs(r)], why: r === (rounds[i - 1] ?? of) ? "Nothing new, so this is the closure." : `Used: ${fds.filter(([a, b]) => has(r, a) && !has(rounds[i - 1] ?? of, b)).map(show).join(", ")}.` })) },
          { rows: [{ name: `${of} is a superkey`, cells: [yes(end === all)], why: end === all ? "Its closure holds every attribute." : `It never reaches ${[...all].filter((c) => !end.includes(c)).join(", ")}.` }] },
        ],
      };
    },
  },
  {
    id: "dbms-keys",
    unit: 4,
    title: "Candidate keys",
    papers: 3,
    rule: "An attribute that is on no right side must be in every key. Add others to it only as needed. Separate the keys with commas.",
    make(d) {
      const all = "ABCDE";
      const { fds, must, keys } = d.until(() => {
        const fds = someFds(d, all, 4);
        const must = [...all].filter((c) => !fds.some((f) => f[1].includes(c))).join("");
        const keys = keysOf(all, fds);
        return must !== "" && keys.length <= 3 && keys[0].length <= 3 && (keys.length > 1 || d.next() < 0.3) && { fds, must, keys };
      });
      const prime = letters(keys.join(""));
      return {
        ask: `R(${[...all].join(", ")}) has these dependencies. Find every candidate key.`,
        given: [{ text: fds.map(show).join("\n") }],
        grids: [
          {
            rows: [
              { name: "On no right side", cells: [attrs(must)], why: "Nothing gives these, so every key needs them." },
              { name: `Closure of ${must}`, cells: [attrs(closure(must, fds))] },
              { name: "Candidate keys", cells: [{ want: keys.join(", "), as: "keys" }], why: keys.length === 1 ? `${keys[0]} reaches everything, and no part of it does.` : `Each of these reaches everything, and no part of it does.` },
              { name: "Prime attributes", cells: [attrs(prime)], why: "The attributes that are in some key." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dbms-nf",
    unit: 4,
    title: "The highest normal form",
    papers: 9,
    rule: "Judge each dependency. If its left side is a superkey it allows BCNF. If not, but its right side is prime, it allows 3NF. If neither, it allows 2NF, or only 1NF when the left side is part of a key. The relation gets the lowest of these.",
    make(d) {
      const all = "ABCDE";
      const { fds, keys, each } = d.until(() => {
        const goal = d.int(0, 3);
        for (let i = 0; i < 400; i++) {
          const fds = someFds(d, all, 3).map(([a, b]): Fd => [a, b]);
          const keys = keysOf(all, fds);
          const each = normalForm(all, fds, keys);
          // Part of a key can also reach a non-prime attribute through two dependencies, which judging them one by one misses.
          const prime = keys.join("");
          const partial = keys.some((k) => subsets(k).some((x) => x !== k && [...closure(x, fds)].some((c) => !prime.includes(c))));
          if (keys.length <= 2 && keys[0].length <= 3 && Math.min(...each.map((e) => e.nf)) === goal && partial === (goal === 0)) return { fds, keys, each };
        }
        return null;
      });
      const low = Math.min(...each.map((e) => e.nf));
      const prime = letters(keys.join(""));
      return {
        ask: `R(${[...all].join(", ")}) has these dependencies, and all its values are single. What is its highest normal form?`,
        given: [{ text: fds.map(show).join("\n") }],
        grids: [
          { rows: [{ name: "Candidate keys", cells: [{ want: keys.join(", "), as: "keys" }] }, { name: "Prime attributes", cells: [attrs(prime)] }] },
          {
            head: ["", "Left is a superkey", "Right is prime", "It allows"],
            rows: each.map((e) => ({
              name: show(e.fd),
              cells: [yes(e.superkey), yes(e.prime), choose(NF[e.nf], NF)],
              why: e.nf === 3 ? undefined : e.nf === 2 ? "Not a superkey, but the right side is in a key." : e.nf === 0 ? `${e.fd[0]} is only part of a key, so this is a partial dependency.` : "A non-prime attribute decides another, so this is a transitive dependency.",
            })),
          },
          { rows: [{ name: "R is in", cells: [choose(NF[low], NF)], why: "The lowest of the three." }] },
        ],
      };
    },
  },
  {
    id: "dbms-lossless",
    unit: 4,
    title: "Lossless decomposition",
    papers: 2,
    rule: "Splitting R into R1 and R2 loses nothing when their common attributes decide all of R1 or all of R2. A dependency is kept when its right side can still be reached from its left by looking inside one part at a time.",
    make(d) {
      const all = "ABCDE";
      const { fds, a, b, both, reach, ok } = d.until(() => {
        const fds = someFds(d, all, 3);
        const both = letters(d.shuffle([...all]).slice(0, d.int(1, 2)));
        const rest = d.shuffle([...all].filter((c) => !both.includes(c)));
        const cut = d.int(1, rest.length - 1);
        const [a, b] = [letters(both + rest.slice(0, cut).join("")), letters(both + rest.slice(cut).join(""))];
        const reach = closure(both, fds);
        const ok = has(reach, a) || has(reach, b);
        return reach !== both && ok === d.next() < 0.6 && { fds, a, b, both, reach, ok };
      });
      return {
        ask: `R(${[...all].join(", ")}) is split into R1(${[...a].join(", ")}) and R2(${[...b].join(", ")}). Is anything lost?`,
        given: [{ text: fds.map(show).join("\n") }],
        grids: [
          {
            rows: [
              { name: "Common attributes", cells: [attrs(both)] },
              { name: "Their closure", cells: [attrs(reach)] },
              { name: "It holds all of R1", cells: [yes(has(reach, a))] },
              { name: "It holds all of R2", cells: [yes(has(reach, b))] },
              { name: "The split is lossless", cells: [yes(ok)], why: ok ? `${both} is a key of ${has(reach, a) ? "R1" : "R2"}, so joining gives back exactly R.` : "The common part is a key of neither, so joining can make rows that were never there." },
            ],
          },
          {
            title: "Kept without a join",
            rows: fds.map((f) => {
              const got = inside(f[0], [a, b], fds);
              const lost = [...f[1]].filter((c) => !got.includes(c)).join("");
              const together = [a, b].findIndex((r) => has(r, f[0] + f[1]));
              return {
                name: show(f),
                cells: [yes(!lost)],
                why: lost ? `Inside the parts ${f[0]} reaches only ${got}, so ${lost} is lost.` : together < 0 ? `No part holds all of it, but inside the parts ${f[0]} still reaches ${got}.` : `R${together + 1} holds all of it.`,
              };
            }),
          },
        ],
      };
    },
  },
  {
    id: "dbms-algebra",
    unit: 2,
    title: "Relational algebra: rows in the result",
    papers: 5,
    rule: "A relation never holds the same row twice. A natural join matches equal B values. An outer join also keeps the rows with no match.",
    make(d) {
      const { r, s, v } = d.until(() => {
        const r = d.shuffle(range(1, 5).flatMap((a) => range(1, 5).map((b) => [a, b]))).slice(0, 5);
        const s = d.shuffle(range(1, 6).flatMap((b) => range(1, 4).map((c) => [b, c]))).slice(0, 4);
        const join = r.flatMap((x) => s.filter((y) => x[1] === y[0]));
        const lone = r.filter((x) => !s.some((y) => y[0] === x[1])).length;
        const loneS = s.filter((y) => !r.some((x) => x[1] === y[0])).length;
        const least = d.int(2, 4);
        const [rb, sb] = [new Set(r.map((x) => x[1])), new Set(s.map((y) => y[0]))];
        const v = { least, pick: r.filter((x) => x[0] >= least).length, pa: new Set(r.map((x) => x[0])).size, cross: 20, join: join.length, left: join.length + lone, full: join.length + lone + loneS, union: new Set([...rb, ...sb]).size, minus: [...rb].filter((x) => !sb.has(x)).length, lone, loneS, rb, sb };
        return join.length >= 2 && lone >= 1 && loneS >= 1 && v.pa < 5 && { r, s, v };
      });
      return {
        ask: "How many rows does each expression give?",
        given: [{ grid: { title: "R", head: ["A", "B"], rows: r.map((x) => ({ cells: x.map(String) })) } }, { grid: { title: "S", head: ["B", "C"], rows: s.map((x) => ({ cells: x.map(String) })) } }],
        grids: [
          {
            head: ["", "Rows"],
            rows: [
              { name: `σ A ≥ ${v.least} (R)`, cells: [num(v.pick)] },
              { name: "π A (R)", cells: [num(v.pa)], why: "Repeated values of A count once." },
              { name: "R × S", cells: [num(20)], why: "5 × 4." },
              { name: "R ⋈ S", cells: [num(v.join)] },
              { name: "R ⟕ S (left outer)", cells: [num(v.left)], why: `${v.lone} ${v.lone === 1 ? "row" : "rows"} of R ${v.lone === 1 ? "has" : "have"} no match and ${v.lone === 1 ? "is" : "are"} kept with a null.` },
              { name: "R ⟗ S (full outer)", cells: [num(v.full)], why: `${v.loneS} more from S.` },
              { name: "π B (R) ∪ π B (S)", cells: [num(v.union)], why: `{${[...new Set([...v.rb, ...v.sb])].sort().join(", ")}}.` },
              { name: "π B (R) − π B (S)", cells: [num(v.minus)], why: v.minus ? `{${[...v.rb].filter((x) => !v.sb.has(x)).sort().join(", ")}}.` : "Nothing is left." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dbms-serial",
    unit: 5,
    title: "Conflict serializability",
    papers: 5,
    rule: "Two operations conflict when they are from different transactions, on the same item, and at least one writes. Draw an edge from the one that comes first. A cycle means the schedule isn't conflict serializable. Write an edge as T1T2.",
    make(d) {
      const { ops, edges, serial } = d.until(() => {
        const ops = range(1, 7).map((): Op => ({ t: d.int(1, 3), w: d.next() < 0.45, x: d.pick(["A", "B"]) }));
        const edges = conflicts(ops);
        const serial = orders(3, edges);
        const right = serial.length ? serial.length === 1 : true;
        return new Set(ops.map((o) => o.t)).size === 3 && ops.every((o, i) => !i || op(o) !== op(ops[i - 1])) && edges.length >= 2 && right && (serial.length > 0) === d.next() < 0.6 && { ops, edges, serial };
      });
      const pairs = [[1, 2], [2, 1], [1, 3], [3, 1], [2, 3], [3, 2]];
      const reason = (a: number, b: number) => {
        for (const [i, x] of ops.entries()) for (const y of ops.slice(i + 1)) if (x.t === a && y.t === b && x.x === y.x && (x.w || y.w)) return `${op(x)} comes before ${op(y)}.`;
        return undefined;
      };
      return {
        ask: `Is this schedule conflict serializable?\n${ops.map(op).join(", ")}`,
        grids: [
          { title: "The precedence graph", head: ["", "Edge"], rows: pairs.map(([a, b]) => ({ name: `T${a} → T${b}`, cells: [yes(edges.some((e) => e[0] === a && e[1] === b))], why: reason(a, b) })) },
          { rows: [{ name: "Conflict serializable", cells: [yes(serial.length > 0)], why: serial.length ? "The graph has no cycle." : "The graph has a cycle." }, { name: "Serial order (none if there isn't one)", cells: [serial.length ? list(serial[0].map((t) => `T${t}`)) : word("none", "-")] }] },
        ],
      };
    },
  },
  {
    id: "dbms-2pl",
    unit: 5,
    title: "Two-phase locking",
    papers: 7,
    rule: "A transaction is two-phase when it takes no lock after its first unlock. It is strict when it also keeps its exclusive (X) locks until it commits, and rigorous when it keeps every lock.",
    make(d) {
      const make = (kind: number) => {
        const [a, b] = d.shuffle(["A", "B"]);
        const [m, n] = [d.pick(["S", "X"]), "X"];
        if (kind === 0) return [`lock-${m}(${a})`, `unlock(${a})`, `lock-${n}(${b})`, `unlock(${b})`, "commit"];
        if (kind === 1) return [`lock-${m}(${a})`, `lock-${n}(${b})`, `unlock(${b})`, `unlock(${a})`, "commit"];
        if (kind === 2) return [`lock-S(${a})`, `lock-${n}(${b})`, `unlock(${a})`, "commit", `unlock(${b})`];
        return [`lock-${m}(${a})`, `lock-${n}(${b})`, "commit", `unlock(${a})`, `unlock(${b})`];
      };
      const kinds = d.shuffle([0, 1, 2, 3]).slice(0, 3);
      const t = kinds.map(make);
      return {
        ask: "Each column is one transaction, from top to bottom. The numbers on the left are its steps.",
        given: [{ grid: { head: ["", "T1", "T2", "T3"], rows: range(0, 4).map((i) => ({ name: String(i + 1), cells: t.map((x) => x[i]) })) } }],
        grids: [
          {
            head: ["", "Step of its last lock", "Step of its first unlock", "Two-phase", "Strict", "Rigorous"],
            rows: t.map((x, i): Row => {
              const last = Math.max(...x.map((s, j) => (s.startsWith("lock") ? j + 1 : 0)));
              const first = x.findIndex((s) => s.startsWith("unlock")) + 1;
              return { name: `T${i + 1}`, cells: [num(last), num(first), yes(kinds[i] > 0), yes(kinds[i] > 1), yes(kinds[i] > 2)], why: ["It locks again after an unlock.", "It lets go of an X lock before the commit.", "Only its S lock goes before the commit.", "Every lock is kept until after the commit."][kinds[i]] };
            }),
          },
        ],
      };
    },
  },
  {
    id: "dbms-stamp",
    unit: 5,
    title: "Timestamp ordering",
    rule: "A read is refused when a younger transaction has already written the item: TS < W-stamp. A write is refused when a younger one has read or written it: TS < R-stamp or TS < W-stamp. A refused transaction rolls back, and its later operations are skipped.",
    make(d) {
      const { ts, ops, rows, back } = d.until(() => {
        const ts = d.shuffle([10, 20, 30]);
        const ops = range(1, 7).map((): Op => ({ t: d.int(1, 3), w: d.next() < 0.5, x: d.pick(["A", "B"]) }));
        const read: Record<string, number> = { A: 0, B: 0 };
        const wrote: Record<string, number> = { A: 0, B: 0 };
        const back = new Set<number>();
        const rows = ops.map((o): Row => {
          const s = ts[o.t - 1];
          const skip = back.has(o.t);
          const bad = !skip && (s < wrote[o.x] || (o.w && s < read[o.x]));
          const why = skip ? `T${o.t} has rolled back.` : bad ? `${s} is less than ${s < wrote[o.x] ? `the W-stamp ${wrote[o.x]}` : `the R-stamp ${read[o.x]}`}.` : undefined;
          if (bad) back.add(o.t);
          else if (!skip) {
            if (o.w) wrote[o.x] = s;
            else read[o.x] = Math.max(read[o.x], s);
          }
          return { name: op(o), cells: [choose(skip ? "skipped" : bad ? "rolls back" : "runs", ["runs", "rolls back", "skipped"]), num(read[o.x]), num(wrote[o.x])], why };
        });
        return new Set(ops.map((o) => o.t)).size === 3 && ops.every((o, i) => !i || op(o) !== op(ops[i - 1])) && back.size >= 1 && back.size <= 2 && { ts, ops, rows, back };
      });
      return {
        ask: `TS(T1) = ${ts[0]}, TS(T2) = ${ts[1]}, TS(T3) = ${ts[2]}. Every stamp starts at 0. Run ${ops.map(op).join(", ")}.`,
        grids: [{ head: ["", "What happens", "R-stamp of the item after", "W-stamp of the item after"], rows }, { rows: [{ name: "Rolled back", cells: [set([...back].sort().map((t) => `T${t}`))] }] }],
      };
    },
  },
  {
    id: "dbms-deadlock",
    unit: 5,
    title: "Deadlock: the wait-for graph",
    papers: 3,
    rule: "Shared locks (S) go together. An exclusive lock (X) goes with nothing. A transaction that can't have its lock waits for whoever holds the item. A cycle of waits is a deadlock.",
    make(d) {
      const { rows, waits, ring } = d.until(() => {
        const asks = d.shuffle(range(1, 3).flatMap((t) => d.shuffle(["A", "B", "C"]).slice(0, 2).map((x) => ({ t, x, m: d.next() < 0.65 ? "X" : "S" }))));
        const held: { t: number; x: string; m: string }[] = [];
        const stuck = new Set<number>();
        const waits: [number, number][] = [];
        const rows: Row[] = [];
        for (const a of asks) {
          if (stuck.has(a.t)) return null;
          const by = held.filter((h) => h.x === a.x && h.t !== a.t && (h.m === "X" || a.m === "X"));
          if (by.length) {
            stuck.add(a.t);
            for (const h of by) waits.push([a.t, h.t]);
          } else held.push(a);
          rows.push({ name: `T${a.t} asks lock-${a.m}(${a.x})`, cells: [by.length ? set(by.map((h) => `T${h.t}`)) : word("granted", "none", "-", "yes")], why: by.length ? `${by.map((h) => `T${h.t} holds ${h.m} on ${h.x}`).join(", and ")}.` : undefined });
        }
        const ring = orders(3, waits).length === 0;
        return waits.length >= 2 && ring === d.next() < 0.65 && { rows, waits, ring };
      });
      const inRing = ring ? [1, 2, 3].filter((v) => reach(v, v, waits)) : [];
      return {
        ask: "No lock is given back while these requests come in. For each one, write granted, or whom it waits for.",
        grids: [
          { head: ["", "Granted, or waits for"], rows },
          { rows: [{ name: "Deadlock", cells: [yes(ring)], why: `Waits: ${waits.map(([a, b]) => `T${a} → T${b}`).join(", ")}.` }, { name: "Transactions in it", cells: [set(inRing.map((t) => `T${t}`))], why: ring ? "Rolling back one of them breaks the cycle." : `T${range(1, 3).find((t) => !waits.some((w) => w[0] === t))} can finish, and the others follow.` }] },
        ],
      };
    },
  },
  {
    id: "dbms-log",
    unit: 5,
    title: "Recovery from the log",
    papers: 5,
    rule: "Everything committed before the checkpoint is safe on disk, so leave it. After the crash, redo what committed after the checkpoint with the new values, and undo what never committed with the old values.",
    make(d) {
      const items = ["A", "B", "C", "D"];
      const at = items.map(() => d.int(1, 9) * 10);
      const to = at.map((v) => d.until(() => { const n = d.int(1, 9) * 10 + 5; return n !== v && n; }));
      // One done before the checkpoint, the rest open across it or started after.
      const who = d.shuffle([1, 2, 3, 4]);
      const [safe, redo, undo, last] = who;
      const lastDone = d.next() < 0.5;
      const w = (t: number) => `<T${t}, ${items[t - 1]}, ${at[t - 1]}, ${to[t - 1]}>`;
      const log = [`<T${safe} start>`, w(safe), `<T${undo} start>`, w(undo), `<T${safe} commit>`, `<T${redo} start>`, `<checkpoint {${[undo, redo].sort().map((t) => `T${t}`).join(", ")}}>`, w(redo), `<T${last} start>`, `<T${redo} commit>`, w(last), ...(lastDone ? [`<T${last} commit>`] : []), "crash"];
      const does = (t: number) => (t === safe ? 0 : t === redo || (t === last && lastDone) ? 1 : 2);
      const names = ["leave", "redo", "undo"];
      return {
        ask: "The system crashes at the end of this log. An entry <T, X, old, new> is a write.",
        given: [{ text: log.join("\n") }],
        grids: [
          {
            head: ["", "Do what", "Its item afterwards"],
            rows: range(1, 4).map((t) => ({ name: `T${t} (item ${items[t - 1]})`, cells: [choose(names[does(t)], names), num(does(t) === 2 ? at[t - 1] : to[t - 1])], why: ["It committed before the checkpoint.", "It committed after the checkpoint, so its write may not be on disk.", "It never committed."][does(t)] })),
          },
        ],
      };
    },
  },
];

/** Whether `to` can be reached from `from` in one step or more. */
function reach(from: number, to: number, edges: [number, number][], seen: number[] = []): boolean {
  return edges.some(([a, b]) => a === from && (b === to || (!seen.includes(b) && reach(b, to, edges, [...seen, b]))));
}
