import { choose, Dice, fix, list, num, range, sum, yes, type Drill } from "./kit";

/** The area under the normal curve from 0 to z. */
export function area(z: number): number {
  const x = Math.abs(z);
  let term = x;
  let all = x;
  for (let k = 1; k < 120; k++) {
    term *= (x * x) / (2 * k + 1);
    all += term;
  }
  return (all * Math.exp((-x * x) / 2)) / Math.sqrt(2 * Math.PI);
}
const four = (v: number) => v.toFixed(4);
const mean = (a: number[]) => sum(a) / a.length;
/** The sum of squared distances from the mean. */
const spread = (a: number[]) => sum(a.map((v) => (v - mean(a)) ** 2));
const choice = (n: number, k: number) => range(1, k).reduce((v, i) => (v * (n - i + 1)) / i, 1);
const fact = (n: number) => range(1, n).reduce((a, b) => a * b, 1);

// 5% values from the tables, by degrees of freedom.
const T5 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12];
const CHI5 = [3.841, 5.991, 7.815, 9.488, 11.07, 12.592, 14.067, 15.507, 16.919];
const F5: Record<number, number[]> = {
  2: [199.5, 19, 9.55, 6.94, 5.79, 5.14, 4.74, 4.46, 4.26, 4.1, 3.98, 3.89, 3.81, 3.74, 3.68],
  3: [215.71, 19.16, 9.28, 6.59, 5.41, 4.76, 4.35, 4.07, 3.86, 3.71, 3.59, 3.49, 3.41, 3.34, 3.29],
  4: [224.58, 19.25, 9.12, 6.39, 5.19, 4.53, 4.12, 3.84, 3.63, 3.48, 3.36, 3.26, 3.18, 3.11, 3.06],
  5: [230.16, 19.3, 9.01, 6.26, 5.05, 4.39, 3.97, 3.69, 3.48, 3.33, 3.2, 3.11, 3.03, 2.96, 2.9],
  6: [233.99, 19.33, 8.94, 6.16, 4.95, 4.28, 3.87, 3.58, 3.37, 3.22, 3.09, 3, 2.92, 2.85, 2.79],
};
const verdict = (reject: boolean, no = "reject H0", ok = "accept H0") => choose(reject ? no : ok, [ok, no]);
const against = (v: number, name: string, limit: number) => `${name} is ${fix(v, 3)}, ${v > limit ? "more" : "not more"} than ${limit}.`;
const cells = (a: (number | string)[]) => a.map(String);
/** Six areas to look up, with the ones that are needed among them. */
function table(d: Dice, zs: number[]) {
  const need = [...new Set(zs.map((z) => Math.abs(z).toFixed(2)))];
  const more = d.shuffle(range(20, 240)).map((v) => (v / 100).toFixed(2)).filter((z) => !need.includes(z)).slice(0, Math.max(0, 6 - need.length));
  const all = [...need, ...more].sort();
  return { grid: { title: "Area from 0 to z", head: ["z", ...all], rows: [{ name: "Area", cells: all.map((z) => four(area(Number(z)))) }] } };
}

export const PS: Drill[] = [
  {
    id: "ps-pmf",
    unit: 1,
    title: "Discrete random variable",
    papers: 23,
    rule: "All the probabilities add to 1. E(X) = Σ x P(x), and the variance is E(X²) − E(X)².",
    make(d) {
      const c = d.until(() => {
        const t = d.ints(6, 1, 6);
        return new Set(t).size >= 4 && t;
      });
      const all = sum(c);
      const p = c.map((v) => v / all);
      const m = sum(p.map((v, x) => v * x));
      const s = sum(p.map((v, x) => v * x * x));
      const from = d.int(3, 4);
      return {
        ask: "Find k, the mean and the variance.",
        given: [{ grid: { head: ["x", ...range(0, 5).map(String)], rows: [{ name: "P(x)", cells: c.map((v) => (v === 1 ? "k" : `${v}k`)) }] } }],
        grids: [
          {
            head: ["", ""],
            rows: [
              { name: "k", cells: [num(1 / all, 4)], why: `${all}k = 1, so k = 1/${all}.` },
              { name: "E(X)", cells: [num(m, 3)], why: `${sum(c.map((v, x) => v * x))}k.` },
              { name: "E(X²)", cells: [num(s, 3)], why: `${sum(c.map((v, x) => v * x * x))}k.` },
              { name: "Variance", cells: [{ ...num(s - m * m, 3), near: 0.02 }], why: `${fix(s, 3)} − ${fix(m, 3)}².` },
              { name: `P(X ≥ ${from})`, cells: [num(sum(p.slice(from)), 4)], why: `${sum(c.slice(from))}k.` },
              { name: `P(1 < X < ${from + 1})`, cells: [num(sum(p.slice(2, from + 1)), 4)], why: `Only x = ${range(2, from).join(", ")} count.` },
            ],
          },
        ],
      };
    },
  },
  {
    id: "ps-pdf",
    unit: 1,
    title: "Continuous random variable",
    papers: 7,
    rule: "The area under f(x) is 1. E(X) = ∫ x f(x) dx, E(X²) = ∫ x² f(x) dx, and the variance is E(X²) − E(X)².",
    make(d) {
      const a = d.int(2, 6);
      const n = d.int(0, 2);
      const c = d.int(1, a - 1);
      const t = c / a;
      const [text, k, m, s, under] = (
        [
          ["kx", 2 / a ** 2, (2 * a) / 3, a ** 2 / 2, t ** 2],
          ["kx²", 3 / a ** 3, (3 * a) / 4, (3 * a ** 2) / 5, t ** 3],
          [`kx(${a} − x)`, 6 / a ** 3, a / 2, (3 * a ** 2) / 10, 3 * t ** 2 - 2 * t ** 3],
        ] as [string, number, number, number, number][]
      )[n];
      const area1 = [`k × ${a}²/2 = 1`, `k × ${a}³/3 = 1`, `k × ${a}³/6 = 1`][n];
      return {
        ask: `f(x) = ${text} for 0 < x < ${a}, and 0 elsewhere.`,
        grids: [
          {
            head: ["", ""],
            rows: [
              { name: "k", cells: [num(k, 4)], why: `${area1}.` },
              { name: "E(X)", cells: [num(m, 3)] },
              { name: "E(X²)", cells: [num(s, 3)] },
              { name: "Variance", cells: [{ ...num(s - m * m, 3), near: 0.01 }], why: `${fix(s, 3)} − ${fix(m, 3)}².` },
              { name: `P(X < ${c})`, cells: [num(under, 4)], why: `The integral of f(x) from 0 to ${c}.` },
              { name: `P(X > ${c})`, cells: [num(1 - under, 4)] },
            ],
          },
        ],
      };
    },
  },
  {
    id: "ps-bayes",
    unit: 1,
    title: "Bayes' theorem: three machines",
    papers: 13,
    rule: "Multiply each machine's share by its rate of defects. Divide each product by their total.",
    make(d) {
      const share = d.pick([[25, 35, 40], [50, 30, 20], [45, 30, 25], [20, 30, 50], [40, 35, 25]]);
      const bad = d.distinct(3, 1, 8);
      const j = share.map((v, i) => (v * bad[i]) / 10000);
      const all = sum(j);
      const names = ["A", "B", "C"];
      return {
        ask: `Machines A, B and C make ${share.join("%, ")}% of the bolts, and ${bad.join("%, ")}% of theirs are defective. A bolt picked at random is defective. Which machine made it?`,
        grids: [
          { head: ["Machine", "P(machine)", "P(defective given machine)", "Product", "P(machine given defective)"], rows: names.map((n, i) => ({ name: n, cells: [num(share[i] / 100, 2), num(bad[i] / 100, 2), num(j[i], 4), num(j[i] / all, 4)], why: `${fix(j[i])} ÷ ${fix(all)}.` })) },
          { rows: [{ name: "P(defective)", cells: [num(all, 4)], why: "The products added up." }] },
        ],
      };
    },
  },
  {
    id: "ps-binom",
    unit: 2,
    title: "Binomial from its mean and variance",
    papers: 20,
    rule: "Mean = np and variance = npq, so q is the variance divided by the mean. P(X = x) = nCx pˣ qⁿ⁻ˣ.",
    make(d) {
      const [p, n] = d.pick([[0.5, 6], [0.5, 8], [0.25, 8], [0.2, 10], [0.4, 5], [0.6, 5], [0.75, 8], [0.4, 10], [0.2, 5], [0.5, 10], [0.5, 4], [0.3, 10], [0.6, 10], [0.25, 4], [0.8, 5], [0.1, 10], [0.7, 10]] as [number, number][]);
      const q = 1 - p;
      const at = (x: number) => choice(n, x) * p ** x * q ** (n - x);
      const x = d.int(1, 3);
      return {
        ask: `A binomial distribution has mean ${fix(n * p)} and variance ${fix(n * p * q)}.`,
        grids: [
          {
            head: ["", ""],
            rows: [
              { name: "q", cells: [num(q, 3)], why: `${fix(n * p * q)} ÷ ${fix(n * p)}.` },
              { name: "p", cells: [num(p, 3)] },
              { name: "n", cells: [num(n)], why: `${fix(n * p)} ÷ ${fix(p)}.` },
              { name: "P(X = 0)", cells: [num(at(0), 4)], why: `${fix(q)}^${n}.` },
              { name: `P(X = ${x})`, cells: [num(at(x), 4)], why: `${choice(n, x)} × ${fix(p)}^${x} × ${fix(q)}^${n - x}.` },
              { name: "P(X ≥ 1)", cells: [num(1 - at(0), 4)], why: "1 − P(X = 0)." },
              { name: "P(X ≤ 1)", cells: [num(at(0) + at(1), 4)], why: "P(X = 0) + P(X = 1)." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "ps-poisson",
    unit: 2,
    title: "Fitting a Poisson distribution",
    papers: 16,
    rule: "The mean λ is Σ f x / N. P(0) = e^−λ, each next P(x) is the last one × λ / x, and the expected frequency is N × P(x), to the nearest whole number.",
    make(d) {
      const { f, n, m, want } = d.until(() => {
        const about = d.int(5, 14) / 10;
        const size = d.pick([100, 200, 400]);
        const f = range(0, 4).map((x) => Math.max(1, Math.round((size * Math.exp(-about) * about ** x) / fact(x) + d.int(-4, 4))));
        const n = sum(f);
        const m = sum(f.map((v, x) => v * x)) / n;
        const want = range(0, 4).map((x) => (n * Math.exp(-m) * m ** x) / fact(x));
        // Far enough from a half that rounding λ or e^−λ can't change the answer.
        return want.every((v) => Math.abs((v % 1) - 0.5) > 0.15) && { f, n, m, want };
      });
      return {
        ask: "Fit a Poisson distribution to this data.",
        given: [{ grid: { head: ["x", ...range(0, 4).map(String)], rows: [{ name: "f", cells: cells(f) }] } }],
        grids: [
          { rows: [{ name: "N", cells: [num(n)] }, { name: "Σ f x", cells: [num(sum(f.map((v, x) => v * x)))] }, { name: "λ", cells: [num(m, 3)] }, { name: "e^−λ", cells: [num(Math.exp(-m), 4)] }] },
          { head: ["x", "P(x)", "Expected frequency"], rows: want.map((v, x) => ({ name: String(x), cells: [num(v / n, 4), num(Math.round(v))] })) },
        ],
      };
    },
  },
  {
    id: "ps-geom",
    unit: 2,
    title: "Geometric distribution",
    papers: 1,
    rule: "P(X = x) = qˣ⁻¹ p, where X is the try on which it first succeeds. The mean is 1/p and the variance q/p².",
    make(d) {
      const p = d.pick([0.2, 0.25, 0.4, 0.5, 0.6, 0.8]);
      const q = 1 - p;
      const [x, k] = [d.int(3, 5), d.int(2, 4)];
      return {
        ask: `A shooter hits the target with probability ${p} each time, and stops at the first hit.`,
        grids: [
          {
            head: ["", ""],
            rows: [
              { name: `P(first hit on shot ${x})`, cells: [num(q ** (x - 1) * p, 4)], why: `${fix(q)}^${x - 1} × ${p}.` },
              { name: `P(more than ${k} shots needed)`, cells: [num(q ** k, 4)], why: `The first ${k} all miss.` },
              { name: "Mean number of shots", cells: [num(1 / p, 2)] },
              { name: "Variance", cells: [num(q / p ** 2, 2)] },
              { name: `P(more than ${k + 2} needed, given more than ${k} were)`, cells: [num(q ** 2, 4)], why: "It has no memory, so this is just P(more than 2)." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "ps-expo",
    unit: 2,
    title: "Uniform and exponential",
    papers: 7,
    rule: "Exponential: λ = 1 ÷ mean and P(X > x) = e^−λx, with no memory. Uniform on (a, b): a probability is a length divided by b − a, and the variance is (b − a)²/12.",
    make(d) {
      const m = d.pick([2, 4, 5, 8, 10]);
      const [x, y] = [d.int(1, m), d.int(1, m)];
      const gap = d.pick([10, 15, 20, 30]);
      const w = d.int(3, gap - 4);
      return {
        ask: `A call lasts ${m} minutes on average, exponentially. Buses leave every ${gap} minutes, and a person arrives at any moment of the ${gap} equally likely.`,
        grids: [
          {
            title: "The call",
            rows: [
              { name: "λ", cells: [num(1 / m, 3)] },
              { name: `P(longer than ${x} min)`, cells: [num(Math.exp(-x / m), 4)], why: `e^−${fix(x / m)}.` },
              { name: `P(shorter than ${x} min)`, cells: [num(1 - Math.exp(-x / m), 4)] },
              { name: `P(longer than ${x + y}, given longer than ${x})`, cells: [num(Math.exp(-y / m), 4)], why: `No memory: the same as P(longer than ${y}).` },
            ],
          },
          {
            title: "The wait for the bus",
            rows: [
              { name: `P(less than ${w} min)`, cells: [num(w / gap, 4)] },
              { name: "Mean wait (min)", cells: [num(gap / 2, 2)] },
              { name: "Variance", cells: [num(gap ** 2 / 12, 2)] },
            ],
          },
        ],
      };
    },
  },
  {
    id: "ps-normal",
    unit: 2,
    title: "Normal: three probabilities",
    papers: 27,
    rule: "z = (x − μ) ÷ σ. Areas on the two sides of 0 add up. On the same side, take the smaller from the larger. A tail is 0.5 minus its area.",
    make(d) {
      const { mu, s, a, b, c } = d.until(() => {
        const mu = d.int(6, 40) * 5;
        const s = d.pick([4, 5, 8, 10, 20, 25]);
        const [a, b, c] = [mu - d.int(1, 9) * (s / 5), mu + d.int(3, 10) * (s / 5), mu + d.int(4, 11) * (s / 5)];
        return b !== c && [a, b, c].every((v) => Number.isInteger(v)) && { mu, s, a, b, c };
      });
      const n = d.pick([500, 1000, 2000]);
      const z = [a, b, c].map((v) => (v - mu) / s);
      const p = z.map((v) => Number(four(area(v))));
      return {
        ask: `${n} bulbs last ${mu} hours on average with a standard deviation of ${s}, normally distributed.`,
        given: [table(d, z)],
        grids: [
          { head: ["", "z", "Area from 0 to z"], rows: [a, b, c].map((v, i) => ({ name: `x = ${v}`, cells: [num(z[i], 2), num(p[i], 4)] })) },
          {
            head: ["", "Probability", "Bulbs"],
            rows: [
              { name: `Between ${a} and ${b}`, cells: [num(p[0] + p[1], 4), { ...num(n * (p[0] + p[1])), near: 1 }], why: "One is below the mean and one above, so the areas add." },
              { name: `More than ${c}`, cells: [num(0.5 - p[2], 4), { ...num(n * (0.5 - p[2])), near: 1 }], why: `0.5 − ${four(p[2])}.` },
              { name: `Less than ${a}`, cells: [num(0.5 - p[0], 4), { ...num(n * (0.5 - p[0])), near: 1 }], why: `0.5 − ${four(p[0])}.` },
            ],
          },
        ],
      };
    },
  },
  {
    id: "ps-normfind",
    unit: 2,
    title: "Normal: μ and σ from two percentages",
    papers: 9,
    rule: "Turn each percentage into an area from 0, and the area into z. Below the mean z is negative. Then solve x = μ + zσ for the two x.",
    make(d) {
      const z1 = -d.pick([0.5, 0.52, 0.67, 0.84, 1.04, 1.28, 1.41, 1.48]);
      const z2 = d.pick([0.25, 0.39, 0.74, 0.92, 1.13, 1.23, 1.4, 1.64]);
      const [low, high] = [d.int(6, 9) * 5, d.int(11, 15) * 5];
      const s = (high - low) / (z2 - z1);
      const [under, over] = [0.5 - area(z1), 0.5 - area(z2)];
      return {
        ask: `In a normal distribution ${fix(under * 100, 2)}% of the values are under ${low} and ${fix(over * 100, 2)}% are over ${high}.`,
        given: [table(d, [z1, z2])],
        grids: [
          { head: ["", "Area from 0", "z"], rows: [{ name: `x = ${low}`, cells: [num(area(z1), 4), num(z1, 2)], why: `0.5 − ${four(under)}, on the left of the mean.` }, { name: `x = ${high}`, cells: [num(area(z2), 4), num(z2, 2)], why: `0.5 − ${four(over)}, on the right.` }] },
          { rows: [{ name: "σ", cells: [num(s, 2)], why: `(${high} − ${low}) ÷ (${z2} + ${-z1}).` }, { name: "μ", cells: [num(low - z1 * s, 2)], why: `${low} + ${-z1} × σ.` }] },
        ],
      };
    },
  },
  {
    id: "ps-z",
    unit: 3,
    title: "Large samples: one mean, one proportion",
    papers: 10,
    rule: "z = (x̄ − μ) ÷ (σ/√n) for a mean, and z = (p − P) ÷ √(PQ/n) for a proportion. At 5%, two-tailed, reject H0 when |z| is more than 1.96.",
    make(d) {
      const { mu, x, s, n, k, m, P, z, zp } = d.until(() => {
        const mu = d.int(20, 80);
        const n = d.pick([64, 100, 144, 225, 400]);
        const s = d.int(4, 12);
        const x = mu + (d.next() < 0.5 ? -1 : 1) * (d.int(5, 25) / 10);
        const z = (x - mu) / (s / Math.sqrt(n));
        const m = d.pick([200, 400, 500, 600, 1000]);
        const P = d.pick([0.5, 0.5, 0.1, 0.05, 0.2]);
        const k = Math.round(m * P * (1 + d.int(-15, 30) / 100));
        const zp = (k / m - P) / Math.sqrt((P * (1 - P)) / m);
        return [z, zp].every((v) => Math.abs(v) > 0.4 && Math.abs(v) < 5 && Math.abs(Math.abs(v) - 1.96) > 0.1) && { mu, x, s, n, k, m, P, z, zp };
      });
      const se = s / Math.sqrt(n);
      const sp = Math.sqrt((P * (1 - P)) / m);
      return {
        ask: `(1) A sample of ${n} has mean ${fix(x)}. Could the population mean be ${mu}, with σ = ${s}? (2) ${k} of ${m} items are of one kind. Could their share be ${P * 100}%?`,
        grids: [
          { title: "The mean", rows: [{ name: "Standard error", cells: [num(se, 3)], why: `${s} ÷ √${n}.` }, { name: "|z|", cells: [num(Math.abs(z), 2)] }, { name: "At 5%", cells: [verdict(Math.abs(z) > 1.96)], why: against(Math.abs(z), "|z|", 1.96) }] },
          { title: "The proportion", rows: [{ name: "p", cells: [num(k / m, 4)] }, { name: "Standard error", cells: [num(sp, 4)], why: `√(${P} × ${fix(1 - P)} ÷ ${m}).` }, { name: "|z|", cells: [num(Math.abs(zp), 2)] }, { name: "At 5%", cells: [verdict(Math.abs(zp) > 1.96)], why: against(Math.abs(zp), "|z|", 1.96) }] },
        ],
      };
    },
  },
  {
    id: "ps-z2",
    unit: 3,
    title: "Large samples: two proportions",
    papers: 8,
    rule: "P = (x1 + x2) ÷ (n1 + n2) and z = (p1 − p2) ÷ √(PQ(1/n1 + 1/n2)). At 5%, two-tailed, reject H0 when |z| is more than 1.96.",
    make(d) {
      const v = d.until(() => {
        const [n1, n2] = [d.pick([400, 500, 600, 800, 1000]), d.pick([400, 500, 600, 900, 1200])];
        const p = d.int(20, 70) / 100;
        const [x1, x2] = [Math.round(n1 * p), Math.round(n2 * (p + d.int(-9, 9) / 100))];
        const P = (x1 + x2) / (n1 + n2);
        const se = Math.sqrt(P * (1 - P) * (1 / n1 + 1 / n2));
        const z = Math.abs(x1 / n1 - x2 / n2) / se;
        return z > 0.4 && z < 5 && Math.abs(z - 1.96) > 0.12 && { n1, n2, x1, x2, P, se, z };
      });
      return {
        ask: `${v.x1} of ${v.n1} people in one city and ${v.x2} of ${v.n2} in another drink tea. Do the cities differ?`,
        grids: [
          {
            head: ["", ""],
            rows: [
              { name: "p1", cells: [num(v.x1 / v.n1, 4)] },
              { name: "p2", cells: [num(v.x2 / v.n2, 4)] },
              { name: "P", cells: [num(v.P, 4)], why: `${v.x1 + v.x2} ÷ ${v.n1 + v.n2}.` },
              { name: "Standard error", cells: [num(v.se, 4)] },
              { name: "|z|", cells: [{ ...num(v.z, 2), near: 0.06 }] },
              { name: "H0: the shares are equal", cells: [verdict(v.z > 1.96)], why: against(v.z, "|z|", 1.96) },
            ],
          },
        ],
      };
    },
  },
  {
    id: "ps-tpair",
    unit: 3,
    title: "Paired t-test",
    papers: 14,
    rule: "Take d = after − before for each person. t = d̄ ÷ √(Σ(d − d̄)² ÷ (n(n − 1))), with n − 1 degrees of freedom.",
    make(d) {
      const { before, diff, t } = d.until(() => {
        const n = d.pick([6, 8]);
        const before = d.ints(n, 60, 95);
        const diff = d.ints(n, -4, 9);
        const t = Math.abs(mean(diff)) / Math.sqrt(spread(diff) / (n * (n - 1)));
        return Number.isInteger(mean(diff) * 2) && mean(diff) > 0 && Math.abs(t - T5[n - 2]) > 0.15 && t < 7 && { before, diff, t };
      });
      const n = before.length;
      return {
        ask: `${n} students took a test before and after coaching. Did the coaching change the marks?`,
        given: [{ grid: { head: ["Student", ...range(1, n).map(String)], rows: [{ name: "Before", cells: cells(before) }, { name: "After", cells: cells(before.map((v, i) => v + diff[i])) }] } }, { text: `t at 5% for ${n - 1} degrees of freedom is ${T5[n - 2]}.` }],
        grids: [
          { rows: [{ name: "d for each student", cells: [list(diff)] }, { name: "d̄", cells: [num(mean(diff), 2)] }, { name: "Σ(d − d̄)²", cells: [num(spread(diff), 2)] }, { name: "Degrees of freedom", cells: [num(n - 1)] }, { name: "t", cells: [{ ...num(t, 3), near: 0.02 }], why: `${fix(mean(diff))} ÷ √(${fix(spread(diff), 2)} ÷ ${n * (n - 1)}).` }, { name: "H0: no change", cells: [verdict(t > T5[n - 2])], why: against(t, "t", T5[n - 2]) }] },
        ],
      };
    },
  },
  {
    id: "ps-ft",
    unit: 3,
    title: "F-test, then t-test, on two samples",
    papers: 10,
    rule: "First compare the variances S² = Σ(x − x̄)² ÷ (n − 1), the larger on top. Then S² pooled = (both sums of squares) ÷ (n1 + n2 − 2), and t = |x̄ − ȳ| ÷ √(S²(1/n1 + 1/n2)).",
    make(d) {
      const { a, b, f, fl, t, s, df } = d.until(() => {
        const base = d.int(18, 40);
        const a = d.ints(5, base, base + 9);
        const b = d.ints(6, base - 3, base + 9);
        if (!Number.isInteger(mean(a)) || !Number.isInteger(mean(b)) || mean(a) === mean(b) || spread(a) < 8 || spread(b) < 8) return null;
        const [va, vb] = [spread(a) / 4, spread(b) / 5];
        const f = Math.max(va, vb) / Math.min(va, vb);
        const df = va > vb ? [4, 5] : [5, 4];
        const fl = F5[df[0]][df[1] - 1];
        const s = (spread(a) + spread(b)) / 9;
        const t = Math.abs(mean(a) - mean(b)) / Math.sqrt(s * (1 / 5 + 1 / 6));
        return f > 1.05 && f < fl - 0.2 && Math.abs(t - T5[8]) > 0.12 && { a, b, f, fl, t, s, df };
      });
      return {
        ask: `Could these two samples come from the same normal population?\nA: ${a.join(", ")}\nB: ${b.join(", ")}`,
        given: [{ text: `At 5%: F(${df.join(", ")}) = ${fl}, and t for 9 degrees of freedom = ${T5[8]}.` }],
        grids: [
          { head: ["", "Mean", "Σ(x − x̄)²", "S²"], rows: [{ name: "A", cells: [num(mean(a), 2), num(spread(a), 2), num(spread(a) / 4, 2)] }, { name: "B", cells: [num(mean(b), 2), num(spread(b), 2), num(spread(b) / 5, 2)] }] },
          { rows: [{ name: "F", cells: [num(f, 2)] }, { name: "H0: equal variances", cells: [verdict(f > fl)], why: against(f, "F", fl) }, { name: "Pooled S²", cells: [num(s, 2)], why: `${fix(spread(a) + spread(b), 2)} ÷ 9.` }, { name: "t", cells: [{ ...num(t, 3), near: 0.02 }] }, { name: "H0: equal means", cells: [verdict(t > T5[8])], why: against(t, "t", T5[8]) }] },
        ],
      };
    },
  },
  {
    id: "ps-chifit",
    unit: 3,
    title: "χ² test: goodness of fit",
    papers: 9,
    rule: "Share the total in the expected ratio. χ² is the sum of (O − E)² ÷ E, with one degree of freedom less than the number of classes.",
    make(d) {
      const { ratio, o, e, chi } = d.until(() => {
        const ratio = d.pick([[9, 3, 3, 1], [1, 1, 1, 1], [1, 1, 1, 1, 1, 1], [4, 3, 2, 1]]);
        const e = ratio.map((r) => r * (sum(ratio) >= 10 ? 20 : 25));
        const o = e.map((v) => v + d.int(-9, 9));
        o[0] += sum(e) - sum(o);
        const chi = sum(o.map((v, i) => (v - e[i]) ** 2 / e[i]));
        return o.every((v) => v > 4) && Math.abs(chi - CHI5[ratio.length - 2]) > 0.4 && chi > 0.5 && chi < 30 && { ratio, o, e, chi };
      });
      const df = ratio.length - 1;
      return {
        ask: `The theory says the classes are in the ratio ${ratio.join(" : ")}. The counts are ${o.join(", ")}. Do they fit?`,
        given: [{ text: `χ² at 5% for ${df} degrees of freedom is ${CHI5[df - 1]}.` }],
        grids: [
          { head: ["", "O", "E", "(O − E)² ÷ E"], rows: o.map((v, i) => ({ name: `Class ${i + 1}`, cells: [String(v), num(e[i], 2), num((v - e[i]) ** 2 / e[i], 3)] })) },
          { rows: [{ name: "χ²", cells: [{ ...num(chi, 3), near: 0.03 }] }, { name: "Degrees of freedom", cells: [num(df)] }, { name: "H0: the ratio holds", cells: [verdict(chi > CHI5[df - 1])], why: against(chi, "χ²", CHI5[df - 1]) }] },
        ],
      };
    },
  },
  {
    id: "ps-chiind",
    unit: 3,
    title: "χ² test: are two things independent?",
    papers: 12,
    rule: "Each expected count is its row total × its column total ÷ the grand total. χ² is the sum of (O − E)² ÷ E, with (rows − 1)(columns − 1) degrees of freedom.",
    make(d) {
      const { o, rt, ct, n, e, chi } = d.until(() => {
        const o = [d.ints(2, 2, 18).map((v) => v * 5), d.ints(2, 2, 18).map((v) => v * 5)];
        const rt = o.map(sum);
        const ct = [0, 1].map((j) => o[0][j] + o[1][j]);
        const n = sum(rt);
        const e = rt.map((r) => ct.map((c) => (r * c) / n));
        const chi = sum(o.flatMap((r, i) => r.map((v, j) => (v - e[i][j]) ** 2 / e[i][j])));
        return n % 50 === 0 && e.flat().every((v) => v >= 5 && Number.isInteger(v * 10)) && Math.abs(chi - 3.841) > 0.4 && chi < 30 && { o, rt, ct, n, e, chi };
      });
      const names = ["Vaccinated", "Not vaccinated"];
      return {
        ask: "Does the vaccine make a difference?",
        given: [{ grid: { title: "Counts", head: ["", "Fell ill", "Stayed well"], rows: o.map((r, i) => ({ name: names[i], cells: cells(r) })) } }, { text: "χ² at 5% for 1 degree of freedom is 3.841." }],
        grids: [
          { rows: [{ name: "Row totals", cells: [list(rt)] }, { name: "Column totals", cells: [list(ct)] }, { name: "Grand total", cells: [num(n)] }] },
          { title: "Expected counts", head: ["", "Fell ill", "Stayed well"], rows: e.map((r, i) => ({ name: names[i], cells: r.map((v) => num(v, 2)), why: `${rt[i]} × ${ct[0]} ÷ ${n}, and ${rt[i]} × ${ct[1]} ÷ ${n}.` })) },
          { rows: [{ name: "χ²", cells: [{ ...num(chi, 3), near: 0.03 }] }, { name: "Degrees of freedom", cells: [num(1)] }, { name: "H0: they are independent", cells: [verdict(chi > 3.841)], why: against(chi, "χ²", 3.841) }] },
        ],
      };
    },
  },
  {
    id: "ps-corr",
    unit: 4,
    title: "Karl Pearson's correlation, and the regression lines",
    papers: 24,
    rule: "r = (nΣxy − ΣxΣy) ÷ √((nΣx² − (Σx)²)(nΣy² − (Σy)²)). The slope of y on x has the same top over nΣx² − (Σx)², and of x on y over nΣy² − (Σy)².",
    make(d) {
      const { x, y } = d.until(() => {
        const x = d.distinct(5, 1, 12);
        const sign = d.next() < 0.7 ? 1 : -1;
        const y = x.map((v) => (sign > 0 ? v : 13 - v) + d.int(-2, 4));
        return y.every((v) => v > 0) && new Set(y).size >= 4 && { x, y };
      });
      const n = 5;
      const [sx, sy] = [sum(x), sum(y)];
      const [xx, yy, xy] = [sum(x.map((v) => v * v)), sum(y.map((v) => v * v)), sum(x.map((v, i) => v * y[i]))];
      const [top, bx, by] = [n * xy - sx * sy, n * xx - sx * sx, n * yy - sy * sy];
      const at = d.int(4, 14);
      const [ya, xa] = [top / bx, top / by];
      return {
        ask: `Find r and both regression lines, then estimate y when x = ${at}.`,
        given: [{ grid: { head: ["x", ...cells(x)], rows: [{ name: "y", cells: cells(y) }] } }],
        grids: [
          { head: ["Σx", "Σy", "Σx²", "Σy²", "Σxy"], rows: [{ cells: [sx, sy, xx, yy, xy].map((v) => num(v)) }] },
          {
            rows: [
              { name: "nΣxy − ΣxΣy", cells: [num(top)] },
              { name: "nΣx² − (Σx)²", cells: [num(bx)] },
              { name: "nΣy² − (Σy)²", cells: [num(by)] },
              { name: "r", cells: [num(top / Math.sqrt(bx * by), 3)] },
              { name: "Slope of y on x", cells: [num(ya, 3)], why: `${top} ÷ ${bx}.` },
              { name: "Slope of x on y", cells: [num(xa, 3)], why: `${top} ÷ ${by}. The two slopes multiply to r².` },
              { name: `y when x = ${at}`, cells: [num(sy / n + ya * (at - sx / n), 2)], why: `ȳ + slope × (${at} − x̄) = ${fix(sy / n)} ${ya < 0 ? "−" : "+"} ${fix(Math.abs(ya), 3)} × (${at} − ${fix(sx / n)}).` },
            ],
          },
        ],
      };
    },
  },
  {
    id: "ps-rank",
    unit: 4,
    title: "Spearman's rank correlation, with ties",
    papers: 6,
    rule: "The largest value gets rank 1. Tied values share the average of their places. For each tie of m values add m(m² − 1)/12 to Σd². ρ = 1 − 6(Σd² + those) ÷ (n(n² − 1)).",
    make(d) {
      const ranks = (a: number[]) => a.map((v) => a.filter((w) => w > v).length + (a.filter((w) => w === v).length + 1) / 2);
      const ties = (a: number[]) => sum([...new Set(a)].map((v) => a.filter((w) => w === v).length).map((m) => (m * (m * m - 1)) / 12));
      const { x, y } = d.until(() => {
        const [x, y] = [d.ints(7, 40, 75), d.ints(7, 40, 75)];
        return ties(x) > 0 && ties(x) <= 2 && ties(y) <= 0.5 && { x, y };
      });
      const [rx, ry] = [ranks(x), ranks(y)];
      const dd = rx.map((v, i) => (v - ry[i]) ** 2);
      const cf = ties(x) + ties(y);
      return {
        ask: "Find the rank correlation between x and y.",
        grids: [
          { head: ["x and y", "Rank of x", "Rank of y", "d²"], rows: x.map((v, i) => ({ name: `${v}, ${y[i]}`, cells: [num(rx[i], 1), num(ry[i], 1), num(dd[i], 2)].map((c) => ({ ...c, near: 0 })) })) },
          { rows: [{ name: "Σd²", cells: [{ ...num(sum(dd), 2), near: 0 }] }, { name: "Added for ties", cells: [{ ...num(cf, 2), near: 0 }] }, { name: "ρ", cells: [num(1 - (6 * (sum(dd) + cf)) / (7 * 48), 3)], why: `1 − 6 × ${fix(sum(dd) + cf)} ÷ ${7 * 48}.` }] },
        ],
      };
    },
  },
  {
    id: "ps-anova1",
    unit: 4,
    title: "One-way ANOVA",
    papers: 19,
    rule: "The correction is T²/N. SST = Σx² − correction, SSC = Σ(column total²/its size) − correction, and SSE = SST − SSC. F = (SSC ÷ (k − 1)) ÷ (SSE ÷ (N − k)).",
    make(d) {
      const { a, T, cf, sst, ssc, f } = d.until(() => {
        const base = d.ints(3, 6, 14);
        const a = base.map((b) => d.ints(4, b - 3, b + 3));
        const T = sum(a.flat());
        const cf = (T * T) / 12;
        const sst = sum(a.flat().map((v) => v * v)) - cf;
        const ssc = sum(a.map((c) => sum(c) ** 2 / 4)) - cf;
        const f = ssc / 2 / ((sst - ssc) / 9);
        return Number.isInteger(cf * 4) && f > 1.2 && f < 25 && Math.abs(f - 4.26) > 0.3 && { a, T, cf, sst, ssc, f };
      });
      const sse = sst - ssc;
      return {
        ask: "Do the three machines differ?",
        given: [{ grid: { head: ["A", "B", "C"], rows: range(0, 3).map((i) => ({ cells: a.map((c) => String(c[i])) })) } }, { text: "F(2, 9) at 5% is 4.26." }],
        grids: [
          { rows: [{ name: "Column totals", cells: [list(a.map(sum))] }, { name: "T", cells: [num(T)] }, { name: "Correction T²/N", cells: [num(cf, 2)] }, { name: "Σx²", cells: [num(sst + cf)] }] },
          { title: "The ANOVA table", head: ["", "Sum of squares", "df", "Mean square"], rows: [{ name: "Between columns", cells: [num(ssc, 2), num(2), num(ssc / 2, 2)] }, { name: "Error", cells: [num(sse, 2), num(9), num(sse / 9, 2)] }, { name: "Total", cells: [num(sst, 2), num(11), "–"] }] },
          { rows: [{ name: "F", cells: [num(f, 2)] }, { name: "H0: all the same", cells: [verdict(f > 4.26)], why: against(f, "F", 4.26) }] },
        ],
      };
    },
  },
  {
    id: "ps-anova2",
    unit: 4,
    title: "Two-way ANOVA",
    papers: 11,
    rule: "Work as in one-way for the columns and again for the rows. SSE = SST − SSC − SSR, with (r − 1)(c − 1) degrees of freedom. Each F is its mean square ÷ the error's.",
    make(d) {
      const { a, T, cf, sst, ssc, ssr, sse, fc, fr } = d.until(() => {
        const [col, row] = [d.ints(4, 0, 6), d.ints(3, 0, 6)];
        const a = row.map((r) => col.map((c) => 6 + r + c + d.int(-1, 2)));
        const T = sum(a.flat());
        const cf = (T * T) / 12;
        const sst = sum(a.flat().map((v) => v * v)) - cf;
        const ssr = sum(a.map((r) => sum(r) ** 2 / 4)) - cf;
        const ssc = sum(range(0, 3).map((j) => sum(a.map((r) => r[j])) ** 2 / 3)) - cf;
        const sse = sst - ssr - ssc;
        const [fc, fr] = [ssc / 3 / (sse / 6), ssr / 2 / (sse / 6)];
        return Number.isInteger(cf * 4) && sse > 3 && [fc, fr].every((f) => f > 1.2 && f < 40) && Math.abs(fc - 4.76) > 0.3 && Math.abs(fr - 5.14) > 0.3 && { a, T, cf, sst, ssc, ssr, sse, fc, fr };
      });
      return {
        ask: "Three workers use four machines. Do the machines differ? Do the workers?",
        given: [{ grid: { head: ["", "M1", "M2", "M3", "M4"], rows: a.map((r, i) => ({ name: `W${i + 1}`, cells: cells(r) })) } }, { text: "At 5%: F(3, 6) = 4.76 and F(2, 6) = 5.14." }],
        grids: [
          { rows: [{ name: "T", cells: [num(T)] }, { name: "Correction T²/N", cells: [num(cf, 2)] }, { name: "Row totals", cells: [list(a.map(sum))] }, { name: "Column totals", cells: [list(range(0, 3).map((j) => sum(a.map((r) => r[j]))))] }] },
          {
            title: "The ANOVA table",
            head: ["", "Sum of squares", "df", "Mean square", "F"],
            rows: [
              { name: "Machines", cells: [num(ssc, 2), num(3), num(ssc / 3, 2), { ...num(fc, 2), near: Math.max(0.05, fc * 0.012) }] },
              { name: "Workers", cells: [num(ssr, 2), num(2), num(ssr / 2, 2), { ...num(fr, 2), near: Math.max(0.05, fr * 0.012) }] },
              { name: "Error", cells: [num(sse, 2), num(6), num(sse / 6, 2), "–"] },
              { name: "Total", cells: [num(sst, 2), num(11), "–", "–"] },
            ],
          },
          { rows: [{ name: "H0: machines are the same", cells: [verdict(fc > 4.76)], why: against(fc, "F", 4.76) }, { name: "H0: workers are the same", cells: [verdict(fr > 5.14)], why: against(fr, "F", 5.14) }] },
        ],
      };
    },
  },
  {
    id: "ps-xr",
    unit: 5,
    title: "x̄ and R charts",
    papers: 16,
    rule: "x̄ chart: x̿ ± A2 R̄. R chart: D3 R̄ and D4 R̄. The process is in control when every point is between its limits.",
    make(d) {
      const { x, r, xx, rr, l } = d.until(() => {
        const base = d.int(20, 60);
        const x = d.ints(8, base - 3, base + 3);
        const r = d.ints(8, 2, 9);
        if (d.next() < 0.5) x[d.int(0, 7)] = base + d.pick([-8, 8]);
        const [xx, rr] = [mean(x), mean(r)];
        const l = [xx - 0.577 * rr, xx + 0.577 * rr, 2.114 * rr];
        return x.every((v) => Math.abs(v - l[0]) > 0.1 && Math.abs(v - l[1]) > 0.1) && r.every((v) => Math.abs(v - l[2]) > 0.1) && { x, r, xx, rr, l };
      });
      const out = x.flatMap((v, i) => (v < l[0] || v > l[1] ? [i + 1] : []));
      const outR = r.flatMap((v, i) => (v > l[2] ? [i + 1] : []));
      return {
        ask: "These are the means and ranges of 8 samples of 5 items each.",
        given: [{ grid: { head: ["Sample", ...range(1, 8).map(String)], rows: [{ name: "x̄", cells: cells(x) }, { name: "R", cells: cells(r) }] } }, { text: "For n = 5: A2 = 0.577, D3 = 0, D4 = 2.114." }],
        grids: [
          { rows: [{ name: "x̿", cells: [num(xx, 3)] }, { name: "R̄", cells: [num(rr, 3)] }] },
          { head: ["", "Lower limit", "Upper limit", "In control"], rows: [{ name: "x̄ chart", cells: [num(l[0], 2), num(l[1], 2), yes(!out.length)], why: out.length ? `Sample ${out.join(" and ")} ${out.length > 1 ? "are" : "is"} outside.` : "Every mean is inside." }, { name: "R chart", cells: [num(0), num(l[2], 2), yes(!outR.length)], why: outR.length ? `Sample ${outR.join(" and ")} ${outR.length > 1 ? "are" : "is"} outside.` : "Every range is inside." }] },
          { rows: [{ name: "The process is in control", cells: [yes(!out.length && !outR.length)], why: "Both charts must be." }] },
        ],
      };
    },
  },
  {
    id: "ps-attr",
    unit: 5,
    title: "np, p and c charts",
    papers: 13,
    rule: "np chart: np̄ ± 3√(np̄(1 − p̄)). p chart: p̄ ± 3√(p̄(1 − p̄)/n). c chart: c̄ ± 3√c̄. A lower limit below 0 is written as 0.",
    make(d) {
      const { n, a, c, np, p, l, lc, cc } = d.until(() => {
        const n = d.pick([50, 100, 200]);
        const mid = d.int(5, 12);
        const a = d.ints(8, mid - 4, mid + 4);
        if (d.next() < 0.5) a[d.int(0, 7)] = mid + d.int(9, 13);
        const c = d.ints(8, 1, 8);
        const np = mean(a);
        const p = np / n;
        const s = 3 * Math.sqrt(np * (1 - p));
        const cc = mean(c);
        const lc = cc + 3 * Math.sqrt(cc);
        const l = [Math.max(0, np - s), np + s];
        return a.every((v) => v >= 0 && Math.abs(v - l[1]) > 0.1 && Math.abs(v - l[0]) > 0.05) && cc < 9 && { n, a, c, np, p, l, lc, cc };
      });
      const out = a.flatMap((v, i) => (v > l[1] || v < l[0] ? [i + 1] : []));
      const outC = c.flatMap((v) => (v > lc ? [v] : []));
      return {
        ask: `Eight samples of ${n} items each have these defectives. Eight sheets of cloth have these defects.`,
        given: [{ grid: { head: ["", ...range(1, 8).map(String)], rows: [{ name: "Defectives", cells: cells(a) }, { name: "Defects", cells: cells(c) }] } }],
        grids: [
          { title: "Defectives", rows: [{ name: "np̄", cells: [num(np, 3)] }, { name: "p̄", cells: [num(p, 4)], why: `${fix(np)} ÷ ${n}.` }] },
          { head: ["", "Lower limit", "Upper limit"], rows: [{ name: "np chart", cells: [num(l[0], 2), num(l[1], 2)] }, { name: "p chart", cells: [num(l[0] / n, 4), num(l[1] / n, 4)], why: "The np limits divided by n." }] },
          { rows: [{ name: "Defectives in control", cells: [yes(!out.length)], why: out.length ? `Sample ${out.join(" and ")} ${out.length > 1 ? "are" : "is"} outside.` : undefined }] },
          { title: "Defects: the c chart", rows: [{ name: "c̄", cells: [num(cc, 3)] }, { name: "Lower limit", cells: [num(0)], why: `${fix(cc, 2)} − 3√${fix(cc, 2)} is below 0.` }, { name: "Upper limit", cells: [num(lc, 2)] }, { name: "Defects in control", cells: [yes(!outC.length)] }] },
        ],
      };
    },
  },
];
