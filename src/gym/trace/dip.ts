import { bits, choose, fix, list, num, range, sum, type Dice, type Drill, type Given, type Row } from "./kit";

/** Rounds halves up, as the past papers' tables do. */
const near = (v: number) => Math.floor(v + 0.5 + 1e-9);
const cells = (a: (number | string)[]) => a.map(String);
const plus = (a: readonly (number | string)[]) => a.join(" + ").replace(/\+ -/g, "− ");
/** Rows of pixels as given. */
const pixels = (rows: number[][], title = "Image"): Given => ({ grid: { title, rows: rows.map((r) => ({ cells: cells(r) })) } });
const levels = (n: number) => range(0, n - 1);
/** The 3 × 3 window centred on row i, column j. */
const window3 = (g: number[][], i: number, j: number) => [i - 1, i, i + 1].map((a) => g[a].slice(j - 1, j + 2));
const running = (a: number[]) => a.map((_, i) => sum(a.slice(0, i + 1)));

/** Counts for a histogram of `n` levels that add up to `total`. */
function counts(d: Dice, n: number, total: number, unit: number): number[] {
  return d.until(() => {
    const a = d.ints(n - 1, 0, Math.ceil((2.2 * total) / unit / n)).map((v) => v * unit);
    const last = total - sum(a);
    return last >= 0 && last <= (3 * total) / n && a.filter((v) => v === 0).length <= 2 && [...a, last];
  });
}

/** Code lengths by Huffman's method, or null when a tie would give a choice. */
export function huffman(weights: number[]): number[] | null {
  const lengths = weights.map(() => 0);
  let nodes = weights.map((w, i) => ({ w, of: [i] }));
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.w - b.w);
    const [a, b, c] = nodes;
    if (a.w === b.w || (c && b.w === c.w)) return null;
    for (const i of [...a.of, ...b.of]) lengths[i]++;
    nodes = [{ w: a.w + b.w, of: [...a.of, ...b.of] }, ...nodes.slice(2)];
  }
  return lengths;
}
/** The neighbours clockwise from the top left. */
const ring = (w: number[][]) => [w[0][0], w[0][1], w[0][2], w[1][2], w[2][2], w[2][1], w[2][0], w[1][0]];

export const DIP: Drill[] = [
  {
    id: "dip-size",
    unit: 1,
    title: "Levels, bits and kilobytes",
    papers: 1,
    rule: "k bits give 2^k grey levels. An M × N image takes M × N × k bits. Divide by 8 for bytes, and by 1024 for kilobytes.",
    make(d) {
      const [m, n] = [64 * d.int(2, 16), 64 * d.int(2, 16)];
      const [k, k2] = [d.pick([6, 7, 8]), d.pick([1, 2, 3, 4])];
      return {
        ask: `An image has ${m} rows and ${n} columns, with ${k} bits per pixel. It is then kept in ${k2} ${k2 === 1 ? "bit" : "bits"} per pixel.`,
        grids: [
          {
            head: ["", "At first", "Afterwards"],
            rows: [
              { name: "Grey levels", cells: [num(2 ** k), num(2 ** k2)] },
              { name: "Size in bits", cells: [num(m * n * k), num(m * n * k2)], why: `${m} × ${n} × ${k} at first.` },
              { name: "Size in bytes", cells: [num((m * n * k) / 8), num((m * n * k2) / 8)] },
              { name: "Size in KB", cells: [num((m * n * k) / 8192, 2), num((m * n * k2) / 8192, 2)] },
            ],
          },
          { rows: [{ name: "Compression ratio", cells: [num(k / k2, 2)], why: "The first size over the second. Only the bits per pixel are left." }] },
        ],
      };
    },
  },
  {
    id: "dip-distance",
    unit: 1,
    title: "Euclidean, D4 and D8 distances",
    papers: 3,
    rule: "D4 = |x − s| + |y − t|, D8 = max(|x − s|, |y − t|), and the Euclidean distance is √((x − s)² + (y − t)²).",
    make(d) {
      const [x, y, s, t] = d.until(() => {
        const a = d.ints(4, 0, 12);
        return a[0] !== a[2] && a[1] !== a[3] && Math.abs(a[0] - a[2]) !== Math.abs(a[1] - a[3]) && a;
      });
      const [dx, dy] = [Math.abs(x - s), Math.abs(y - t)];
      return {
        ask: `p is at (${x}, ${y}) and q is at (${s}, ${t}).`,
        grids: [
          {
            rows: [
              { name: "|x − s|", cells: [num(dx)] },
              { name: "|y − t|", cells: [num(dy)] },
              { name: "City-block distance D4", cells: [num(dx + dy)], why: "Steps along the sides only." },
              { name: "Chessboard distance D8", cells: [num(Math.max(dx, dy))], why: "A diagonal step covers both gaps at once." },
              { name: "Euclidean distance", cells: [num(Math.hypot(dx, dy), 2)], why: `√(${dx * dx} + ${dy * dy}).` },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dip-hsi",
    unit: 1,
    title: "RGB to HSI",
    papers: 2,
    rule: "I = (R + G + B) / 3, S = 1 − 3 min(R, G, B) / (R + G + B). θ = cos⁻¹ of ½[(R − G) + (R − B)] over √((R − G)² + (R − B)(G − B)). H is θ when B ≤ G, and 360° − θ when B > G.",
    make(d) {
      const [r, g, b] = d.until(() => {
        const c = d.distinct(3, 1, 9).map((v) => v / 10);
        return Math.max(...c) - Math.min(...c) > 0.25 && c;
      });
      const all = r + g + b;
      const top = (2 * r - g - b) / 2;
      const bottom = Math.sqrt((r - g) ** 2 + (r - b) * (g - b));
      const angle = (Math.acos(Math.max(-1, Math.min(1, top / bottom))) * 180) / Math.PI;
      return {
        ask: `R = ${r}, G = ${g} and B = ${b}. Find the hue, saturation and intensity.`,
        grids: [
          {
            rows: [
              { name: "I", cells: [num(all / 3, 3)] },
              { name: "S", cells: [num(1 - (3 * Math.min(r, g, b)) / all, 3)], why: `1 − 3 × ${Math.min(r, g, b)} / ${fix(all)}.` },
              { name: "Top line of θ", cells: [num(top, 3)] },
              { name: "Bottom line of θ", cells: [num(bottom, 3)] },
              { name: "θ in degrees", cells: [{ ...num(angle, 1), near: 0.7 }] },
              { name: "H in degrees", cells: [{ ...num(b <= g ? angle : 360 - angle, 1), near: 0.7 }], why: b <= g ? "B is not more than G, so H is θ." : "B is more than G, so H is 360° − θ." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dip-dft",
    unit: 1,
    title: "4-point DFT",
    rule: "F(u) = Σ f(x) e^(−j2πux/4). The factors are powers of −j: 1, −j, −1, j. Write each F(u) as a real part and an imaginary part.",
    make(d) {
      const f = d.until(() => {
        const a = d.ints(4, 0, 9);
        return new Set(a).size > 2 && a;
      });
      const [a, b, c, e] = f;
      const F = [[sum(f), 0], [a - c, e - b], [a - b + c - e, 0], [a - c, b - e]];
      const why = [`${plus(f)}.`, `f(0) − f(2), and f(3) − f(1) times j.`, `${a} − ${b} + ${c} − ${e}.`, "The conjugate of F(1), because the pixels are real."];
      return {
        ask: `Find the DFT of f = ${f.join(", ")}.`,
        grids: [
          { head: ["", "Real part", "Imaginary part"], rows: F.map(([re, im], u) => ({ name: `F(${u})`, cells: [num(re), num(im)], why: why[u] })) },
          { rows: [{ name: "|F(1)|", cells: [num(Math.hypot(...F[1]), 2)] }, { name: "Average of f, from F(0)", cells: [num(F[0][0] / 4, 2)], why: "F(0) / N." }] },
        ],
      };
    },
  },
  {
    id: "dip-points",
    unit: 2,
    title: "Grey-level transformations",
    papers: 4,
    rule: "Negative: s = L − 1 − r. Threshold: s = L − 1 when r is at least T, and 0 when it isn't. Power law: s = (L − 1)(r / (L − 1))^γ, to the nearest whole number. The top bit plane is 1 when r is 128 or more.",
    make(d) {
      const g = d.pick([0.4, 0.5, 1.5, 2, 2.5]);
      const t = d.int(9, 16) * 10;
      const r = d.until(() => {
        const a = d.distinct(4, 5, 250).sort((x, y) => x - y);
        const part = a.map((v) => (255 * (v / 255) ** g) % 1);
        return a.some((v) => v >= t) && a.some((v) => v < t) && part.every((p) => Math.abs(p - 0.5) > 0.05) && a;
      });
      return {
        ask: `An 8-bit image has these pixels. Take T = ${t} and γ = ${g}.`,
        grids: [
          {
            head: ["r", "Negative", "Threshold", "Power law", "Bit plane 7"],
            rows: r.map((v) => ({ name: String(v), cells: [num(255 - v), num(v >= t ? 255 : 0), num(near(255 * (v / 255) ** g)), num(v >> 7)], why: `${v} / 255 = ${fix(v / 255, 3)}, and that to the power ${g} is ${fix((v / 255) ** g, 3)}.` })),
          },
          { rows: [{ name: "This γ makes the image", cells: [choose(g < 1 ? "brighter" : "darker", ["brighter", "darker"])] }] },
        ],
      };
    },
  },
  {
    id: "dip-histeq",
    unit: 2,
    title: "Histogram equalization",
    papers: 5,
    rule: "The CDF is the running total of n / N. The new level is (L − 1) × CDF, to the nearest whole number. Levels that land together add their pixels.",
    make(d) {
      const n = d.until(() => {
        const a = counts(d, 8, 100, 1);
        return running(a).every((v) => Math.abs(((7 * v) / 100) % 1 - 0.5) > 0.02) && a;
      });
      const cdf = running(n).map((v) => v / 100);
      const s = cdf.map((v) => near(7 * v));
      return {
        ask: "A 10 × 10 image has eight grey levels. Equalize its histogram.",
        grids: [
          { head: ["r", "n", "CDF", "7 × CDF", "New level"], rows: n.map((v, r) => ({ name: String(r), cells: [String(v), num(cdf[r], 2), num(7 * cdf[r], 2), num(s[r])] })) },
          { title: "The new histogram", head: ["Level", ...cells(levels(8))], rows: [{ name: "Pixels", cells: levels(8).map((z) => num(sum(n.filter((_, r) => s[r] === z)))) }] },
        ],
      };
    },
  },
  {
    id: "dip-match",
    unit: 2,
    title: "Histogram specification",
    papers: 2,
    rule: "Equalize the image to get s, and the wanted histogram to get G, each to the nearest whole number. Each r goes to the first level z whose G(z) is at least s(r).",
    make(d) {
      const [a, b] = d.until(() => {
        const [a, b] = [counts(d, 8, 64, 2), counts(d, 8, 64, 2)];
        const clear = [a, b].every((x) => running(x).every((v) => Math.abs(((7 * v) / 64) % 1 - 0.5) > 0.02));
        return clear && a.join() !== b.join() && [a, b];
      });
      const [s, G] = [a, b].map((x) => running(x).map((v) => near((7 * v) / 64)));
      const z = s.map((v) => G.findIndex((g) => g >= v));
      return {
        ask: "An 8 × 8 image has eight grey levels. Give it the wanted histogram.",
        grids: [
          { head: ["Level", "Image", "s", "Wanted", "G"], rows: levels(8).map((r) => ({ name: String(r), cells: [String(a[r]), num(s[r]), String(b[r]), num(G[r])] })) },
          { title: "Join them", head: ["r", "Goes to z"], rows: levels(8).map((r) => ({ name: String(r), cells: [num(z[r])], why: `s is ${s[r]}. The first G that is at least ${s[r]} is ${G[z[r]]}, at level ${z[r]}.` })) },
        ],
      };
    },
  },
  {
    id: "dip-smooth",
    unit: 2,
    title: "Box, weighted and median filters",
    papers: 3,
    rule: "Box: the nine pixels over 9. Weighted: the mask 1 2 1 / 2 4 2 / 1 2 1 over 16. Median: the fifth of the nine in order. Give the averages to two decimals.",
    make(d) {
      const g = range(0, 3).map(() => d.ints(4, 1, 20));
      g[d.int(1, 2)][d.int(1, 2)] = d.int(90, 250);
      const mask = [[1, 2, 1], [2, 4, 2], [1, 2, 1]];
      return {
        ask: "Filter the four pixels that aren't on the border. Always read from the image as given.",
        given: [pixels(g)],
        grids: [
          {
            head: ["Row, column", "Sum of nine", "Box", "Weighted sum", "Weighted", "Median"],
            rows: [[1, 1], [1, 2], [2, 1], [2, 2]].map(([i, j]): Row => {
              const w = window3(g, i, j);
              const s = sum(w.flat());
              const m = sum(w.flatMap((r, a) => r.map((v, b) => v * mask[a][b])));
              const order = [...w.flat()].sort((x, y) => x - y);
              return { name: `${i + 1}, ${j + 1}`, cells: [num(s), num(s / 9, 2), num(m), num(m / 16, 2), num(order[4])], why: `In order: ${order.join(", ")}.` };
            }),
          },
        ],
      };
    },
  },
  {
    id: "dip-sharpen",
    unit: 2,
    title: "Laplacian and Sobel",
    papers: 1,
    rule: "∇²f is the four neighbours minus 4 times the centre, and the sharpened pixel is f − ∇²f. gx is the bottom row minus the top row, and gy the right column minus the left, each weighted 1 2 1. The gradient is |gx| + |gy|.",
    make(d) {
      const [low, high, edge, across] = [d.int(10, 30), d.int(60, 90), d.int(1, 2), d.next() < 0.5];
      const g = range(0, 2).map((i) => range(0, 2).map((j) => ((across ? i : j) < edge ? low : high) + d.int(0, 6)));
      const c = g[1][1];
      const lap = g[0][1] + g[2][1] + g[1][0] + g[1][2] - 4 * c;
      const line = (a: number[]) => a[0] + 2 * a[1] + a[2];
      const col = (j: number) => g.map((r) => r[j]);
      const [gx, gy] = [line(g[2]) - line(g[0]), line(col(2)) - line(col(0))];
      return {
        ask: "Work out both at the centre pixel.",
        given: [pixels(g)],
        grids: [
          {
            title: "Laplacian",
            rows: [
              { name: "Sum of the four neighbours", cells: [num(lap + 4 * c)] },
              { name: "∇²f", cells: [num(lap)], why: `${lap + 4 * c} − 4 × ${c}.` },
              { name: "Sharpened pixel, f − ∇²f", cells: [num(c - lap)], why: "The mask's centre is negative, so it is subtracted. A display would cut this to 0 to 255." },
            ],
          },
          {
            title: "Sobel",
            rows: [
              { name: "gx", cells: [num(gx)], why: `${line(g[2])} − ${line(g[0])}.` },
              { name: "gy", cells: [num(gy)], why: `${line(col(2))} − ${line(col(0))}.` },
              { name: "|gx| + |gy|", cells: [num(Math.abs(gx) + Math.abs(gy))] },
              { name: "The edge runs", cells: [choose(Math.abs(gy) > Math.abs(gx) ? "top to bottom" : "left to right", ["top to bottom", "left to right"])], why: "The grey level changes most across the edge." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dip-order",
    unit: 3,
    title: "Order-statistics filters",
    papers: 4,
    rule: "Put the nine in order. The median is the fifth and the midpoint is (min + max) / 2. The alpha-trimmed mean drops d/2 from each end and averages the rest.",
    make(d) {
      const w = d.until(() => {
        const a = [...d.ints(7, 10, 60), d.int(0, 5), d.int(200, 255)];
        return new Set(a).size > 6 && d.shuffle(a);
      });
      const cut = d.pick([2, 4]);
      const a = [...w].sort((x, y) => x - y);
      const kept = a.slice(cut / 2, 9 - cut / 2);
      return {
        ask: `Restore the centre pixel of this window. For the alpha-trimmed mean, d = ${cut}.`,
        given: [pixels([w.slice(0, 3), w.slice(3, 6), w.slice(6)], "Window")],
        grids: [
          {
            rows: [
              { name: "In order", cells: [list(a)] },
              { name: "Median", cells: [num(a[4])] },
              { name: "Max filter", cells: [num(a[8])], why: "It removes pepper, and makes salt worse." },
              { name: "Min filter", cells: [num(a[0])], why: "It removes salt, and makes pepper worse." },
              { name: "Midpoint", cells: [num((a[0] + a[8]) / 2, 1)] },
              { name: "Alpha-trimmed mean", cells: [num(sum(kept) / kept.length, 2)], why: `${plus(kept)}, over ${kept.length}.` },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dip-means",
    unit: 3,
    title: "Harmonic and contraharmonic means",
    rule: "Harmonic: n / Σ(1/g). Contraharmonic of order Q: Σ g^(Q+1) / Σ g^Q. A positive Q removes pepper noise and a negative Q removes salt.",
    make(d) {
      const salt = d.next() < 0.5;
      const base = d.pick([20, 25, 40, 50]);
      const w = d.shuffle([...d.shuffle([base, base, base * 2, base / 5]).slice(0, 3), salt ? 200 : 1, base]);
      const inv = sum(w.map((v) => 1 / v));
      const sq = sum(w.map((v) => v * v));
      return {
        ask: `A window holds ${w.join(", ")}. One of them is ${salt ? "salt" : "pepper"} noise.`,
        grids: [
          {
            rows: [
              { name: "Arithmetic mean", cells: [num(sum(w) / 5, 2)] },
              { name: "Σ (1/g)", cells: [num(inv, 3)] },
              { name: "Harmonic mean", cells: [num(5 / inv, 2)], why: "This is also the contraharmonic mean with Q = −1." },
              { name: "Σ g²", cells: [num(sq)] },
              { name: "Contraharmonic mean, Q = 1", cells: [num(sq / sum(w), 2)], why: "Σ g² over Σ g." },
              { name: "The Q to use here", cells: [choose(salt ? "negative" : "positive", ["negative", "positive"])], why: salt ? "A negative Q gives large values little weight." : "A positive Q gives small values little weight." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dip-wiener",
    unit: 3,
    title: "Inverse and Wiener filters",
    papers: 7,
    rule: "At one frequency, the inverse filter gives G / H. With a real H, the Wiener filter gives H / (H² + K) × G, where K is the ratio of the noise's power to the image's.",
    make(d) {
      const K = d.pick([0.01, 0.02, 0.04]);
      const H = [d.pick([1, 0.9]), d.pick([0.5, 0.4, 0.6]), d.pick([0.2, 0.25]), d.pick([0.05, 0.02])];
      const F = [d.int(10, 20) * 10, d.int(5, 9) * 10, d.int(2, 4) * 10, d.int(1, 9)];
      const noise = [1, 2, -1, 2];
      const G = F.map((f, i) => Number((f * H[i] + noise[i]).toFixed(2)));
      const wiener = G.map((g, i) => (H[i] / (H[i] ** 2 + K)) * g);
      return {
        ask: `K = ${K}. The true value of F is given, to compare with.`,
        grids: [
          {
            head: ["F", "H", "G", "Inverse G / H", "H / (H² + K)", "Wiener"],
            rows: H.map((h, i) => ({ name: String(F[i]), cells: [String(h), String(G[i]), num(G[i] / h, 2), num(h / (h * h + K), 3), { ...num(wiener[i], 2), near: Math.max(0.02, Math.abs(wiener[i]) * 0.005) }] })),
          },
          { rows: [{ name: "Which is further from F where H is smallest", cells: [choose(Math.abs(G[3] / H[3] - F[3]) > Math.abs(wiener[3] - F[3]) ? "inverse" : "Wiener", ["inverse", "Wiener"])], why: "Dividing by a small H multiplies the noise as well." }] },
        ],
      };
    },
  },
  {
    id: "dip-lbp",
    unit: 4,
    title: "Local binary pattern",
    papers: 3,
    rule: "Write 1 for a neighbour that is at least the centre, and 0 if it is less. Read clockwise from the top left, highest bit first.",
    make(d) {
      const w = d.until(() => {
        const c = d.int(30, 200);
        const a = range(0, 2).map((i) => range(0, 2).map((j) => (i === 1 && j === 1 ? c : c + d.int(-25, 25))));
        const ones = ring(a).filter((v) => v >= c).length;
        return ones > 1 && ones < 7 && a;
      });
      const c = w[1][1];
      const b = ring(w).map((v) => (v >= c ? "1" : "0")).join("");
      const on = [...b].flatMap((x, i) => (x === "1" ? [2 ** (7 - i)] : []));
      const row = (i: number): Row => ({ name: ["Top", "Middle", "Bottom"][i], cells: w[i].map((v, j) => (i === 1 && j === 1 ? "centre" : num(v >= c ? 1 : 0))) });
      return {
        ask: `Find the LBP code of the centre pixel, ${c}.`,
        given: [pixels(w)],
        grids: [
          { title: `At least ${c}?`, rows: range(0, 2).map(row) },
          { rows: [{ name: "Clockwise from the top left", cells: [bits(b)] }, { name: "LBP code", cells: [num(parseInt(b, 2))], why: `${plus(on)}.` }] },
        ],
      };
    },
  },
  {
    id: "dip-glcm",
    unit: 4,
    title: "Co-occurrence matrix",
    papers: 1,
    rule: "Entry (i, j) counts the pixels of level i with level j just to their right. Divide by the total for p. Contrast is Σ (i − j)² p, and energy is Σ p².",
    make(d) {
      const g = d.until(() => {
        const a = range(0, 3).map(() => d.ints(4, 0, 2));
        return new Set(a.flat()).size === 3 && a;
      });
      const t = range(0, 2).map((i) => range(0, 2).map((j) => sum(g.map((r) => range(0, 2).filter((k) => r[k] === i && r[k + 1] === j).length))));
      const total = 12;
      return {
        ask: "The image has levels 0, 1 and 2. Use the neighbour on the right.",
        given: [pixels(g)],
        grids: [
          { title: "Counts", head: ["i, then j", "0", "1", "2"], rows: t.map((r, i) => ({ name: String(i), cells: r.map((v) => num(v)) })) },
          {
            rows: [
              { name: "Total of the counts", cells: [num(total)], why: "Three pairs in each of four rows." },
              { name: "Contrast", cells: [num(sum(t.flatMap((r, i) => r.map((v, j) => (i - j) ** 2 * v))) / total, 3)] },
              { name: "Energy", cells: [num(sum(t.flat().map((v) => v * v)) / total ** 2, 3)] },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dip-huffman",
    unit: 4,
    title: "Huffman coding and its efficiency",
    papers: 4,
    rule: "Join the two smallest probabilities again and again. A symbol's code is as long as the number of joins above it. Average length L = Σ p × length, entropy H = −Σ p log₂ p, and efficiency is H / L.",
    make(d) {
      const { p, len } = d.until(() => {
        const a = d.distinct(4, 4, 42);
        const last = 100 - sum(a);
        const p = [...a, last].sort((x, y) => y - x);
        const len = last > 3 && !a.includes(last) ? huffman(p) : null;
        return len && { p, len };
      });
      const L = sum(p.map((v, i) => v * len[i])) / 100;
      const H = -sum(p.map((v) => (v / 100) * Math.log2(v / 100)));
      return {
        ask: "Build the Huffman code for these five symbols.",
        grids: [
          { head: ["Symbol", "p", "Code length", "p × length"], rows: p.map((v, i) => ({ name: `a${i + 1}`, cells: [fix(v / 100), num(len[i]), num((v * len[i]) / 100, 2)] })) },
          {
            rows: [
              { name: "Average length L, bits", cells: [num(L, 2)] },
              { name: "Entropy H, bits", cells: [num(H, 3)] },
              { name: "Efficiency, %", cells: [{ ...num((100 * H) / L, 1), near: 0.3 }] },
              { name: "Compression ratio against 3 bits", cells: [num(3 / L, 2)], why: "Five symbols need 3 bits each in a fixed-length code." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dip-predict",
    unit: 4,
    title: "Run lengths and prediction errors",
    papers: 1,
    rule: "A run is a value and how many times it repeats. For prediction, each pixel is guessed to be the same as the one before, and the error is the pixel minus the guess.",
    make(d) {
      const vals = d.until(() => {
        const a = [d.int(20, 60)];
        for (let i = 0; i < 3; i++) a.push(a[i] + d.pick([-9, -5, -2, 1, 3, 6, 11]));
        return a.every((v) => v > 0) && a;
      });
      const n = d.until(() => {
        const a = d.ints(4, 1, 5);
        return sum(a) === 12 && a;
      });
      const row = vals.flatMap((v, i) => Array<number>(n[i]).fill(v));
      const e = row.map((v, i) => (i ? v - row[i - 1] : v));
      return {
        ask: "Code this row of an image both ways.",
        given: [{ grid: { rows: [{ cells: cells(row) }] } }],
        grids: [
          { title: "Runs", head: ["", "Value", "Length"], rows: vals.map((v, i) => ({ name: `Run ${i + 1}`, cells: [num(v), num(n[i])] })) },
          { title: "Prediction", rows: [{ name: "Errors, with the first pixel as it is", cells: [list(e)], why: "Most are 0, so they need fewer bits than the pixels do." }, { name: "How many errors are 0", cells: [num(e.slice(1).filter((v) => v === 0).length)] }] },
        ],
      };
    },
  },
  {
    id: "dip-pca",
    unit: 5,
    title: "PCA on two features",
    papers: 4,
    rule: "Take off the means, and divide by n − 1 for the covariance matrix. Its eigenvalues solve λ² − (a + d)λ + (ad − b²) = 0. The first component is the eigenvector of the larger one.",
    make(d) {
      const { X, Y, a, b, c } = d.until(() => {
        const [X, Y] = [d.ints(5, 1, 12), d.ints(5, 1, 12)];
        if (sum(X) % 5 || sum(Y) % 5) return null;
        const [mx, my] = [sum(X) / 5, sum(Y) / 5];
        const a = sum(X.map((v) => (v - mx) ** 2)) / 4;
        const c = sum(Y.map((v) => (v - my) ** 2)) / 4;
        const b = sum(X.map((v, i) => (v - mx) * (Y[i] - my))) / 4;
        return a > 1 && c > 1 && Math.abs(b) > 1 && a * c - b * b > 1 && { X, Y, a, b, c };
      });
      const root = Math.hypot(a - c, 2 * b);
      const [big, small] = [(a + c + root) / 2, (a + c - root) / 2];
      return {
        ask: "Find the first principal component's share of the variance.",
        given: [{ grid: { head: ["Point", "1", "2", "3", "4", "5"], rows: [{ name: "X", cells: cells(X) }, { name: "Y", cells: cells(Y) }] } }],
        grids: [
          {
            rows: [
              { name: "Mean of X", cells: [num(sum(X) / 5)] },
              { name: "Mean of Y", cells: [num(sum(Y) / 5)] },
              { name: "var(X), the matrix's a", cells: [num(a, 2)] },
              { name: "cov(X, Y), the matrix's b", cells: [num(b, 2)] },
              { name: "var(Y), the matrix's d", cells: [num(c, 2)] },
              { name: "Larger eigenvalue", cells: [num(big, 2)], why: `λ² − ${fix(a + c, 2)}λ + ${fix(a * c - b * b, 2)} = 0.` },
              { name: "Smaller eigenvalue", cells: [num(small, 2)], why: "The two add up to a + d." },
              { name: "Variance kept by the first, %", cells: [{ ...num((100 * big) / (big + small), 1), near: 0.4 }] },
              { name: "Slope of the first component, y over x", cells: [{ ...num((big - a) / b, 2), near: 0.03 + Math.abs((big - a) / b) * 0.01 }], why: "From (a − λ)x + b·y = 0." },
            ],
          },
        ],
      };
    },
  },
  {
    id: "dip-cnn",
    unit: 5,
    title: "A CNN's sizes and weights",
    papers: 6,
    rule: "A layer's output is (W − F + 2P) / S + 1 on each side. A convolution has (F × F × channels in + 1) weights for each filter, with the 1 for the bias. Pooling has none and keeps the channels.",
    make(d) {
      const { w, f, p, n1, f2, n2, out } = d.until(() => {
        const [w, f, f2] = [d.pick([28, 32, 48, 64]), d.pick([3, 5]), d.pick([3, 5])];
        const p = d.pick([0, (f - 1) / 2]);
        const a = w - f + 2 * p + 1;
        const c = a / 2 - f2 + 1;
        return a % 2 === 0 && c % 2 === 0 && c >= 4 && { w, f, p, f2, n1: d.pick([6, 8, 16]), n2: d.pick([16, 32]), out: [a, a / 2, c, c / 2] };
      });
      const flat = out[3] ** 2 * n2;
      const classes = d.pick([2, 5, 10]);
      return {
        ask: `The input is ${w} × ${w} × 3. The layers are ${n1} filters of ${f} × ${f} with padding ${p}, 2 × 2 max pooling, ${n2} filters of ${f2} × ${f2} with no padding, 2 × 2 max pooling, and one fully connected layer with ${classes} outputs. Every convolution has stride 1, and every pooling stride 2.`,
        grids: [
          {
            head: ["Layer", "Side of the output", "Channels", "Weights and biases"],
            rows: [
              { name: "Convolution 1", cells: [num(out[0]), num(n1), num((f * f * 3 + 1) * n1)], why: `(${w} − ${f} + ${2 * p}) + 1 = ${out[0]}, and (${f} × ${f} × 3 + 1) × ${n1}.` },
              { name: "Pooling 1", cells: [num(out[1]), num(n1), num(0)] },
              { name: "Convolution 2", cells: [num(out[2]), num(n2), num((f2 * f2 * n1 + 1) * n2)], why: `(${out[1]} − ${f2}) + 1 = ${out[2]}, and (${f2} × ${f2} × ${n1} + 1) × ${n2}.` },
              { name: "Pooling 2", cells: [num(out[3]), num(n2), num(0)] },
            ],
          },
          { title: "Fully connected", rows: [{ name: "Values going in", cells: [num(flat)], why: `${out[3]} × ${out[3]} × ${n2}.` }, { name: "Weights and biases", cells: [num((flat + 1) * classes)] }] },
        ],
      };
    },
  },
  {
    id: "dip-iou",
    unit: 5,
    title: "Overlap of two boxes",
    papers: 1,
    rule: "The overlap runs from the larger left edge to the smaller right edge, and the same up and down. IoU is the overlap over the two areas together, less the overlap. In non-max suppression, a box goes if its IoU with a better one is more than the threshold.",
    make(d) {
      const [a, b] = d.until(() => {
        const box = () => {
          const [x, y] = d.ints(2, 0, 8);
          return [x, y, x + d.int(4, 10), y + d.int(4, 10)];
        };
        const [a, b] = [box(), box()];
        const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
        const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
        return w > 1 && h > 1 && a.join() !== b.join() && [a, b];
      });
      const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
      const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      const area = (c: number[]) => (c[2] - c[0]) * (c[3] - c[1]);
      const u = area(a) + area(b) - w * h;
      const T = (w * h) / u > 0.4 ? 0.5 : 0.3;
      return {
        ask: `A detector found one object twice: box A (${a.join(", ")}) with score 0.9, and box B (${b.join(", ")}) with score 0.7. Each is left, top, right, bottom. The threshold is ${T}.`,
        grids: [
          {
            rows: [
              { name: "Area of A", cells: [num(area(a))] },
              { name: "Area of B", cells: [num(area(b))] },
              { name: "Width of the overlap", cells: [num(w)] },
              { name: "Height of the overlap", cells: [num(h)] },
              { name: "Area covered together", cells: [num(u)], why: `${area(a)} + ${area(b)} − ${w * h}.` },
              { name: "IoU", cells: [num((w * h) / u, 3)] },
              { name: "Box B is", cells: [choose((w * h) / u > T ? "removed" : "kept", ["kept", "removed"])] },
            ],
          },
        ],
      };
    },
  },
];
